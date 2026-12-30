use crate::restic::models::{
    decode_snapshot_tags, BackupOutcome, BackupProgress, DiffFileEntry, DiffResult, RepoStats,
    SnapshotSummary,
};
use crate::restic::ResticError;
use serde::Deserialize;
use std::path::Path;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn new_restic_command(bin: &Path, repo: Option<&str>, password: Option<&str>) -> Command {
    let mut cmd = Command::new(bin);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    if let Some(r) = repo {
        cmd.env("RESTIC_REPOSITORY", r);
    }
    if let Some(p) = password {
        cmd.env("RESTIC_PASSWORD", p);
    }
    // Disable interactive password prompt so commands fail cleanly instead of hanging
    cmd.stdin(Stdio::null());
    cmd
}

fn classify_error(code: i32, stderr: &str) -> ResticError {
    let lower = stderr.to_lowercase();
    if lower.contains("wrong password") || lower.contains("key could not be found") {
        ResticError::WrongPassword
    } else if lower.contains("is there a repository at the following location")
        || lower.contains("unable to open config file")
        || lower.contains("repository does not exist")
    {
        ResticError::RepoNotInitialized
    } else if lower.contains("repository is already locked") || lower.contains("unable to create lock") {
        ResticError::RepoLocked(stderr.trim().to_string())
    } else {
        ResticError::CommandFailed {
            code,
            stderr: stderr.trim().to_string(),
        }
    }
}

pub async fn read_version(bin: &Path) -> Result<String, ResticError> {
    let out = new_restic_command(bin, None, None)
        .arg("version")
        .output()
        .await?;
    if !out.status.success() {
        return Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ));
    }
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    Ok(text.lines().next().unwrap_or(&text).to_string())
}

pub async fn check_repo(bin: &Path, repo: &str, password: &str) -> Result<(), ResticError> {
    let out = new_restic_command(bin, Some(repo), Some(password))
        .args(["cat", "config"])
        .output()
        .await?;
    if out.status.success() {
        Ok(())
    } else {
        Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ))
    }
}

pub async fn init_repo(bin: &Path, repo: &str, password: &str) -> Result<(), ResticError> {
    let out = new_restic_command(bin, Some(repo), Some(password))
        .args(["init", "--json"])
        .output()
        .await?;
    if out.status.success() {
        Ok(())
    } else {
        Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ))
    }
}

pub async fn unlock_repo(bin: &Path, repo: &str, password: &str) -> Result<(), ResticError> {
    let out = new_restic_command(bin, Some(repo), Some(password))
        .arg("unlock")
        .output()
        .await?;
    if out.status.success() {
        Ok(())
    } else {
        Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ))
    }
}

#[derive(Deserialize)]
struct RawBackupLine {
    message_type: Option<String>,
    percent_done: Option<f64>,
    files_done: Option<u64>,
    total_files: Option<u64>,
    bytes_done: Option<u64>,
    total_bytes: Option<u64>,
    snapshot_id: Option<String>,
    files_new: Option<u64>,
    files_changed: Option<u64>,
    files_unmodified: Option<u64>,
    data_added: Option<u64>,
    total_files_processed: Option<u64>,
    total_bytes_processed: Option<u64>,
    total_duration: Option<f64>,
}

