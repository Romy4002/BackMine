use crate::config::{AppConfig, WorldConfig};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use quartz_nbt::io::{read_nbt, write_nbt, Flavor};
use quartz_nbt::NbtCompound;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedWorld {
    pub world_id: String,
    pub folder_name: String,
    pub folder_path: String,
    pub level_name: String,
    pub version: String,
    pub game_mode: String,
    pub hardcore: bool,
    pub last_played_ms: Option<i64>,
    pub size_bytes: u64,
    pub icon_data_uri: Option<String>,
    pub launcher: String,
    pub is_custom: bool,
    pub is_locked: bool,
    pub config: WorldConfig,
}

#[derive(Debug, Clone)]
pub struct LevelDatMeta {
    pub level_name: String,
    pub version: String,
    pub game_mode: String,
    pub hardcore: bool,
    pub last_played_ms: Option<i64>,
}

fn game_type_label(code: i32, hardcore: bool) -> String {
    if hardcore {
        return "Hardcore".to_string();
    }
    match code {
        0 => "Survival".to_string(),
        1 => "Creative".to_string(),
        2 => "Adventure".to_string(),
        3 => "Spectator".to_string(),
        _ => "Unknown".to_string(),
    }
}

pub fn parse_level_dat(level_dat_path: &Path) -> Result<LevelDatMeta, String> {
    let raw = fs::read(level_dat_path).map_err(|e| format!("read level.dat: {}", e))?;
    parse_level_dat_bytes(&raw)
}

pub fn parse_level_dat_bytes(gz_bytes: &[u8]) -> Result<LevelDatMeta, String> {
    let mut decoder = GzDecoder::new(gz_bytes);
    let (root, _name) = read_nbt(&mut decoder, Flavor::Uncompressed)
        .or_else(|_| {
            // Some custom/old tools write uncompressed NBT
            let mut cursor = Cursor::new(gz_bytes);
            read_nbt(&mut cursor, Flavor::Uncompressed)
        })
        .map_err(|e| format!("parse NBT: {}", e))?;

    let data = root
        .get::<_, &NbtCompound>("Data")
        .map_err(|_| "Missing Data compound in level.dat".to_string())?;

    let level_name = data
        .get::<_, &str>("LevelName")
        .unwrap_or("Unnamed World")
        .to_string();
    let hardcore = data.get::<_, i8>("hardcore").unwrap_or(0) != 0;
    let game_type = data.get::<_, i32>("GameType").unwrap_or(0);
    let last_played_ms = data.get::<_, i64>("LastPlayed").ok();

    let version = data
        .get::<_, &NbtCompound>("Version")
        .ok()
        .and_then(|v| v.get::<_, &str>("Name").ok())
        .unwrap_or("Unknown")
        .to_string();

    Ok(LevelDatMeta {
        level_name,
        version,
        game_mode: game_type_label(game_type, hardcore),
        hardcore,
        last_played_ms,
    })
}

pub fn update_level_name(world_dir: &Path, new_level_name: &str) -> Result<(), String> {
    let level_dat_path = world_dir.join("level.dat");
    if !level_dat_path.is_file() {
        return Ok(());
    }
    let raw = fs::read(&level_dat_path).map_err(|e| format!("read level.dat: {}", e))?;
    let mut decoder = GzDecoder::new(&raw[..]);
    let (mut root, root_name) = read_nbt(&mut decoder, Flavor::Uncompressed)
        .map_err(|e| format!("decode level.dat NBT: {}", e))?;

    let data = root
        .get_mut::<_, &mut NbtCompound>("Data")
        .map_err(|_| "Missing Data compound in level.dat".to_string())?;
    data.insert("LevelName", new_level_name.to_string());

    let mut out_buf = Vec::new();
    {
        let mut encoder = GzEncoder::new(&mut out_buf, Compression::default());
        write_nbt(&mut encoder, Some(&root_name), &root, Flavor::Uncompressed)
            .map_err(|e| format!("encode level.dat NBT: {}", e))?;
        encoder
            .finish()
            .map_err(|e| format!("finish gzip level.dat: {}", e))?;
    }

    let tmp = level_dat_path.with_extension("dat.tmp");
    fs::write(&tmp, out_buf).map_err(|e| format!("write temp level.dat: {}", e))?;
    fs::rename(&tmp, &level_dat_path).map_err(|e| format!("replace level.dat: {}", e))?;
    Ok(())
}

pub fn read_icon_data_uri(world_dir: &Path) -> Option<String> {
    let icon_path = world_dir.join("icon.png");
    let bytes = fs::read(icon_path).ok()?;
    Some(format!("data:image/png;base64,{}", BASE64.encode(bytes)))
}

