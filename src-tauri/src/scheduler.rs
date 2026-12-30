use crate::config::{AppConfig, RepoLocationType, WorldConfig};
use crate::credentials::{
    check_destination_reachable, ensure_smb_connection, get_repo_password, get_smb_password,
    is_process_elevated,
};
use crate::minecraft::scanner::parse_level_dat;
use crate::minecraft::watcher::{
    is_minecraft_java_running, is_world_locked, world_gameplay_fingerprint, WorldFingerprint,
};
use crate::restic::client::{apply_world_retention, backup_world};
use crate::restic::find_restic_binary;
use crate::restic::models::{encode_snapshot_tags, BackupOutcome, BackupProgress, SnapshotTrigger};
use crate::restic::queue::RepoJobQueue;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};
use sysinfo::System;
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEntry {
    pub id: String,
    pub timestamp: String,
    pub level: String, // "info" | "success" | "warning" | "error"
    pub title: String,
    pub detail: String,
    pub world_id: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct WorldRuntimeState {
    pub is_locked: bool,
    pub pending_close_since: Option<Instant>,
    pub last_periodic_at: Option<Instant>,
    pub last_gameplay_fp: Option<WorldFingerprint>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldLockEvent {
    pub world_id: String,
    pub is_locked: bool,
    pub minecraft_running: bool,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<RwLock<AppConfig>>,
    pub repo_queue: RepoJobQueue,
    pub activity_log: Arc<RwLock<Vec<ActivityEntry>>>,
    pub world_states: Arc<RwLock<HashMap<String, WorldRuntimeState>>>,
    pub active_backup_world_id: Arc<RwLock<Option<String>>>,
}

impl AppState {
    pub fn new(config: AppConfig) -> Self {
        Self {
            config: Arc::new(RwLock::new(config)),
            repo_queue: RepoJobQueue::new(),
            activity_log: Arc::new(RwLock::new(Vec::new())),
            world_states: Arc::new(RwLock::new(HashMap::new())),
            active_backup_world_id: Arc::new(RwLock::new(None)),
        }
    }

    pub async fn log_activity(
        &self,
        app: &AppHandle,
        level: &str,
        title: impl Into<String>,
        detail: impl Into<String>,
        world_id: Option<String>,
    ) {
        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            timestamp: Utc::now().to_rfc3339(),
            level: level.to_string(),
            title: title.into(),
            detail: detail.into(),
            world_id,
        };
        {
            let mut log = self.activity_log.write().await;
            log.insert(0, entry.clone());
            if log.len() > 200 {
                log.truncate(200);
            }
        }
        let _ = app.emit("activity-log", &entry);
    }
}

pub async fn perform_world_backup(
    app: &AppHandle,
    state: &AppState,
    world_cfg: WorldConfig,
    trigger: SnapshotTrigger,
    message: Option<String>,
) -> Result<BackupOutcome, String> {
    let cfg = state.config.read().await.clone();
    let repo = cfg
        .active_repo
        .ok_or_else(|| "No backup repository configured".to_string())?;
    if !repo.initialized {
        return Err("Backup repository is not initialized yet".to_string());
    }

    let restic_bin = find_restic_binary(cfg.settings.restic_path.as_deref())
        .ok_or_else(|| "Restic binary not found. Please install Restic in Settings.".to_string())?;

    let password = get_repo_password(&repo.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Repository password missing from Windows Credential Manager".to_string())?;

    let elevated = is_process_elevated();
    let repo_path = repo.effective_path(elevated).to_string();

    if repo.location_type == RepoLocationType::Smb {
        let smb_pw = get_smb_password(&repo_path).ok().flatten();
        if let Err(e) = ensure_smb_connection(&repo_path, repo.smb_username.as_deref(), smb_pw.as_deref()) {
            state
                .log_activity(
                    app,
                    "warning",
                    "SMB Share Unavailable",
                    e.to_string(),
                    Some(world_cfg.world_id.clone()),
                )
                .await;
            return Err(e.to_string());
        }
    }

    if !check_destination_reachable(&repo_path, 3000).await {
        let msg = format!("Backup destination '{}' is currently offline or unreachable", repo_path);
        state
            .log_activity(
                app,
                "warning",
                "Backup Destination Offline",
                &msg,
                Some(world_cfg.world_id.clone()),
            )
            .await;
        return Err(msg);
    }

    let world_path = Path::new(&world_cfg.folder_path);
    if !world_path.is_dir() {
        return Err(format!("World folder does not exist: {}", world_cfg.folder_path));
    }

    let world_locked = is_world_locked(world_path);
    let mut use_vss = false;

    if trigger == SnapshotTrigger::Periodic || (world_locked && world_cfg.use_vss_for_periodic) {
        if world_cfg.use_vss_for_periodic {
            if elevated {
                use_vss = true;
            } else if world_cfg.allow_non_vss_fallback {
                state
                    .log_activity(
                        app,
                        "warning",
                        "Live Backup Without VSS",
                        "Running live backup in non-admin fallback mode (VSS disabled).",
                        Some(world_cfg.world_id.clone()),
                    )
                    .await;
            } else {
                let err = "Live periodic backup requires Windows VSS (Administrator mode). Click 'Restart as Admin' to enable safe live snapshots.".to_string();
                state
                    .log_activity(
                        app,
                        "warning",
                        "VSS Elevation Required",
                        &err,
                        Some(world_cfg.world_id.clone()),
                    )
                    .await;
                return Err(err);
            }
        }
    }

    let world_name = parse_level_dat(&world_path.join("level.dat"))
        .map(|m| m.level_name)
        .unwrap_or_else(|_| {
            world_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "Minecraft World".to_string())
        });

    let tags = encode_snapshot_tags(
        &world_cfg.world_id,
        &world_name,
        &trigger,
        message.as_deref(),
        use_vss,
    );

    {
        let mut active = state.active_backup_world_id.write().await;
        *active = Some(world_cfg.world_id.clone());
    }
    let _ = app.emit("backup-started", &world_cfg.world_id);

    let skip_if_unchanged = matches!(trigger, SnapshotTrigger::Periodic | SnapshotTrigger::GameClose);

    let app_for_prog = app.clone();
    let outcome_res = state
        .repo_queue
        .run_exclusive(|| async {
            let outcome = backup_world(
                &restic_bin,
                &repo_path,
                &password,
                &world_cfg.world_id,
                &world_cfg.folder_path,
                &tags,
                use_vss,
                skip_if_unchanged,
                |prog: BackupProgress| {
                    let _ = app_for_prog.emit("backup-progress", &prog);
                },
            )
            .await?;

            if !outcome.skipped {
                let prune_regular = trigger != SnapshotTrigger::PreRestore && world_cfg.auto_prune;
                let prune_safety =
                    trigger == SnapshotTrigger::PreRestore && world_cfg.auto_prune_safety;
                if prune_regular || prune_safety {
                    if let Err(e) = apply_world_retention(
                        &restic_bin,
                        &repo_path,
                        &password,
                        &world_cfg.world_id,
                        world_cfg.keep_last,
                        world_cfg.keep_daily,
                        world_cfg.keep_weekly,
                        world_cfg.keep_safety_last,
                        prune_regular,
                        prune_safety,
                        true,
                    )
                    .await
                    {
                        // Don't fail the backup itself if prune reports minor lock/error; log it
                        eprintln!("Auto-prune warning: {}", e);
                    }
                }
            }

            Ok::<BackupOutcome, crate::restic::ResticError>(outcome)
        })
        .await;

    {
        let mut active = state.active_backup_world_id.write().await;
        *active = None;
    }

    match outcome_res {
        Ok(outcome) => {
            let fp = world_gameplay_fingerprint(world_path);
            {
                let mut states = state.world_states.write().await;
                let entry = states.entry(world_cfg.world_id.clone()).or_default();
                entry.last_gameplay_fp = Some(fp);
                if trigger == SnapshotTrigger::Periodic {
                    entry.last_periodic_at = Some(Instant::now());
                }
            }

            if outcome.skipped {
                state
                    .log_activity(
                        app,
                        "info",
                        format!("No changes for {}", world_name),
                        "Skipped creating a duplicate snapshot (world files unchanged).",
                        Some(world_cfg.world_id.clone()),
                    )
                    .await;
            } else {
                let added_kb = outcome.data_added as f64 / 1024.0;
                let size_label = if added_kb >= 1024.0 {
                    format!("{:.2} MB", added_kb / 1024.0)
                } else {
                    format!("{:.1} KB", added_kb)
                };

                state
                    .log_activity(
                        app,
                        "success",
                        format!("Snapshot created for {}", world_name),
                        format!(
                            "ID {} • +{} new delta • {} changed, {} new files",
                            &outcome.snapshot_id.chars().take(8).collect::<String>(),
                            size_label,
                            outcome.files_changed,
                            outcome.files_new
                        ),
                        Some(world_cfg.world_id.clone()),
                    )
                    .await;
            }

            let _ = app.emit("backup-finished", &world_cfg.world_id);
            if !outcome.skipped {
                let _ = app.emit("snapshots-updated", &world_cfg.world_id);
            }
            Ok(outcome)
        }
        Err(e) => {
            let err_str = e.to_string();
            state
                .log_activity(
                    app,
                    "error",
                    format!("Backup failed for {}", world_name),
                    &err_str,
                    Some(world_cfg.world_id.clone()),
                )
                .await;
            let _ = app.emit("backup-finished", &world_cfg.world_id);
            Err(err_str)
        }
    }
}

pub fn start_background_loop(app: AppHandle, state: AppState) {
    tauri::async_runtime::spawn(async move {
        let mut sys = System::new();
        let mut ticker = tokio::time::interval(Duration::from_secs(2));

        loop {
            ticker.tick().await;

            let cfg = state.config.read().await.clone();
            let mc_running = is_minecraft_java_running(&mut sys);
            let debounce_secs = cfg.settings.close_debounce_seconds.max(1);
            let paused = cfg.settings.auto_backups_paused;
            let repo_ready = cfg
                .active_repo
                .as_ref()
                .map_or(false, |r| r.initialized);

            let worlds: Vec<WorldConfig> = cfg.worlds.values().cloned().collect();

            for world in worlds {
                let path = Path::new(&world.folder_path);
                if !path.is_dir() {
                    continue;
                }

                let now_locked = is_world_locked(path);
                let mut trigger_to_run: Option<(SnapshotTrigger, String)> = None;
                let mut lock_changed = false;

                {
                    let mut states = state.world_states.write().await;
                    let rt = states.entry(world.world_id.clone()).or_default();

                    if rt.is_locked != now_locked {
                        lock_changed = true;
                        if rt.is_locked && !now_locked {
                            // Transitioned Open -> Closed: start debounce timer
                            rt.pending_close_since = Some(Instant::now());
                        } else if !rt.is_locked && now_locked {
                            // Transitioned Closed -> Open: baseline periodic timer & gameplay fingerprint
                            // so standing idle right after opening never triggers a bogus snapshot.
                            rt.pending_close_since = None;
                            rt.last_periodic_at = Some(Instant::now());
                            rt.last_gameplay_fp = Some(world_gameplay_fingerprint(path));
                        }
                        rt.is_locked = now_locked;
                    }

                    if !paused && repo_ready {
                        // 1. Check debounced game/world close trigger
                        if !now_locked {
                            if let Some(closed_at) = rt.pending_close_since {
                                if closed_at.elapsed() >= Duration::from_secs(debounce_secs) {
                                    rt.pending_close_since = None;
                                    if world.auto_on_close {
                                        let reason = if mc_running {
                                            "Auto-snapshot on world close"
                                        } else {
                                            "Auto-snapshot on game close"
                                        };
                                        trigger_to_run =
                                            Some((SnapshotTrigger::GameClose, reason.to_string()));
                                    }
                                }
                            }
                        } else if world.periodic_enabled {
                            // 2. Check periodic live-play trigger (ONLY while actively playing!)
                            let interval = Duration::from_secs(
                                (world.periodic_interval_minutes.max(1) as u64) * 60,
                            );
                            let elapsed_ok = rt
                                .last_periodic_at
                                .map_or(false, |last| last.elapsed() >= interval);

                            if rt.last_periodic_at.is_none() {
                                rt.last_periodic_at = Some(Instant::now());
                                rt.last_gameplay_fp = Some(world_gameplay_fingerprint(path));
                            } else if elapsed_ok {
                                let current_fp = world_gameplay_fingerprint(path);
                                let modified_since_last = match &rt.last_gameplay_fp {
                                    Some(prev) => &current_fp != prev,
                                    None => false,
                                };

                                // Always advance timer so an idle world doesn't busy-loop
                                rt.last_periodic_at = Some(Instant::now());
                                if modified_since_last {
                                    trigger_to_run = Some((
                                        SnapshotTrigger::Periodic,
                                        format!(
                                            "Auto periodic snapshot ({}m interval)",
                                            world.periodic_interval_minutes
                                        ),
                                    ));
                                }
                            }
                        }
                    }
                }

                if lock_changed {
                    let _ = app.emit(
                        "world-lock-changed",
                        WorldLockEvent {
                            world_id: world.world_id.clone(),
                            is_locked: now_locked,
                            minecraft_running: mc_running,
                        },
                    );
                }

                if let Some((trigger, msg)) = trigger_to_run {
                    let app_clone = app.clone();
                    let state_clone = state.clone();
                    let world_clone = world.clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = perform_world_backup(
                            &app_clone,
                            &state_clone,
                            world_clone,
                            trigger,
                            Some(msg),
                        )
                        .await;
                    });
                }
            }
        }
    });
}
