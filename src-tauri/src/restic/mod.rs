pub mod client;
pub mod models;
pub mod queue;

use crate::config::AppConfig;
use models::ResticStatus;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ResticError {
    #[error("Restic binary not found. Please install or download Restic in Settings.")]
    BinaryNotFound,
    #[error("Repository not initialized")]
    RepoNotInitialized,
    #[error("Incorrect repository password")]
    WrongPassword,
    #[error("Repository is locked by another process")]
    RepoLocked(String),
    #[error("Restic command failed ({code}): {stderr}")]
    CommandFailed { code: i32, stderr: String },
    #[error("Failed to parse Restic output: {0}")]
    ParseError(String),
    #[error("Network/download error: {0}")]
    DownloadError(String),
    #[error("Checksum mismatch during Restic download")]
    ChecksumMismatch,
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

pub fn managed_restic_path() -> Option<PathBuf> {
    AppConfig::data_dir()
        .ok()
        .map(|d| d.join("bin").join("restic.exe"))
}

pub fn find_restic_binary(custom_path: Option<&str>) -> Option<PathBuf> {
    if let Some(custom) = custom_path {
        let p = PathBuf::from(custom);
        if p.is_file() {
            return Some(p);
        }
    }

    if let Some(managed) = managed_restic_path() {
        if managed.is_file() {
            return Some(managed);
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join("restic.exe");
            if sibling.is_file() {
                return Some(sibling);
            }
        }
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join("restic.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
            let candidate_no_ext = dir.join("restic");
            if candidate_no_ext.is_file() {
                return Some(candidate_no_ext);
            }
        }
    }

    None
}

pub async fn get_restic_status(custom_path: Option<&str>) -> ResticStatus {
    let Some(bin) = find_restic_binary(custom_path) else {
        return ResticStatus {
            installed: false,
            path: None,
            version: None,
        };
    };

    let version = client::read_version(&bin).await.ok();
    ResticStatus {
        installed: version.is_some(),
        path: Some(bin.to_string_lossy().to_string()),
        version,
    }
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    assets: Vec<GitHubAsset>,
}

#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

/// Downloads the latest official Windows amd64 Restic release from GitHub,
/// verifies its SHA-256 digest against the release's `SHA256SUMS`, and extracts `restic.exe`.
pub async fn download_official_restic() -> Result<PathBuf, ResticError> {
    let dest_exe = managed_restic_path().ok_or_else(|| {
        ResticError::DownloadError("Could not resolve local app data directory".into())
    })?;
    let bin_dir = dest_exe.parent().unwrap();
    fs::create_dir_all(bin_dir)?;

    let http = reqwest::Client::builder()
        .user_agent("BackMine/0.1")
        .build()
        .map_err(|e| ResticError::DownloadError(e.to_string()))?;

    let release: GitHubRelease = http
        .get("https://api.github.com/repos/restic/restic/releases/latest")
        .send()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .error_for_status()
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .json()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?;

    let zip_asset = release
        .assets
        .iter()
        .find(|a| a.name.ends_with("_windows_amd64.zip"))
        .ok_or_else(|| {
            ResticError::DownloadError(format!(
                "No windows_amd64 zip asset found in release {}",
                release.tag_name
            ))
        })?;

    let sums_asset = release
        .assets
        .iter()
        .find(|a| a.name == "SHA256SUMS")
        .ok_or_else(|| ResticError::DownloadError("SHA256SUMS asset missing".into()))?;

    let sums_text = http
        .get(&sums_asset.browser_download_url)
        .send()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .error_for_status()
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .text()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?;

    let expected_sha = parse_sha256_for_file(&sums_text, &zip_asset.name).ok_or_else(|| {
        ResticError::DownloadError(format!(
            "SHA-256 entry for {} not found in SHA256SUMS",
            zip_asset.name
        ))
    })?;

    let zip_bytes = http
        .get(&zip_asset.browser_download_url)
        .send()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .error_for_status()
        .map_err(|e| ResticError::DownloadError(e.to_string()))?
        .bytes()
        .await
        .map_err(|e| ResticError::DownloadError(e.to_string()))?;

    let mut hasher = Sha256::new();
    hasher.update(&zip_bytes);
    let actual_sha = format!("{:x}", hasher.finalize());

    if !actual_sha.eq_ignore_ascii_case(&expected_sha) {
        return Err(ResticError::ChecksumMismatch);
    }

    let tmp_zip = bin_dir.join("restic_download.zip");
    fs::write(&tmp_zip, &zip_bytes)?;

    let extract_res = extract_restic_from_zip(&tmp_zip, &dest_exe);
    let _ = fs::remove_file(&tmp_zip);
    extract_res?;

    Ok(dest_exe)
}

fn parse_sha256_for_file(sums_text: &str, filename: &str) -> Option<String> {
    for line in sums_text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 2 && parts[1].trim_start_matches('*') == filename {
            return Some(parts[0].to_string());
        }
    }
    None
}

fn extract_restic_from_zip(zip_path: &Path, dest_exe: &Path) -> Result<(), ResticError> {
    let file = fs::File::open(zip_path)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| ResticError::DownloadError(format!("Invalid zip archive: {}", e)))?;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| ResticError::DownloadError(e.to_string()))?;
        if entry.name().ends_with(".exe") {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            let tmp_exe = dest_exe.with_extension("exe.tmp");
            fs::write(&tmp_exe, &buf)?;
            fs::rename(&tmp_exe, dest_exe)?;
            return Ok(());
        }
    }

    Err(ResticError::DownloadError(
        "No .exe found inside downloaded Restic archive".into(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_sha256sums_line() {
        let sample = "\
aaaa1111  restic_0.17.3_linux_amd64.bz2
bbbb2222 *restic_0.17.3_windows_amd64.zip
";
        assert_eq!(
            parse_sha256_for_file(sample, "restic_0.17.3_windows_amd64.zip"),
            Some("bbbb2222".to_string())
        );
    }
}
