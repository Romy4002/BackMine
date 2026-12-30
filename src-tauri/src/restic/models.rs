use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResticStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SnapshotTrigger {
    Manual,
    GameClose,
    Periodic,
    PreRestore,
}

impl SnapshotTrigger {
    pub fn as_tag_value(&self) -> &'static str {
        match self {
            SnapshotTrigger::Manual => "manual",
            SnapshotTrigger::GameClose => "close",
            SnapshotTrigger::Periodic => "periodic",
            SnapshotTrigger::PreRestore => "pre-restore",
        }
    }

    pub fn from_tag_value(v: &str) -> Self {
        match v {
            "close" => SnapshotTrigger::GameClose,
            "periodic" => SnapshotTrigger::Periodic,
            "pre-restore" => SnapshotTrigger::PreRestore,
            _ => SnapshotTrigger::Manual,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotSummary {
    pub id: String,
    pub short_id: String,
    pub time: String,
    pub hostname: String,
    pub paths: Vec<String>,
    pub tags: Vec<String>,
    pub world_id: Option<String>,
    pub world_name: Option<String>,
    pub trigger: SnapshotTrigger,
    pub message: Option<String>,
    pub vss_used: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupOutcome {
    pub snapshot_id: String,
    pub skipped: bool,
    pub files_new: u64,
    pub files_changed: u64,
    pub files_unmodified: u64,
    pub data_added: u64,
    pub total_files_processed: u64,
    pub total_bytes_processed: u64,
    pub total_duration: f64,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupProgress {
    pub world_id: String,
    pub percent_done: f64,
    pub files_done: u64,
    pub total_files: u64,
    pub bytes_done: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffFileEntry {
    pub action: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub snapshot_a: String,
    pub snapshot_b: String,
    pub changes: Vec<DiffFileEntry>,
    pub changed_files: u64,
    pub added_bytes: u64,
    pub removed_bytes: u64,
    pub added_files: u64,
    pub removed_files: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoStats {
    pub total_size: u64,
    pub total_file_count: u64,
    pub snapshots_count: usize,
}

pub fn encode_snapshot_tags(
    world_id: &str,
    world_name: &str,
    trigger: &SnapshotTrigger,
    message: Option<&str>,
    vss_used: bool,
) -> Vec<String> {
    let mut tags = vec![
        "backmine".to_string(),
        format!("world:{}", world_id),
        format!("name:{}", urlencoding::encode(world_name)),
        format!("trigger:{}", trigger.as_tag_value()),
    ];
    if vss_used {
        tags.push("vss:true".to_string());
    }
    if let Some(msg) = message {
        let trimmed = msg.trim();
        if !trimmed.is_empty() {
            tags.push(format!("msg:{}", urlencoding::encode(trimmed)));
        }
    }
    tags
}

pub struct DecodedSnapshotMeta {
    pub world_id: Option<String>,
    pub world_name: Option<String>,
    pub trigger: SnapshotTrigger,
    pub message: Option<String>,
    pub vss_used: bool,
}

pub fn decode_snapshot_tags(tags: &[String]) -> DecodedSnapshotMeta {
    let mut meta = DecodedSnapshotMeta {
        world_id: None,
        world_name: None,
        trigger: SnapshotTrigger::Manual,
        message: None,
        vss_used: false,
    };

    for tag in tags {
        if let Some(rest) = tag.strip_prefix("world:") {
            meta.world_id = Some(rest.to_string());
        } else if let Some(rest) = tag.strip_prefix("name:") {
            if let Ok(decoded) = urlencoding::decode(rest) {
                meta.world_name = Some(decoded.into_owned());
            }
        } else if let Some(rest) = tag.strip_prefix("trigger:") {
            meta.trigger = SnapshotTrigger::from_tag_value(rest);
        } else if let Some(rest) = tag.strip_prefix("msg:") {
            if let Ok(decoded) = urlencoding::decode(rest) {
                meta.message = Some(decoded.into_owned());
            }
        } else if tag == "vss:true" {
            meta.vss_used = true;
        }
    }

    meta
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_snapshot_tags_with_special_chars() {
        let tags = encode_snapshot_tags(
            "abc-123",
            "Romy's Survival 1.21!",
            &SnapshotTrigger::GameClose,
            Some("Before Ender Dragon: round #2 (100% ready)"),
            true,
        );
        let decoded = decode_snapshot_tags(&tags);
        assert_eq!(decoded.world_id.as_deref(), Some("abc-123"));
        assert_eq!(decoded.world_name.as_deref(), Some("Romy's Survival 1.21!"));
        assert_eq!(decoded.trigger, SnapshotTrigger::GameClose);
        assert_eq!(
            decoded.message.as_deref(),
            Some("Before Ender Dragon: round #2 (100% ready)")
        );
        assert!(decoded.vss_used);
    }
}