pub async fn backup_world<F>(
    bin: &Path,
    repo: &str,
    password: &str,
    world_id: &str,
    world_path: &str,
    tags: &[String],
    use_vss: bool,
    skip_if_unchanged: bool,
    mut on_progress: F,
) -> Result<BackupOutcome, ResticError>
where
    F: FnMut(BackupProgress),
{
    let mut cmd = new_restic_command(bin, Some(repo), Some(password));
    cmd.arg("backup")
        .arg(world_path)
        .arg("--json")
        .arg("--exclude")
        .arg("session.lock")
        .arg("--exclude")
        .arg("*.tmp");

    if skip_if_unchanged {
        cmd.arg("--skip-if-unchanged");
    }

    for tag in tags {
        cmd.arg("--tag").arg(tag);
    }
    if use_vss {
        cmd.arg("--use-fs-snapshot");
    }

    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd.spawn()?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| ResticError::ParseError("Failed to capture restic stdout".into()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| ResticError::ParseError("Failed to capture restic stderr".into()))?;

    let stderr_handle = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        let mut lines = Vec::new();
        while let Ok(Some(line)) = reader.next_line().await {
            if !line.trim().is_empty() {
                lines.push(line);
            }
        }
        lines
    });

    let mut reader = BufReader::new(stdout).lines();
    let mut outcome: Option<BackupOutcome> = None;

    while let Ok(Some(line)) = reader.next_line().await {
        if let Ok(parsed) = serde_json::from_str::<RawBackupLine>(&line) {
            match parsed.message_type.as_deref() {
                Some("status") => {
                    on_progress(BackupProgress {
                        world_id: world_id.to_string(),
                        percent_done: parsed.percent_done.unwrap_or(0.0),
                        files_done: parsed.files_done.unwrap_or(0),
                        total_files: parsed.total_files.unwrap_or(0),
                        bytes_done: parsed.bytes_done.unwrap_or(0),
                        total_bytes: parsed.total_bytes.unwrap_or(0),
                    });
                }
                Some("summary") => {
                    let files_new = parsed.files_new.unwrap_or(0);
                    let files_changed = parsed.files_changed.unwrap_or(0);
                    let snap_id = parsed.snapshot_id.unwrap_or_default();
                    let skipped = snap_id.is_empty() && skip_if_unchanged;
                    if !snap_id.is_empty() || skipped {
                        outcome = Some(BackupOutcome {
                            snapshot_id: snap_id,
                            skipped,
                            files_new,
                            files_changed,
                            files_unmodified: parsed.files_unmodified.unwrap_or(0),
                            data_added: parsed.data_added.unwrap_or(0),
                            total_files_processed: parsed.total_files_processed.unwrap_or(0),
                            total_bytes_processed: parsed.total_bytes_processed.unwrap_or(0),
                            total_duration: parsed.total_duration.unwrap_or(0.0),
                            warnings: Vec::new(),
                        });
                    }
                }
                _ => {}
            }
        }
    }

    let status = child.wait().await?;
    let stderr_lines = stderr_handle.await.unwrap_or_default();
    let code = status.code().unwrap_or(-1);

    // Restic exit code 0 = clean, 3 = completed with non-fatal warnings
    if code == 0 || (code == 3 && outcome.is_some()) {
        let mut res = outcome.ok_or_else(|| {
            ResticError::ParseError("Restic finished without emitting backup summary JSON".into())
        })?;
        if code == 3 {
            res.warnings = stderr_lines;
        }
        Ok(res)
    } else {
        Err(classify_error(code, &stderr_lines.join("\n")))
    }
}

#[derive(Deserialize)]
struct RawSnapshot {
    id: String,
    short_id: Option<String>,
    time: String,
    hostname: Option<String>,
    paths: Option<Vec<String>>,
    tags: Option<Vec<String>>,
}

pub async fn list_snapshots(
    bin: &Path,
    repo: &str,
    password: &str,
    world_id: Option<&str>,
) -> Result<Vec<SnapshotSummary>, ResticError> {
    let mut cmd = new_restic_command(bin, Some(repo), Some(password));
    cmd.args(["snapshots", "--json"]);
    if let Some(wid) = world_id {
        cmd.arg("--tag").arg(format!("world:{}", wid));
    } else {
        cmd.arg("--tag").arg("backmine");
    }

    let out = cmd.output().await?;
    if !out.status.success() {
        return Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ));
    }

    let raw_list: Vec<RawSnapshot> = serde_json::from_slice(&out.stdout)
        .map_err(|e| ResticError::ParseError(format!("snapshots JSON: {}", e)))?;

    let mut result: Vec<SnapshotSummary> = raw_list
        .into_iter()
        .map(|s| {
            let tags = s.tags.unwrap_or_default();
            let decoded = decode_snapshot_tags(&tags);
            let short_id = s
                .short_id
                .unwrap_or_else(|| s.id.chars().take(8).collect());
            SnapshotSummary {
                id: s.id,
                short_id,
                time: s.time,
                hostname: s.hostname.unwrap_or_default(),
                paths: s.paths.unwrap_or_default(),
                tags,
                world_id: decoded.world_id,
                world_name: decoded.world_name,
                trigger: decoded.trigger,
                message: decoded.message,
                vss_used: decoded.vss_used,
            }
        })
        .collect();

    // Newest first
    result.sort_by(|a, b| b.time.cmp(&a.time));
    Ok(result)
}

#[derive(Deserialize)]
struct RawDiffLine {
    message_type: Option<String>,
    modifier: Option<String>,
    action: Option<String>,
    path: Option<String>,
    changed_files: Option<u64>,
    added: Option<RawDiffStatsCounts>,
    removed: Option<RawDiffStatsCounts>,
}

#[derive(Deserialize)]
struct RawDiffStatsCounts {
    bytes: Option<u64>,
    files: Option<u64>,
}