pub fn compute_dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            total += meta.len();
        } else if meta.is_dir() {
            total += compute_dir_size(&entry.path());
        }
    }
    total
}

/// Discovers save root directories across Official, Prism, Modrinth, CurseForge, and user custom roots.
pub fn discover_save_roots(custom_roots: &[String]) -> Vec<(String, PathBuf, bool)> {
    let mut roots: Vec<(String, PathBuf, bool)> = Vec::new();

    if let Some(roaming) = dirs::config_dir() {
        // Official Launcher: %APPDATA%\.minecraft\saves
        let official = roaming.join(".minecraft").join("saves");
        if official.is_dir() {
            roots.push(("Official Launcher".to_string(), official, false));
        }

        // Prism Launcher: %APPDATA%\PrismLauncher\instances\*\(minecraft|.minecraft)\saves
        let prism_instances = roaming.join("PrismLauncher").join("instances");
        if prism_instances.is_dir() {
            if let Ok(entries) = fs::read_dir(&prism_instances) {
                for entry in entries.flatten() {
                    let inst_path = entry.path();
                    if !inst_path.is_dir() {
                        continue;
                    }
                    let inst_name = entry.file_name().to_string_lossy().to_string();
                    for sub in ["minecraft", ".minecraft"] {
                        let saves = inst_path.join(sub).join("saves");
                        if saves.is_dir() {
                            roots.push((format!("Prism ({})", inst_name), saves, false));
                        }
                    }
                }
            }
        }

        // Modrinth App: %APPDATA%\ModrinthApp\profiles\*\saves
        let modrinth_profiles = roaming.join("ModrinthApp").join("profiles");
        if modrinth_profiles.is_dir() {
            if let Ok(entries) = fs::read_dir(&modrinth_profiles) {
                for entry in entries.flatten() {
                    let saves = entry.path().join("saves");
                    if saves.is_dir() {
                        let prof_name = entry.file_name().to_string_lossy().to_string();
                        roots.push((format!("Modrinth ({})", prof_name), saves, false));
                    }
                }
            }
        }
    }

    if let Some(home) = dirs::home_dir() {
        // CurseForge: %USERPROFILE%\curseforge\minecraft\Instances\*\saves
        let cf_instances = home
            .join("curseforge")
            .join("minecraft")
            .join("Instances");
        if cf_instances.is_dir() {
            if let Ok(entries) = fs::read_dir(&cf_instances) {
                for entry in entries.flatten() {
                    let saves = entry.path().join("saves");
                    if saves.is_dir() {
                        let inst_name = entry.file_name().to_string_lossy().to_string();
                        roots.push((format!("CurseForge ({})", inst_name), saves, false));
                    }
                }
            }
        }
    }

    for custom in custom_roots {
        let p = PathBuf::from(custom);
        if p.is_dir() {
            roots.push(("Custom Folder".to_string(), p, true));
        }
    }

    roots
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredWorld {
    pub folder_name: String,
    pub folder_path: String,
    pub level_name: String,
    pub version: String,
    pub game_mode: String,
    pub hardcore: bool,
    pub last_played_ms: Option<i64>,
    pub size_bytes: u64,
    pub icon_data_uri: Option<String>,
    pub launcher: String,
    pub is_custom: bool,
    pub already_added: bool,
}

/// Scans launcher directories and returns available worlds WITHOUT adding them to `config.worlds`.
pub fn discover_available_worlds(config: &AppConfig) -> Vec<DiscoveredWorld> {
    let mut seen_keys = HashSet::new();
    let mut candidates: Vec<(String, PathBuf, bool)> = Vec::new();

    for (launcher, saves_dir, is_custom) in discover_save_roots(&config.settings.custom_save_roots) {
        if let Ok(entries) = fs::read_dir(&saves_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join("level.dat").is_file() {
                    let key = AppConfig::normalize_path_key(&path.to_string_lossy());
                    if seen_keys.insert(key) {
                        candidates.push((launcher.clone(), path, is_custom));
                    }
                }
            }
        }
    }

    let mut worlds = Vec::new();
    for (launcher, path, is_custom) in candidates {
        let path_str = path.to_string_lossy().to_string();
        let folder_name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "World".to_string());

        let meta = parse_level_dat(&path.join("level.dat")).unwrap_or_else(|_| LevelDatMeta {
            level_name: folder_name.clone(),
            version: "Unknown".to_string(),
            game_mode: "Unknown".to_string(),
            hardcore: false,
            last_played_ms: None,
        });

        let already_added = config.find_world_by_path(&path_str).is_some();

        worlds.push(DiscoveredWorld {
            folder_name,
            folder_path: path_str,
            level_name: meta.level_name,
            version: meta.version,
            game_mode: meta.game_mode,
            hardcore: meta.hardcore,
            last_played_ms: meta.last_played_ms,
            size_bytes: compute_dir_size(&path),
            icon_data_uri: read_icon_data_uri(&path),
            launcher,
            is_custom,
            already_added,
        });
    }

    worlds.sort_by(|a, b| {
        a.already_added
            .cmp(&b.already_added)
            .then_with(|| b.last_played_ms.cmp(&a.last_played_ms))
            .then_with(|| a.level_name.to_lowercase().cmp(&b.level_name.to_lowercase()))
    });

    worlds
}

