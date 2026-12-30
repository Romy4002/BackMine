use crate::minecraft::scanner::update_level_name;
use crate::minecraft::watcher::is_world_locked;
use crate::restic::client::restore_snapshot;
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum RestoreError {
    #[error("World is currently open in Minecraft. Save and quit to the title screen before reverting.")]
    WorldLocked,
    #[error("Restic restore error: {0}")]
    Restic(#[from] crate::restic::ResticError),
    #[error("Could not locate restored world directory (level.dat missing)")]
    MissingLevelDat,
    #[error("I/O error during restore: {0}")]
    Io(#[from] std::io::Error),
    #[error("Metadata update error: {0}")]
    Metadata(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RestoreMode {
    Overwrite,
    Copy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreResult {
    pub restored_path: String,
    pub mode: RestoreMode,
    pub safety_snapshot_id: Option<String>,
}

/// Finds the world root directory containing `level.dat` inside a Restic restore staging tree.
pub fn locate_restored_world_root(staging_dir: &Path) -> Option<PathBuf> {
    if staging_dir.join("level.dat").is_file() {
        return Some(staging_dir.to_path_buf());
    }
    find_level_dat_dir(staging_dir, 0, 12)
}

fn find_level_dat_dir(dir: &Path, depth: usize, max_depth: usize) -> Option<PathBuf> {
    if depth > max_depth {
        return None;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return None;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            if p.join("level.dat").is_file() {
                return Some(p);
            }
            if let Some(found) = find_level_dat_dir(&p, depth + 1, max_depth) {
                return Some(found);
            }
        }
    }
    None
}

fn generate_unique_copy_dir(parent: &Path, base_folder_name: &str) -> PathBuf {
    let stamp = Local::now().format("%Y-%m-%d %H-%M");
    let candidate_base = format!("{} (Restored {})", base_folder_name, stamp);
    let mut candidate = parent.join(&candidate_base);
    let mut idx = 2;
    while candidate.exists() {
        candidate = parent.join(format!("{} ({})", candidate_base, idx));
        idx += 1;
    }
    candidate
}

pub async fn execute_restore(
    restic_bin: &Path,
    repo_path: &str,
    repo_password: &str,
    snapshot_id: &str,
    snapshot_subpath: Option<&str>,
    target_world_dir: &Path,
    world_display_name: &str,
    mode: RestoreMode,
) -> Result<RestoreResult, RestoreError> {
    if mode == RestoreMode::Overwrite && is_world_locked(target_world_dir) {
        return Err(RestoreError::WorldLocked);
    }

    let saves_parent = target_world_dir
        .parent()
        .unwrap_or_else(|| Path::new("."));
    let staging_dir = saves_parent.join(format!(".backmine-staging-{}", Uuid::new_v4()));
    fs::create_dir_all(&staging_dir)?;

    let restore_res = restore_snapshot(
        restic_bin,
        repo_path,
        repo_password,
        snapshot_id,
        snapshot_subpath,
        &staging_dir,
    )
    .await;

    if let Err(e) = restore_res {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(e.into());
    }

    let Some(restored_root) = locate_restored_world_root(&staging_dir) else {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(RestoreError::MissingLevelDat);
    };

    let result_path = match mode {
        RestoreMode::Overwrite => {
            let backup_old = saves_parent.join(format!(
                ".backmine-old-{}",
                Uuid::new_v4()
            ));

            if target_world_dir.exists() {
                fs::rename(target_world_dir, &backup_old)?;
            }

            if let Err(e) = move_dir_contents_or_rename(&restored_root, target_world_dir) {
                // Rollback if moving new world into place failed
                if backup_old.exists() && !target_world_dir.exists() {
                    let _ = fs::rename(&backup_old, target_world_dir);
                }
                let _ = fs::remove_dir_all(&staging_dir);
                return Err(e.into());
            }

            if backup_old.exists() {
                let _ = fs::remove_dir_all(&backup_old);
            }
            let _ = fs::remove_dir_all(&staging_dir);
            target_world_dir.to_path_buf()
        }
        RestoreMode::Copy => {
            let orig_folder_name = target_world_dir
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "World".to_string());
            let copy_dir = generate_unique_copy_dir(saves_parent, &orig_folder_name);

            if let Err(e) = move_dir_contents_or_rename(&restored_root, &copy_dir) {
                let _ = fs::remove_dir_all(&staging_dir);
                return Err(e.into());
            }
            let _ = fs::remove_dir_all(&staging_dir);

            let stamp = Local::now().format("%b %d %H:%M");
            let new_level_name = format!("{} (Restored {})", world_display_name, stamp);
            let _ = update_level_name(&copy_dir, &new_level_name);
            copy_dir
        }
    };

    Ok(RestoreResult {
        restored_path: result_path.to_string_lossy().to_string(),
        mode,
        safety_snapshot_id: None,
    })
}

fn move_dir_contents_or_rename(src: &Path, dst: &Path) -> std::io::Result<()> {
    // If src is a subdir inside staging, rename directly; if src == staging, rename works too
    fs::rename(src, dst)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn locates_nested_level_dat_in_staging() {
        let dir = TempDir::new().unwrap();
        let nested = dir.path().join("C").join("Users").join("Romy").join("saves").join("Survival");
        fs::create_dir_all(&nested).unwrap();
        fs::write(nested.join("level.dat"), b"dummy").unwrap();

        let found = locate_restored_world_root(dir.path()).unwrap();
        assert_eq!(found, nested);
    }
}
