use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("Failed to determine config directory")]
    NoConfigDir,
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RepoLocationType {
    Local,
    Smb,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RepoHealth {
    Online,
    Offline,
    NotFound,
    NotInitialized,
}

impl RepoHealth {
    pub fn is_online(self) -> bool {
        self == Self::Online
    }

    pub fn activity_title(self) -> &'static str {
        match self {
            Self::Online => "Repository Online",
            Self::Offline => "Backup Destination Offline",
            Self::NotFound => "Repository Not Found",
            Self::NotInitialized => "Repository Not Initialized",
        }
    }

    pub fn error_message(self, path: &str) -> Option<String> {
        match self {
            Self::Online => None,
            Self::Offline => Some(format!(
                "Repository destination '{}' is offline or unreachable",
                path
            )),
            Self::NotFound => Some(format!(
                "Repository folder '{}' was not found. It may have been moved or deleted.",
                path
            )),
            Self::NotInitialized => Some(format!(
                "Repository at '{}' is not initialized (missing Restic config or keys directory).",
                path
            )),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoConfig {
    pub id: String,
    pub name: String,
    pub location_type: RepoLocationType,
    pub path: String,
    pub resolved_unc_path: Option<String>,
    pub smb_username: Option<String>,
    pub initialized: bool,
}

impl RepoConfig {
    /// Returns the configured path for Restic operations.
    pub fn effective_path(&self) -> &str {
        &self.path
    }
}

fn default_true() -> bool {
    true
}

fn default_safety_keep_last() -> Option<u32> {
    Some(5)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldConfig {
    pub world_id: String,
    pub folder_path: String,
    pub launcher: String,
    pub is_custom: bool,
    pub auto_on_close: bool,
    pub keep_last: Option<u32>,
    pub keep_daily: Option<u32>,
    pub keep_weekly: Option<u32>,
    pub auto_prune: bool,
    pub safety_snapshot_before_restore: bool,
    #[serde(default = "default_safety_keep_last")]
    pub keep_safety_last: Option<u32>,
    #[serde(default = "default_true")]
    pub auto_prune_safety: bool,
}

/// Sanitizes a repository label into a safe Windows folder name.
pub fn sanitize_folder_name(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim_end_matches(|c: char| c == ' ' || c == '.');
    if trimmed.is_empty() {
        "BackMine Repository".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Returns true if `dir` looks like an initialized Restic repository (`config` file + `keys/` dir).
pub fn is_restic_repo_dir(dir: &Path) -> bool {
    dir.join("config").is_file() && dir.join("keys").is_dir()
}

/// Resolves the actual Restic repository directory from the user-selected base path and label.
/// - If `base_path` already holds a Restic repo (`config` + `keys/`), uses it directly.
/// - If `base_path` already ends with the sanitized `repo_name`, avoids double-nesting.
/// - Otherwise appends the sanitized `repo_name` so Restic files live inside their own folder.
pub fn resolve_repo_folder_path(base_path: &str, repo_name: &str) -> String {
    let trimmed = base_path.trim().replace('/', "\\");
    let clean_base = trimmed.trim_end_matches('\\');
    let base = Path::new(clean_base);
    let folder = sanitize_folder_name(repo_name);

    // Existing Restic repository directly inside selected path -> keep as-is
    if is_restic_repo_dir(base) {
        return clean_base.to_string();
    }

    // Avoid double-nesting if the user already selected <parent>\<repo_name>
    if let Some(last) = base.file_name().and_then(|n| n.to_str()) {
        if last.eq_ignore_ascii_case(&folder) {
            return clean_base.to_string();
        }
    }

    format!(r"{}\{}", clean_base, folder)
}

/// Derives a deterministic UUID-shaped world ID from a normalized folder path
/// so removing and re-adding a world keeps the same ID even while offline.
pub fn stable_world_id_for_path(folder_path: &str) -> String {
    let key = AppConfig::normalize_path_key(folder_path);
    let digest = Sha256::digest(key.as_bytes());
    let hex: String = digest.iter().take(16).map(|b| format!("{:02x}", b)).collect();
    format!(
        "{}-{}-{}-{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..32]
    )
}

impl WorldConfig {
    pub fn new_default(folder_path: String, launcher: String, is_custom: bool) -> Self {
        let world_id = stable_world_id_for_path(&folder_path);
        Self::new_with_id(world_id, folder_path, launcher, is_custom)
    }

    pub fn new_with_id(
        world_id: String,
        folder_path: String,
        launcher: String,
        is_custom: bool,
    ) -> Self {
        Self {
            world_id,
            folder_path,
            launcher,
            is_custom,
            auto_on_close: true,
            keep_last: Some(25),
            keep_daily: None,
            keep_weekly: None,
            auto_prune: true,
            safety_snapshot_before_restore: true,
            keep_safety_last: Some(5),
            auto_prune_safety: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub restic_path: Option<String>,
    pub minimize_to_tray: bool,
    pub auto_backups_paused: bool,
    pub close_debounce_seconds: u64,
    pub custom_save_roots: Vec<String>,
    pub custom_world_paths: Vec<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            restic_path: None,
            minimize_to_tray: true,
            auto_backups_paused: false,
            close_debounce_seconds: 3,
            custom_save_roots: Vec::new(),
            custom_world_paths: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub active_repo: Option<RepoConfig>,
    pub worlds: HashMap<String, WorldConfig>,
    pub settings: AppSettings,
}

impl AppConfig {
    pub fn config_dir() -> Result<PathBuf, ConfigError> {
        let base = dirs::config_dir().ok_or(ConfigError::NoConfigDir)?;
        Ok(base.join("BackMine"))
    }

    pub fn data_dir() -> Result<PathBuf, ConfigError> {
        let base = dirs::data_local_dir().ok_or(ConfigError::NoConfigDir)?;
        Ok(base.join("BackMine"))
    }

    pub fn config_file_path() -> Result<PathBuf, ConfigError> {
        Ok(Self::config_dir()?.join("config.json"))
    }

    pub fn load() -> Result<Self, ConfigError> {
        let path = Self::config_file_path()?;
        Self::load_from_path(&path)
    }

    pub fn load_from_path(path: &Path) -> Result<Self, ConfigError> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = fs::read_to_string(path)?;
        let cfg: AppConfig = serde_json::from_str(&raw)?;
        Ok(cfg)
    }

    pub fn save(&self) -> Result<(), ConfigError> {
        let path = Self::config_file_path()?;
        self.save_to_path(&path)
    }

    pub fn save_to_path(&self, path: &Path) -> Result<(), ConfigError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self)?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, json)?;
        fs::rename(&tmp, path)?;
        Ok(())
    }

    pub fn normalize_path_key(path: &str) -> String {
        path.trim()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase()
    }

    pub fn find_world_by_path(&self, folder_path: &str) -> Option<&WorldConfig> {
        let key = Self::normalize_path_key(folder_path);
        self.worlds
            .values()
            .find(|w| Self::normalize_path_key(&w.folder_path) == key)
    }

    pub fn find_world_by_path_mut(&mut self, folder_path: &str) -> Option<&mut WorldConfig> {
        let key = Self::normalize_path_key(folder_path);
        self.worlds
            .values_mut()
            .find(|w| Self::normalize_path_key(&w.folder_path) == key)
    }

    pub fn ensure_world(&mut self, folder_path: &str, launcher: &str, is_custom: bool) -> WorldConfig {
        self.ensure_world_with_id(folder_path, launcher, is_custom, None)
    }

    pub fn ensure_world_with_id(
        &mut self,
        folder_path: &str,
        launcher: &str,
        is_custom: bool,
        preferred_world_id: Option<String>,
    ) -> WorldConfig {
        if let Some(existing) = self.find_world_by_path(folder_path) {
            return existing.clone();
        }
        let world_id = preferred_world_id
            .filter(|id| !id.trim().is_empty())
            .unwrap_or_else(|| stable_world_id_for_path(folder_path));
        let created = WorldConfig::new_with_id(
            world_id,
            folder_path.to_string(),
            launcher.to_string(),
            is_custom,
        );
        self.worlds.insert(created.world_id.clone(), created.clone());
        created
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn round_trip_config_save_and_load() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("config.json");

        let mut cfg = AppConfig::default();
        cfg.active_repo = Some(RepoConfig {
            id: "default".into(),
            name: "Home NAS".into(),
            location_type: RepoLocationType::Smb,
            path: r"Z:\BackMine".into(),
            resolved_unc_path: Some(r"\\NAS\Backups\BackMine".into()),
            smb_username: Some("romy".into()),
            initialized: true,
        });
        let w = cfg.ensure_world(r"C:\Users\Test\.minecraft\saves\Survival", "Official", false);

        cfg.save_to_path(&path).unwrap();
        let loaded = AppConfig::load_from_path(&path).unwrap();

        assert_eq!(loaded.active_repo.as_ref().unwrap().effective_path(), r"Z:\BackMine");
        assert!(loaded.worlds.contains_key(&w.world_id));
        assert!(loaded.find_world_by_path(r"c:/Users/Test/.minecraft/saves/survival/").is_some());
    }

    #[test]
    fn stable_world_id_survives_remove_and_readd() {
        let mut cfg = AppConfig::default();
        let w1 = cfg.ensure_world(r"C:\Users\Test\.minecraft\saves\Survival", "Official", false);
        cfg.worlds.remove(&w1.world_id);
        let w2 = cfg.ensure_world(r"c:/Users/Test/.minecraft/saves/survival/", "Official", false);
        assert_eq!(w1.world_id, w2.world_id);
    }

    #[test]
    fn resolves_repo_folder_path_without_double_nesting() {
        assert_eq!(
            resolve_repo_folder_path(r"D:\Backups", "My Worlds"),
            r"D:\Backups\My Worlds"
        );
        assert_eq!(
            resolve_repo_folder_path(r"D:\Backups\", "My Worlds"),
            r"D:\Backups\My Worlds"
        );
        assert_eq!(
            resolve_repo_folder_path(r"D:\Backups\My Worlds", "My Worlds"),
            r"D:\Backups\My Worlds"
        );
        assert_eq!(
            resolve_repo_folder_path(r"\\NAS\Share", "MC: Survival/1?"),
            r"\\NAS\Share\MC_ Survival_1_"
        );

        let existing = TempDir::new().unwrap();
        fs::write(existing.path().join("config"), b"restic-config").unwrap();
        fs::create_dir_all(existing.path().join("keys")).unwrap();
        let existing_str = existing.path().to_string_lossy().to_string();
        assert!(is_restic_repo_dir(existing.path()));
        assert_eq!(
            resolve_repo_folder_path(&existing_str, "Different Name"),
            existing_str.trim_end_matches('\\')
        );
    }
}