pub async fn diff_snapshots(
    bin: &Path,
    repo: &str,
    password: &str,
    snap_a: &str,
    snap_b: &str,
) -> Result<DiffResult, ResticError> {
    let out = new_restic_command(bin, Some(repo), Some(password))
        .args(["diff", snap_a, snap_b, "--json"])
        .output()
        .await?;

    if !out.status.success() {
        return Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ));
    }

    let stdout_str = String::from_utf8_lossy(&out.stdout);
    Ok(parse_diff_output(snap_a, snap_b, &stdout_str))
}

pub fn parse_diff_output(snap_a: &str, snap_b: &str, stdout: &str) -> DiffResult {
    let mut changes = Vec::new();
    let mut changed_files = 0u64;
    let mut added_bytes = 0u64;
    let mut removed_bytes = 0u64;
    let mut added_files = 0u64;
    let mut removed_files = 0u64;

    for line in stdout.lines() {
        if let Ok(parsed) = serde_json::from_str::<RawDiffLine>(line) {
            match parsed.message_type.as_deref() {
                Some("change") => {
                    // Restic diff --json emits "modifier" (e.g. "+", "-", "M", "U", "T")
                    let kind = parsed.modifier.or(parsed.action);
                    if let (Some(action), Some(path)) = (kind, parsed.path) {
                        changes.push(DiffFileEntry { action, path });
                    }
                }
                Some("statistics") => {
                    changed_files = parsed.changed_files.unwrap_or(0);
                    added_bytes = parsed.added.as_ref().and_then(|a| a.bytes).unwrap_or(0);
                    added_files = parsed.added.as_ref().and_then(|a| a.files).unwrap_or(0);
                    removed_bytes = parsed.removed.as_ref().and_then(|r| r.bytes).unwrap_or(0);
                    removed_files = parsed.removed.as_ref().and_then(|r| r.files).unwrap_or(0);
                }
                _ => {}
            }
        }
    }

    if changed_files == 0 && !changes.is_empty() {
        changed_files = changes.len() as u64;
    }

    DiffResult {
        snapshot_a: snap_a.to_string(),
        snapshot_b: snap_b.to_string(),
        changes,
        changed_files,
        added_bytes,
        removed_bytes,
        added_files,
        removed_files,
    }
}

/// Restores a snapshot into `target_dir`.
/// Uses `<snapshot_id>:<subpath>` when available so Restic places the world contents directly
/// into `target_dir` without nesting `C/Users/...`.
pub async fn restore_snapshot(
    bin: &Path,
    repo: &str,
    password: &str,
    snapshot_id: &str,
    subpath: Option<&str>,
    target_dir: &Path,
) -> Result<(), ResticError> {
    let spec = match subpath {
        Some(p) => format!("{}:{}", snapshot_id, to_restic_subpath(p)),
        None => snapshot_id.to_string(),
    };

    let out = new_restic_command(bin, Some(repo), Some(password))
        .arg("restore")
        .arg(&spec)
        .arg("--target")
        .arg(target_dir)
        .output()
        .await?;

    if out.status.success() {
        return Ok(());
    }

    // Fallback: if subpath syntax wasn't matched (e.g. UNC path formatting), restore full snapshot
    if subpath.is_some() {
        let fallback = new_restic_command(bin, Some(repo), Some(password))
            .arg("restore")
            .arg(snapshot_id)
            .arg("--target")
            .arg(target_dir)
            .output()
            .await?;
        if fallback.status.success() {
            return Ok(());
        }
        return Err(classify_error(
            fallback.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&fallback.stderr),
        ));
    }

    Err(classify_error(
        out.status.code().unwrap_or(-1),
        &String::from_utf8_lossy(&out.stderr),
    ))
}

/// Converts a Windows path like `C:\Users\Romy\saves\World` or `\\NAS\Share\World`
/// into Restic's internal POSIX-like snapshot tree path (`/C/Users/Romy/saves/World`).
pub fn to_restic_subpath(win_path: &str) -> String {
    let trimmed = win_path.trim().replace('\\', "/");
    let bytes = trimmed.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        let drive = (bytes[0] as char).to_ascii_uppercase();
        let rest = trimmed[2..].trim_start_matches('/');
        if rest.is_empty() {
            format!("/{}", drive)
        } else {
            format!("/{}/{}", drive, rest)
        }
    } else if trimmed.starts_with("//") {
        format!("/{}", trimmed.trim_start_matches('/'))
    } else if trimmed.starts_with('/') {
        trimmed
    } else {
        format!("/{}", trimmed)
    }
}