/// Loads metadata ONLY for worlds explicitly added/tracked in `config.worlds`.
pub fn load_tracked_worlds(config: &AppConfig) -> Vec<DetectedWorld> {
    let mut worlds = Vec::new();

    for world_cfg in config.worlds.values() {
        let path = PathBuf::from(&world_cfg.folder_path);
        let folder_name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "World".to_string());

        let meta = parse_level_dat(&path.join("level.dat")).unwrap_or_else(|_| LevelDatMeta {
            level_name: folder_name.clone(),
            version: "Unknown".to_string(),
            game_mode: "Unknown".to_string(),
            hardcore: false,
            last_played_ms: None,
        });

        let exists = path.is_dir();
        let is_locked = if exists {
            crate::minecraft::watcher::is_world_locked(&path)
        } else {
            false
        };

        worlds.push(DetectedWorld {
            world_id: world_cfg.world_id.clone(),
            folder_name,
            folder_path: world_cfg.folder_path.clone(),
            level_name: meta.level_name,
            version: meta.version,
            game_mode: meta.game_mode,
            hardcore: meta.hardcore,
            last_played_ms: meta.last_played_ms,
            size_bytes: if exists { compute_dir_size(&path) } else { 0 },
            icon_data_uri: if exists {
                read_icon_data_uri(&path)
            } else {
                None
            },
            launcher: world_cfg.launcher.clone(),
            is_custom: world_cfg.is_custom,
            is_locked,
            config: world_cfg.clone(),
        });
    }

    worlds.sort_by(|a, b| {
        b.is_locked
            .cmp(&a.is_locked)
            .then_with(|| b.last_played_ms.cmp(&a.last_played_ms))
            .then_with(|| a.level_name.to_lowercase().cmp(&b.level_name.to_lowercase()))
    });

    worlds
}

#[cfg(test)]
mod tests {
    use super::*;
    use quartz_nbt::compound;
    use tempfile::TempDir;

    fn make_test_level_dat(level_name: &str, game_type: i32, version: &str) -> Vec<u8> {
        let nbt = compound! {
            "Data": {
                "LevelName": level_name,
                "GameType": game_type,
                "hardcore": 0i8,
                "LastPlayed": 1735550000000i64,
                "Version": {
                    "Name": version
                }
            }
        };
        let mut gz = Vec::new();
        let mut encoder = GzEncoder::new(&mut gz, Compression::default());
        write_nbt(&mut encoder, Some(""), &nbt, Flavor::Uncompressed).unwrap();
        encoder.finish().unwrap();
        gz
    }

    #[test]
    fn parses_and_updates_level_dat() {
        let dir = TempDir::new().unwrap();
        let gz = make_test_level_dat("My Survival", 0, "1.21.4");
        fs::write(dir.path().join("level.dat"), &gz).unwrap();

        let meta = parse_level_dat(&dir.path().join("level.dat")).unwrap();
        assert_eq!(meta.level_name, "My Survival");
        assert_eq!(meta.game_mode, "Survival");
        assert_eq!(meta.version, "1.21.4");
        assert!(!meta.hardcore);

        update_level_name(dir.path(), "My Survival (Restored)").unwrap();
        let updated = parse_level_dat(&dir.path().join("level.dat")).unwrap();
        assert_eq!(updated.level_name, "My Survival (Restored)");
    }

    #[test]
    fn load_tracked_worlds_does_not_auto_add_untracked() {
        let dir = TempDir::new().unwrap();
        let world_dir = dir.path().join("MyWorld");
        fs::create_dir_all(&world_dir).unwrap();
        let gz = make_test_level_dat("Tracked World", 0, "1.21.4");
        fs::write(world_dir.join("level.dat"), &gz).unwrap();

        let empty_cfg = AppConfig::default();
        assert!(load_tracked_worlds(&empty_cfg).is_empty());

        let mut cfg_with_world = AppConfig::default();
        cfg_with_world.ensure_world(&world_dir.to_string_lossy(), "Official Launcher", false);
        let loaded = load_tracked_worlds(&cfg_with_world);
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].level_name, "Tracked World");
    }
}
