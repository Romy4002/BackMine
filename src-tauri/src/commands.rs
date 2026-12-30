use crate::config::{
    is_restic_repo_dir, resolve_repo_folder_path, AppConfig, AppSettings, RepoConfig,
    RepoLocationType, WorldConfig,
};
use crate::credentials::{
    check_destination_reachable, ensure_smb_connection, get_repo_password, get_smb_password,
    is_auto_elevate_task_registered, is_process_elevated, register_auto_elevate_task,
    relaunch_as_admin, relaunch_as_admin_with_args, relaunch_via_elevated_task,
    remove_auto_elevate_task, resolve_mapped_drive_to_unc, store_repo_password,
    store_smb_password,
};
use crate::minecraft::restore::{execute_restore, RestoreMode, RestoreResult};
use crate::minecraft::scanner::{
    discover_available_worlds, load_tracked_worlds, DetectedWorld, DiscoveredWorld,
};
use crate::restic::client::{
    apply_world_retention, check_repo, delete_single_snapshot, diff_snapshots, init_repo,
    list_snapshots, repo_stats, unlock_repo,
};
use crate::restic::models::{
    BackupOutcome, DiffResult, RepoStats, ResticStatus, SnapshotSummary, SnapshotTrigger,
};
use crate::restic::{download_official_restic, find_restic_binary, get_restic_status, ResticError};
use crate::scheduler::{perform_world_backup, ActivityEntry, AppState};
use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatusDto {
    pub restic: ResticStatus,
    pub is_elevated: bool,
    pub auto_elevate_task_registered: bool,
    pub active_repo: Option<RepoConfig>,
    pub repo_online: bool,
    pub settings: AppSettings,
    pub active_backup_world_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectRepoRequest {
    pub location_type: RepoLocationType,
    pub path: String,
    pub smb_username: Option<String>,
    pub smb_password: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInspectionResult {
    pub is_restic_repo: bool,
    pub resolved_path: String,
    pub suggested_name: String,
    pub resolved_unc_path: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupRepoRequest {
    pub name: String,
    pub location_type: RepoLocationType,
    pub path: String,
    pub password: String,
    pub smb_username: Option<String>,
    pub smb_password: Option<String>,
    pub create_if_missing: bool,
}

async fn resolve_repo_context(
    state: &AppState,
) -> Result<(std::path::PathBuf, String, String, RepoConfig), String> {
    let cfg = state.config.read().await.clone();
    let repo = cfg
        .active_repo
        .ok_or_else(|| "No backup repository configured".to_string())?;
    let restic_bin = find_restic_binary(cfg.settings.restic_path.as_deref())
        .ok_or_else(|| "Restic binary not found".to_string())?;
    let password = get_repo_password(&repo.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Repository password not found in Windows Credential Manager".to_string())?;
    let elevated = is_process_elevated();
    let effective_path = repo.effective_path(elevated).to_string();

    if repo.location_type == RepoLocationType::Smb {
        let smb_pw = get_smb_password(&effective_path).ok().flatten();
        ensure_smb_connection(&effective_path, repo.smb_username.as_deref(), smb_pw.as_deref())
            .map_err(|e| e.to_string())?;
    }

    if !check_destination_reachable(&effective_path, 3000).await {
        return Err(format!(
            "Repository destination '{}' is offline or unreachable",
            effective_path
        ));
    }

    Ok((restic_bin, effective_path, password, repo))
}

#[tauri::command]
pub async fn get_system_status(state: State<'_, AppState>) -> Result<SystemStatusDto, String> {
    let cfg = state.config.read().await.clone();
    let restic = get_restic_status(cfg.settings.restic_path.as_deref()).await;
    let is_elevated = is_process_elevated();
    let auto_elevate_task_registered = is_auto_elevate_task_registered();
    let active_backup_world_id = state.active_backup_world_id.read().await.clone();

    let repo_online = if let Some(repo) = &cfg.active_repo {
        let eff = repo.effective_path(is_elevated).to_string();
        if repo.location_type == RepoLocationType::Smb {
            let smb_pw = get_smb_password(&eff).ok().flatten();
            let _ = ensure_smb_connection(&eff, repo.smb_username.as_deref(), smb_pw.as_deref());
        }
        check_destination_reachable(&eff, 2000).await
    } else {
        false
    };

    Ok(SystemStatusDto {
        restic,
        is_elevated,
        auto_elevate_task_registered,
        active_repo: cfg.active_repo,
        repo_online,
        settings: cfg.settings,
        active_backup_world_id,
    })
}

#[tauri::command]
pub async fn install_restic(app: AppHandle, state: State<'_, AppState>) -> Result<ResticStatus, String> {
    let path = download_official_restic()
        .await
        .map_err(|e| e.to_string())?;
    {
        let mut cfg = state.config.write().await;
        cfg.settings.restic_path = Some(path.to_string_lossy().to_string());
        cfg.save().map_err(|e| e.to_string())?;
    }
    let status = get_restic_status(Some(&path.to_string_lossy())).await;
    state
        .log_activity(
            &app,
            "success",
            "Restic installed",
            format!(
                "Verified official binary ({})",
                status.version.as_deref().unwrap_or("ready")
            ),
            None,
        )
        .await;
    Ok(status)
}

#[tauri::command]
pub async fn set_custom_restic_path(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<ResticStatus, String> {
    let status = get_restic_status(path.as_deref()).await;
    if path.is_some() && !status.installed {
        return Err("Selected file is not a valid Restic executable".to_string());
    }
    let mut cfg = state.config.write().await;
    cfg.settings.restic_path = path;
    cfg.save().map_err(|e| e.to_string())?;
    Ok(status)
}

#[tauri::command]
pub async fn inspect_repository_path(
    req: InspectRepoRequest,
) -> Result<RepoInspectionResult, String> {
    let raw = req.path.trim().replace('/', "\\");
    let clean_path = raw.trim_end_matches('\\').to_string();
    if clean_path.is_empty() {
        return Err("Repository path cannot be empty".to_string());
    }

    let elevated = is_process_elevated();
    let resolved_unc = resolve_mapped_drive_to_unc(&clean_path);
    let effective_path = if elevated {
        resolved_unc.as_deref().unwrap_or(&clean_path)
    } else {
        &clean_path
    };

    if req.location_type == RepoLocationType::Smb {
        let smb_pw = req
            .smb_password
            .clone()
            .filter(|s| !s.is_empty())
            .or_else(|| get_smb_password(effective_path).ok().flatten());
        ensure_smb_connection(effective_path, req.smb_username.as_deref(), smb_pw.as_deref())
            .map_err(|e| e.to_string())?;

        if !check_destination_reachable(effective_path, 3500).await {
            return Err(format!(
                "Could not reach SMB destination '{}'. Check network/share permissions.",
                effective_path
            ));
        }
    }

    let p = Path::new(effective_path);
    let is_restic_repo = p.is_dir() && is_restic_repo_dir(p);
    let suggested_name = if is_restic_repo {
        p.file_name()
            .and_then(|n| n.to_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("BackMine Repository")
            .to_string()
    } else {
        "BackMine Repository".to_string()
    };

    Ok(RepoInspectionResult {
        is_restic_repo,
        resolved_path: clean_path,
        suggested_name,
        resolved_unc_path: resolved_unc,
    })
}

#[tauri::command]
pub async fn setup_repository(
    app: AppHandle,
    state: State<'_, AppState>,
    req: SetupRepoRequest,
) -> Result<RepoConfig, String> {
    if req.path.trim().is_empty() {
        return Err("Repository path cannot be empty".to_string());
    }
    if req.password.trim().is_empty() {
        return Err("Repository password cannot be empty".to_string());
    }

    let cfg_snapshot = state.config.read().await.clone();
    let restic_bin = find_restic_binary(cfg_snapshot.settings.restic_path.as_deref())
        .ok_or_else(|| "Please install Restic before setting up a repository".to_string())?;

    let elevated = is_process_elevated();
    let clean_base = req
        .path
        .trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_string();

    // Establish SMB auth against the user-entered path first so we can inspect for an existing repo.
    if req.location_type == RepoLocationType::Smb {
        let base_unc = resolve_mapped_drive_to_unc(&clean_base);
        let auth_path = if elevated {
            base_unc.as_deref().unwrap_or(&clean_base)
        } else {
            &clean_base
        };
        if let Some(smb_pw) = req.smb_password.as_deref().filter(|s| !s.is_empty()) {
            store_smb_password(auth_path, smb_pw).map_err(|e| e.to_string())?;
        }
        let smb_pw = req
            .smb_password
            .clone()
            .filter(|s| !s.is_empty())
            .or_else(|| get_smb_password(auth_path).ok().flatten());
        ensure_smb_connection(auth_path, req.smb_username.as_deref(), smb_pw.as_deref())
            .map_err(|e| e.to_string())?;

        if !check_destination_reachable(auth_path, 3500).await {
            return Err(format!(
                "Could not reach SMB destination '{}'. Check network/share permissions.",
                auth_path
            ));
        }
    }

    let base_unc = resolve_mapped_drive_to_unc(&clean_base);
    let effective_base = if elevated {
        base_unc.as_deref().unwrap_or(&clean_base)
    } else {
        &clean_base
    };
    let already_repo_at_base = is_restic_repo_dir(Path::new(effective_base));
    let repo_label = if !req.name.trim().is_empty() {
        req.name.trim().to_string()
    } else if already_repo_at_base {
        Path::new(effective_base)
            .file_name()
            .and_then(|n| n.to_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("BackMine Repository")
            .to_string()
    } else {
        "BackMine Repository".to_string()
    };

    // Existing repos open directly; new repos get their own subfolder named after repo_label.
    let final_path = if req.create_if_missing && !already_repo_at_base {
        resolve_repo_folder_path(&clean_base, &repo_label)
    } else {
        clean_base.clone()
    };
    let resolved_unc = resolve_mapped_drive_to_unc(&final_path);
    let effective_path = if elevated {
        resolved_unc.as_deref().unwrap_or(&final_path)
    } else {
        &final_path
    };

    if req.create_if_missing
        && (req.location_type == RepoLocationType::Local || !Path::new(effective_path).exists())
    {
        std::fs::create_dir_all(effective_path).map_err(|e| e.to_string())?;
    }

    state
        .repo_queue
        .run_exclusive(|| async {
            match check_repo(&restic_bin, effective_path, &req.password).await {
                Ok(()) => Ok(()),
                Err(ResticError::RepoNotInitialized) if req.create_if_missing => {
                    init_repo(&restic_bin, effective_path, &req.password)
                        .await
                        .map_err(|e| e.to_string())
                }
                Err(e) => Err(e.to_string()),
            }
        })
        .await?;

    let repo_id = "default".to_string();
    store_repo_password(&repo_id, &req.password).map_err(|e| e.to_string())?;

    let repo_cfg = RepoConfig {
        id: repo_id,
        name: repo_label,
        location_type: req.location_type,
        path: final_path,
        resolved_unc_path: resolved_unc,
        smb_username: req.smb_username.filter(|s| !s.trim().is_empty()),
        initialized: true,
    };

    {
        let mut cfg = state.config.write().await;
        cfg.active_repo = Some(repo_cfg.clone());
        cfg.save().map_err(|e| e.to_string())?;
    }

    state
        .log_activity(
            &app,
            "success",
            "Repository connected",
            format!("Connected to {}", repo_cfg.path),
            None,
        )
        .await;

    Ok(repo_cfg)
}

#[tauri::command]
pub async fn get_repo_password_for_export(state: State<'_, AppState>) -> Result<String, String> {
    let cfg = state.config.read().await;
    let repo = cfg
        .active_repo
        .as_ref()
        .ok_or_else(|| "No active repository".to_string())?;
    get_repo_password(&repo.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Password not found in Windows Credential Manager".to_string())
}

#[tauri::command]
pub async fn scan_worlds(state: State<'_, AppState>) -> Result<Vec<DetectedWorld>, String> {
    let cfg = state.config.read().await;
    Ok(load_tracked_worlds(&cfg))
}

#[tauri::command]
pub async fn discover_worlds(state: State<'_, AppState>) -> Result<Vec<DiscoveredWorld>, String> {
    let cfg = state.config.read().await;
    Ok(discover_available_worlds(&cfg))
}

#[tauri::command]
pub async fn add_world(
    app: AppHandle,
    state: State<'_, AppState>,
    folder_path: String,
    launcher: Option<String>,
    is_custom: Option<bool>,
) -> Result<Vec<DetectedWorld>, String> {
    let p = Path::new(&folder_path);
    if !p.is_dir() || !p.join("level.dat").is_file() {
        return Err(
            "Selected folder is not a valid Minecraft world (level.dat not found).".to_string(),
        );
    }

    let custom_flag = is_custom.unwrap_or(false);
    let launcher_label = launcher.unwrap_or_else(|| "Custom World".to_string());
    let key = AppConfig::normalize_path_key(&folder_path);

    // If not already tracked, check the active Restic repository for an existing world_id
    // matching this folder path (reconnects legacy random-UUID snapshots on re-add).
    let already_tracked = {
        let cfg = state.config.read().await;
        cfg.find_world_by_path(&folder_path).is_some()
    };

    let matched_existing_id = if !already_tracked {
        match resolve_repo_context(&state).await {
            Ok((bin, repo_path, password, _)) => list_snapshots(&bin, &repo_path, &password, None)
                .await
                .ok()
                .and_then(|snaps| {
                    // list_snapshots returns newest-first, so this picks the latest matching world_id
                    snaps.into_iter().find_map(|s| {
                        let path_matches = s
                            .paths
                            .iter()
                            .any(|sp| AppConfig::normalize_path_key(sp) == key);
                        if path_matches {
                            s.world_id
                        } else {
                            None
                        }
                    })
                }),
            Err(_) => None,
        }
    } else {
        None
    };

    let reconnected = matched_existing_id.is_some();

    let (added, worlds) = {
        let mut cfg = state.config.write().await;
        let world_cfg = cfg.ensure_world_with_id(
            &folder_path,
            &launcher_label,
            custom_flag,
            matched_existing_id,
        );
        if custom_flag {
            if !cfg
                .settings
                .custom_world_paths
                .iter()
                .any(|existing| AppConfig::normalize_path_key(existing) == key)
            {
                cfg.settings.custom_world_paths.push(folder_path.clone());
            }
        }
        cfg.save().map_err(|e| e.to_string())?;
        (world_cfg, load_tracked_worlds(&cfg))
    };

    state
        .log_activity(
            &app,
            "info",
            if reconnected {
                "World reconnected"
            } else {
                "World added"
            },
            if reconnected {
                format!("Now tracking {} (reconnected existing snapshot history)", folder_path)
            } else {
                format!("Now tracking {}", folder_path)
            },
            Some(added.world_id),
        )
        .await;

    Ok(worlds)
}

#[tauri::command]
pub async fn add_custom_world(
    app: AppHandle,
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<Vec<DetectedWorld>, String> {
    add_world(app, state, folder_path, Some("Custom World".to_string()), Some(true)).await
}

#[tauri::command]
pub async fn remove_world(
    app: AppHandle,
    state: State<'_, AppState>,
    world_id: String,
) -> Result<Vec<DetectedWorld>, String> {
    let (removed_path, worlds) = {
        let mut cfg = state.config.write().await;
        let removed = cfg.worlds.remove(&world_id);
        let removed_path = removed.as_ref().map(|w| w.folder_path.clone());
        if let Some(ref p) = removed_path {
            let key = AppConfig::normalize_path_key(p);
            cfg.settings
                .custom_world_paths
                .retain(|existing| AppConfig::normalize_path_key(existing) != key);
        }
        cfg.save().map_err(|e| e.to_string())?;
        (removed_path, load_tracked_worlds(&cfg))
    };

    state.world_states.write().await.remove(&world_id);

    if let Some(p) = removed_path {
        state
            .log_activity(
                &app,
                "info",
                "World removed from tracking",
                format!("Stopped tracking {} (world files & snapshots preserved)", p),
                None,
            )
            .await;
    }

    Ok(worlds)
}

#[tauri::command]
pub async fn update_world_config(
    state: State<'_, AppState>,
    world_config: WorldConfig,
) -> Result<WorldConfig, String> {
    let mut cfg = state.config.write().await;
    cfg.worlds
        .insert(world_config.world_id.clone(), world_config.clone());
    cfg.save().map_err(|e| e.to_string())?;
    Ok(world_config)
}

#[tauri::command]
pub async fn update_app_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let mut cfg = state.config.write().await;
    cfg.settings = settings.clone();
    cfg.save().map_err(|e| e.to_string())?;
    Ok(settings)
}

#[tauri::command]
pub async fn create_snapshot(
    app: AppHandle,
    state: State<'_, AppState>,
    world_id: String,
    message: Option<String>,
) -> Result<BackupOutcome, String> {
    let world_cfg = {
        let cfg = state.config.read().await;
        cfg.worlds
            .get(&world_id)
            .cloned()
            .ok_or_else(|| "World not found in configuration".to_string())?
    };

    perform_world_backup(&app, &state, world_cfg, SnapshotTrigger::Manual, message).await
}

#[tauri::command]
pub async fn list_world_snapshots(
    state: State<'_, AppState>,
    world_id: Option<String>,
) -> Result<Vec<SnapshotSummary>, String> {
    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    list_snapshots(&bin, &repo_path, &password, world_id.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn compare_snapshots(
    state: State<'_, AppState>,
    snapshot_a: String,
    snapshot_b: String,
) -> Result<DiffResult, String> {
    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    diff_snapshots(&bin, &repo_path, &password, &snapshot_a, &snapshot_b)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn restore_world_snapshot(
    app: AppHandle,
    state: State<'_, AppState>,
    world_id: String,
    snapshot_id: String,
    snapshot_subpath: Option<String>,
    mode: RestoreMode,
) -> Result<RestoreResult, String> {
    let world_cfg = {
        let cfg = state.config.read().await;
        cfg.worlds
            .get(&world_id)
            .cloned()
            .ok_or_else(|| "World not found".to_string())?
    };

    let world_path = Path::new(&world_cfg.folder_path);
    if mode == RestoreMode::Overwrite
        && crate::minecraft::watcher::is_world_locked(world_path)
    {
        return Err(
            "World is currently open in Minecraft. Please save & quit to the title screen before reverting."
                .to_string(),
        );
    }

    // Create automatic pre-restore safety snapshot before overwriting an existing world
    let mut safety_id = None;
    if mode == RestoreMode::Overwrite
        && world_cfg.safety_snapshot_before_restore
        && world_path.is_dir()
    {
        let outcome = perform_world_backup(
            &app,
            &state,
            world_cfg.clone(),
            SnapshotTrigger::PreRestore,
            Some(format!(
                "Safety backup before reverting to {}",
                snapshot_id.chars().take(8).collect::<String>()
            )),
        )
        .await?;
        safety_id = Some(outcome.snapshot_id);
    }

    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    let world_name = crate::minecraft::scanner::parse_level_dat(&world_path.join("level.dat"))
        .map(|m| m.level_name)
        .unwrap_or_else(|_| "Minecraft World".to_string());

    let mut result = state
        .repo_queue
        .run_exclusive(|| async {
            execute_restore(
                &bin,
                &repo_path,
                &password,
                &snapshot_id,
                snapshot_subpath.as_deref(),
                world_path,
                &world_name,
                mode.clone(),
            )
            .await
            .map_err(|e| e.to_string())
        })
        .await?;

    result.safety_snapshot_id = safety_id;

    state
        .log_activity(
            &app,
            "success",
            format!("Restored {}", world_name),
            format!(
                "Reverted to snapshot {} ({:?}) -> {}",
                snapshot_id.chars().take(8).collect::<String>(),
                result.mode,
                result.restored_path
            ),
            Some(world_id.clone()),
        )
        .await;

    let _ = app.emit("snapshots-updated", &world_id);
    Ok(result)
}

#[tauri::command]
pub async fn prune_world_snapshots(
    app: AppHandle,
    state: State<'_, AppState>,
    world_id: String,
) -> Result<(), String> {
    let world_cfg = {
        let cfg = state.config.read().await;
        cfg.worlds
            .get(&world_id)
            .cloned()
            .ok_or_else(|| "World not found".to_string())?
    };

    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    let removed = state
        .repo_queue
        .run_exclusive(|| async {
            apply_world_retention(
                &bin,
                &repo_path,
                &password,
                &world_id,
                world_cfg.keep_last,
                world_cfg.keep_daily,
                world_cfg.keep_weekly,
                world_cfg.keep_safety_last,
                true,
                true,
                true,
            )
            .await
            .map_err(|e| e.to_string())
        })
        .await?;

    state
        .log_activity(
            &app,
            "info",
            "Pruned old snapshots",
            format!("Removed {} snapshot(s) across regular and safety retention policies", removed),
            Some(world_id.clone()),
        )
        .await;
    let _ = app.emit("snapshots-updated", &world_id);
    Ok(())
}

#[tauri::command]
pub async fn delete_snapshot(
    app: AppHandle,
    state: State<'_, AppState>,
    world_id: String,
    snapshot_id: String,
) -> Result<(), String> {
    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    state
        .repo_queue
        .run_exclusive(|| async {
            delete_single_snapshot(&bin, &repo_path, &password, &snapshot_id, true)
                .await
                .map_err(|e| e.to_string())
        })
        .await?;

    state
        .log_activity(
            &app,
            "info",
            "Deleted snapshot",
            format!(
                "Removed snapshot {} and pruned unused chunks",
                snapshot_id.chars().take(8).collect::<String>()
            ),
            Some(world_id.clone()),
        )
        .await;
    let _ = app.emit("snapshots-updated", &world_id);
    Ok(())
}

#[tauri::command]
pub async fn get_repo_stats(state: State<'_, AppState>) -> Result<RepoStats, String> {
    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    repo_stats(&bin, &repo_path, &password)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn unlock_stale_repo(state: State<'_, AppState>) -> Result<(), String> {
    let (bin, repo_path, password, _) = resolve_repo_context(&state).await?;
    state
        .repo_queue
        .run_exclusive(|| async {
            unlock_repo(&bin, &repo_path, &password)
                .await
                .map_err(|e| e.to_string())
        })
        .await
}

#[tauri::command]
pub async fn get_activity_log(state: State<'_, AppState>) -> Result<Vec<ActivityEntry>, String> {
    Ok(state.activity_log.read().await.clone())
}

#[tauri::command]
pub async fn clear_activity_log(state: State<'_, AppState>) -> Result<(), String> {
    state.activity_log.write().await.clear();
    Ok(())
}

#[tauri::command]
pub async fn restart_as_admin(app: AppHandle) -> Result<(), String> {
    relaunch_as_admin().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn enable_remembered_admin(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    {
        let mut cfg = state.config.write().await;
        cfg.settings.remember_admin_for_vss = true;
        cfg.save().map_err(|e| e.to_string())?;
    }

    if is_process_elevated() {
        register_auto_elevate_task().map_err(|e| e.to_string())?;
        state
            .log_activity(
                &app,
                "success",
                "VSS Admin remembered",
                "Registered Windows elevated launcher task (no future UAC prompts).",
                None,
            )
            .await;
        return Ok(true);
    }

    // If the elevated task already exists, relaunch silently with zero UAC prompt
    if is_auto_elevate_task_registered() {
        relaunch_via_elevated_task().map_err(|e| e.to_string())?;
        app.exit(0);
        return Ok(true);
    }

    // First-time setup: one UAC prompt that automatically registers the scheduled task
    relaunch_as_admin_with_args(Some("--setup-elevated-task")).map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(false)
}

#[tauri::command]
pub async fn disable_remembered_admin(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    {
        let mut cfg = state.config.write().await;
        cfg.settings.remember_admin_for_vss = false;
        cfg.save().map_err(|e| e.to_string())?;
    }
    if is_process_elevated() {
        remove_auto_elevate_task().map_err(|e| e.to_string())?;
    }
    state
        .log_activity(
            &app,
            "info",
            "Remembered Admin disabled",
            "BackMine will launch normally on next startup.",
            None,
        )
        .await;
    Ok(())
}