/// Computes which snapshot IDs should be forgotten while keeping regular snapshots
/// (`Manual`, `GameClose`, `Periodic`) completely isolated from safety snapshots (`PreRestore`).
/// Expects `snapshots` sorted newest-first.
pub fn select_snapshots_to_forget(
    snapshots: &[SnapshotSummary],
    keep_last: Option<u32>,
    keep_daily: Option<u32>,
    keep_weekly: Option<u32>,
    keep_safety_last: Option<u32>,
    prune_regular: bool,
    prune_safety: bool,
) -> Vec<String> {
    use chrono::{DateTime, Datelike};
    use std::collections::HashSet;

    let mut to_forget = Vec::new();

    if prune_regular {
        let regular: Vec<&SnapshotSummary> = snapshots
            .iter()
            .filter(|s| s.trigger != crate::restic::models::SnapshotTrigger::PreRestore)
            .collect();
        let has_regular_policy = keep_last.unwrap_or(0) > 0
            || keep_daily.unwrap_or(0) > 0
            || keep_weekly.unwrap_or(0) > 0;

        if has_regular_policy {
            let mut keep_ids = HashSet::new();

            if let Some(n) = keep_last.filter(|&v| v > 0) {
                for s in regular.iter().take(n as usize) {
                    keep_ids.insert(s.id.clone());
                }
            }

            if let Some(d) = keep_daily.filter(|&v| v > 0) {
                let mut seen_days = HashSet::new();
                for s in &regular {
                    if let Ok(dt) = DateTime::parse_from_rfc3339(&s.time) {
                        let day_key = dt.date_naive();
                        if seen_days.len() < d as usize || seen_days.contains(&day_key) {
                            if seen_days.insert(day_key) {
                                keep_ids.insert(s.id.clone());
                            }
                        }
                    }
                }
            }

            if let Some(w) = keep_weekly.filter(|&v| v > 0) {
                let mut seen_weeks = HashSet::new();
                for s in &regular {
                    if let Ok(dt) = DateTime::parse_from_rfc3339(&s.time) {
                        let iso = dt.iso_week();
                        let week_key = (iso.year(), iso.week());
                        if seen_weeks.len() < w as usize || seen_weeks.contains(&week_key) {
                            if seen_weeks.insert(week_key) {
                                keep_ids.insert(s.id.clone());
                            }
                        }
                    }
                }
            }

            for s in regular {
                if !keep_ids.contains(&s.id) {
                    to_forget.push(s.id.clone());
                }
            }
        }
    }

    if prune_safety {
        if let Some(n) = keep_safety_last.filter(|&v| v > 0) {
            let safety: Vec<&SnapshotSummary> = snapshots
                .iter()
                .filter(|s| s.trigger == crate::restic::models::SnapshotTrigger::PreRestore)
                .collect();
            for s in safety.into_iter().skip(n as usize) {
                to_forget.push(s.id.clone());
            }
        }
    }

    to_forget
}

pub async fn forget_snapshot_ids(
    bin: &Path,
    repo: &str,
    password: &str,
    ids: &[String],
    prune: bool,
) -> Result<(), ResticError> {
    if ids.is_empty() {
        return Ok(());
    }

    let mut cmd = new_restic_command(bin, Some(repo), Some(password));
    cmd.arg("forget");
    for id in ids {
        cmd.arg(id);
    }
    if prune {
        cmd.arg("--prune");
    }

    let out = cmd.output().await?;
    if out.status.success() {
        Ok(())
    } else {
        Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ))
    }
}

pub async fn apply_world_retention(
    bin: &Path,
    repo: &str,
    password: &str,
    world_id: &str,
    keep_last: Option<u32>,
    keep_daily: Option<u32>,
    keep_weekly: Option<u32>,
    keep_safety_last: Option<u32>,
    prune_regular: bool,
    prune_safety: bool,
    prune_chunks: bool,
) -> Result<usize, ResticError> {
    if !prune_regular && !prune_safety {
        return Ok(0);
    }
    let snapshots = list_snapshots(bin, repo, password, Some(world_id)).await?;
    let to_forget = select_snapshots_to_forget(
        &snapshots,
        keep_last,
        keep_daily,
        keep_weekly,
        keep_safety_last,
        prune_regular,
        prune_safety,
    );
    if to_forget.is_empty() {
        return Ok(0);
    }
    let count = to_forget.len();
    forget_snapshot_ids(bin, repo, password, &to_forget, prune_chunks).await?;
    Ok(count)
}

pub async fn delete_single_snapshot(
    bin: &Path,
    repo: &str,
    password: &str,
    snapshot_id: &str,
    prune: bool,
) -> Result<(), ResticError> {
    let mut cmd = new_restic_command(bin, Some(repo), Some(password));
    cmd.args(["forget", snapshot_id]);
    if prune {
        cmd.arg("--prune");
    }
    let out = cmd.output().await?;
    if out.status.success() {
        Ok(())
    } else {
        Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ))
    }
}

#[derive(Deserialize)]
struct RawStats {
    total_size: Option<u64>,
    total_file_count: Option<u64>,
    snapshots_count: Option<usize>,
}

pub async fn repo_stats(bin: &Path, repo: &str, password: &str) -> Result<RepoStats, ResticError> {
    let out = new_restic_command(bin, Some(repo), Some(password))
        .args(["stats", "--mode", "raw-data", "--json"])
        .output()
        .await?;

    if !out.status.success() {
        return Err(classify_error(
            out.status.code().unwrap_or(-1),
            &String::from_utf8_lossy(&out.stderr),
        ));
    }

    let raw: RawStats = serde_json::from_slice(&out.stdout)
        .map_err(|e| ResticError::ParseError(format!("stats JSON: {}", e)))?;

    Ok(RepoStats {
        total_size: raw.total_size.unwrap_or(0),
        total_file_count: raw.total_file_count.unwrap_or(0),
        snapshots_count: raw.snapshots_count.unwrap_or(0),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_windows_paths_to_restic_subpath() {
        assert_eq!(
            to_restic_subpath(r"C:\Users\Romy\.minecraft\saves\MyWorld"),
            "/C/Users/Romy/.minecraft/saves/MyWorld"
        );
        assert_eq!(
            to_restic_subpath(r"\\NAS\Backups\Worlds\Survival"),
            "/NAS/Backups/Worlds/Survival"
        );
    }

    #[test]
    fn parses_restic_diff_json_lines() {
        let sample = r#"{"message_type":"change","modifier":"+","path":"/region/r.0.0.mca"}
{"message_type":"change","modifier":"M","path":"/level.dat"}
{"message_type":"statistics","changed_files":2,"added":{"files":1,"bytes":4096},"removed":{"files":0,"bytes":512}}"#;
        let diff = parse_diff_output("aaa", "bbb", sample);
        assert_eq!(diff.changes.len(), 2);
        assert_eq!(diff.changes[0].action, "+");
        assert_eq!(diff.changes[1].action, "M");
        assert_eq!(diff.changed_files, 2);
        assert_eq!(diff.added_files, 1);
        assert_eq!(diff.added_bytes, 4096);
        assert_eq!(diff.removed_bytes, 512);
    }

    #[test]
    fn separates_regular_and_safety_retention_buckets() {
        use crate::restic::models::SnapshotTrigger;
        let mk = |id: &str, time: &str, trigger: SnapshotTrigger| SnapshotSummary {
            id: id.into(),
            short_id: id.into(),
            time: time.into(),
            hostname: "pc".into(),
            paths: vec![],
            tags: vec![],
            world_id: Some("w1".into()),
            world_name: Some("Survival".into()),
            trigger,
            message: None,
            vss_used: false,
        };

        let snaps = vec![
            mk("reg1", "2026-12-30T12:00:00Z", SnapshotTrigger::Manual),
            mk("saf1", "2026-12-30T11:50:00Z", SnapshotTrigger::PreRestore),
            mk("reg2", "2026-12-30T11:00:00Z", SnapshotTrigger::GameClose),
            mk("saf2", "2026-12-30T10:50:00Z", SnapshotTrigger::PreRestore),
            mk("reg3", "2026-12-29T10:00:00Z", SnapshotTrigger::Periodic),
        ];

        // Regular only (keep_last = 2) must NOT delete safety snapshots
        let reg_only = select_snapshots_to_forget(&snaps, Some(2), None, None, Some(1), true, false);
        assert_eq!(reg_only, vec!["reg3".to_string()]);

        // Safety only (keep_safety_last = 1) must NOT delete regular snapshots
        let saf_only = select_snapshots_to_forget(&snaps, Some(1), None, None, Some(1), false, true);
        assert_eq!(saf_only, vec!["saf2".to_string()]);

        // Both buckets independently
        let both = select_snapshots_to_forget(&snaps, Some(1), None, None, Some(1), true, true);
        assert!(both.contains(&"reg2".to_string()));
        assert!(both.contains(&"reg3".to_string()));
        assert!(both.contains(&"saf2".to_string()));
        assert!(!both.contains(&"reg1".to_string()));
        assert!(!both.contains(&"saf1".to_string()));
    }
}
