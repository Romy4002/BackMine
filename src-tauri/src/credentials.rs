use crate::config::{is_restic_repo_dir, RepoHealth};
use keyring::Entry;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;
use thiserror::Error;

const KEYRING_SERVICE: &str = "BackMine";

#[derive(Debug, Error)]
pub enum CredentialError {
    #[error("Credential store error: {0}")]
    Keyring(#[from] keyring::Error),
    #[error("SMB connection error: {0}")]
    Smb(String),
}

fn repo_key(repo_id: &str) -> String {
    format!("repo-password:{}", repo_id)
}

fn smb_key(share_root: &str) -> String {
    format!("smb-password:{}", share_root.to_lowercase())
}

pub fn store_repo_password(repo_id: &str, password: &str) -> Result<(), CredentialError> {
    let entry = Entry::new(KEYRING_SERVICE, &repo_key(repo_id))?;
    entry.set_password(password)?;
    Ok(())
}

pub fn get_repo_password(repo_id: &str) -> Result<Option<String>, CredentialError> {
    let entry = Entry::new(KEYRING_SERVICE, &repo_key(repo_id))?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn delete_repo_password(repo_id: &str) -> Result<(), CredentialError> {
    let entry = Entry::new(KEYRING_SERVICE, &repo_key(repo_id))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}

pub fn store_smb_password(share_or_path: &str, password: &str) -> Result<(), CredentialError> {
    let root = extract_smb_share_root(share_or_path).unwrap_or_else(|| share_or_path.to_string());
    let entry = Entry::new(KEYRING_SERVICE, &smb_key(&root))?;
    entry.set_password(password)?;
    Ok(())
}

pub fn get_smb_password(share_or_path: &str) -> Result<Option<String>, CredentialError> {
    let root = extract_smb_share_root(share_or_path).unwrap_or_else(|| share_or_path.to_string());
    let entry = Entry::new(KEYRING_SERVICE, &smb_key(&root))?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Extracts `\\server\share` from a UNC path like `\\server\share\folder\sub`.
pub fn extract_smb_share_root(path: &str) -> Option<String> {
    let normalized = path.trim().replace('/', "\\");
    if !normalized.starts_with(r"\\") {
        return None;
    }
    let parts: Vec<&str> = normalized
        .trim_start_matches('\\')
        .split('\\')
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() >= 2 {
        Some(format!(r"\\{}\{}", parts[0], parts[1]))
    } else {
        None
    }
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

/// If `path` uses a mapped network drive (e.g. `Z:\BackMine`), resolves it via Win32
/// `WNetGetConnectionW` to its UNC path (e.g. `\\NAS\Share\BackMine`).
#[cfg(windows)]
pub fn resolve_mapped_drive_to_unc(path: &str) -> Option<String> {
    use windows_sys::Win32::Foundation::NO_ERROR;
    use windows_sys::Win32::NetworkManagement::WNet::WNetGetConnectionW;

    let trimmed = path.trim().replace('/', "\\");
    let bytes = trimmed.as_bytes();
    if bytes.len() < 2 || bytes[1] != b':' || !bytes[0].is_ascii_alphabetic() {
        return None;
    }

    let drive = format!("{}:", bytes[0] as char);
    let drive_w = to_wide_null(&drive);
    let mut buf = vec![0u16; 1024];
    let mut len = buf.len() as u32;

    let res = unsafe { WNetGetConnectionW(drive_w.as_ptr(), buf.as_mut_ptr(), &mut len) };
    if res != NO_ERROR {
        return None;
    }

    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let unc_root = String::from_utf16_lossy(&buf[..end]);
    let rest = trimmed[2..].trim_start_matches('\\');
    if rest.is_empty() {
        Some(unc_root)
    } else {
        Some(format!(r"{}\{}", unc_root.trim_end_matches('\\'), rest))
    }
}

#[cfg(not(windows))]
pub fn resolve_mapped_drive_to_unc(_path: &str) -> Option<String> {
    None
}

/// Connects to an SMB UNC share using optional stored credentials if not already accessible.
#[cfg(windows)]
pub fn ensure_smb_connection(
    target_path: &str,
    username: Option<&str>,
    password: Option<&str>,
) -> Result<(), CredentialError> {
    use windows_sys::Win32::Foundation::{
        ERROR_ALREADY_ASSIGNED, ERROR_SESSION_CREDENTIAL_CONFLICT, NO_ERROR,
    };
    use windows_sys::Win32::NetworkManagement::WNet::{
        WNetAddConnection2W, NETRESOURCEW, RESOURCETYPE_DISK,
    };

    let Some(share_root) = extract_smb_share_root(target_path) else {
        return Ok(());
    };

    // Fast path: already reachable in current logon session
    if Path::new(&share_root).exists() {
        return Ok(());
    }

    let (Some(user), Some(pass)) = (username, password) else {
        return Ok(());
    };

    let mut remote_w = to_wide_null(&share_root);
    let user_w = to_wide_null(user);
    let pass_w = to_wide_null(pass);

    let resource = NETRESOURCEW {
        dwScope: 0,
        dwType: RESOURCETYPE_DISK,
        dwDisplayType: 0,
        dwUsage: 0,
        lpLocalName: std::ptr::null_mut(),
        lpRemoteName: remote_w.as_mut_ptr(),
        lpComment: std::ptr::null_mut(),
        lpProvider: std::ptr::null_mut(),
    };

    let code = unsafe { WNetAddConnection2W(&resource, pass_w.as_ptr(), user_w.as_ptr(), 0) };
    if code == NO_ERROR
        || code == ERROR_ALREADY_ASSIGNED
        || code == ERROR_SESSION_CREDENTIAL_CONFLICT
    {
        Ok(())
    } else {
        Err(CredentialError::Smb(format!(
            "Failed to connect to SMB share {} (Win32 error {})",
            share_root, code
        )))
    }
}

#[cfg(not(windows))]
pub fn ensure_smb_connection(
    _target_path: &str,
    _username: Option<&str>,
    _password: Option<&str>,
) -> Result<(), CredentialError> {
    Ok(())
}

/// Extracts the root directory to check reachability for a path:
/// - SMB UNC path (`\\server\share\...`) -> `\\server\share`
/// - Local Windows path (`D:\folder\...`) -> `D:\`
fn extract_reachability_root(path: &str) -> Option<PathBuf> {
    if let Some(share) = extract_smb_share_root(path) {
        return Some(PathBuf::from(share));
    }
    let mut root = PathBuf::new();
    let mut has_root = false;
    for comp in Path::new(path).components() {
        match comp {
            Component::Prefix(_) | Component::RootDir => {
                root.push(comp.as_os_str());
                has_root = true;
            }
            _ => break,
        }
    }
    if has_root {
        Some(root)
    } else {
        None
    }
}

fn classify_repo_path(target: &Path, root_check: Option<&Path>) -> RepoHealth {
    if target.is_dir() {
        if is_restic_repo_dir(target) {
            RepoHealth::Online
        } else {
            RepoHealth::NotInitialized
        }
    } else if target.exists() {
        RepoHealth::NotInitialized
    } else if let Some(root) = root_check {
        if root.exists() {
            RepoHealth::NotFound
        } else {
            RepoHealth::Offline
        }
    } else {
        RepoHealth::Offline
    }
}

/// Checks whether a configured Restic repository exists and is initialized within `timeout_ms`.
/// Distinguishes between an unreachable drive/share (`Offline`), a deleted repo folder (`NotFound`),
/// and a folder missing Restic metadata (`NotInitialized`).
pub async fn check_repo_health(path: &str, timeout_ms: u64) -> RepoHealth {
    let target = path.to_string();
    let root = extract_reachability_root(&target);
    let fut = tokio::task::spawn_blocking(move || {
        classify_repo_path(Path::new(&target), root.as_deref())
    });
    match tokio::time::timeout(Duration::from_millis(timeout_ms), fut).await {
        Ok(Ok(health)) => health,
        _ => RepoHealth::Offline,
    }
}

/// Checks whether a local or SMB destination root/share is reachable within `timeout_ms`.
/// Used before creating or inspecting a new repository path where the repo folder may not exist yet.
/// Prevents offline NAS hosts from stalling the UI or background scheduler.
pub async fn check_destination_reachable(path: &str, timeout_ms: u64) -> bool {
    let target = path.to_string();
    let check_path = extract_reachability_root(&target).unwrap_or_else(|| PathBuf::from(&target));

    let fut = tokio::task::spawn_blocking(move || check_path.exists());
    match tokio::time::timeout(Duration::from_millis(timeout_ms), fut).await {
        Ok(Ok(exists)) => exists,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    #[test]
    fn extracts_smb_root() {
        assert_eq!(
            extract_smb_share_root(r"\\NAS\Backups\BackMine\repo"),
            Some(r"\\NAS\Backups".to_string())
        );
        assert_eq!(
            extract_smb_share_root("//192.168.1.10/mc-backups"),
            Some(r"\\192.168.1.10\mc-backups".to_string())
        );
        assert_eq!(extract_smb_share_root(r"D:\Backups\BackMine"), None);
    }

    #[test]
    fn classifies_repo_health_states() {
        let dir = TempDir::new().unwrap();
        let root = dir.path();

        // Missing folder inside an existing root -> NotFound
        let missing = root.join("DeletedRepo");
        assert_eq!(classify_repo_path(&missing, Some(root)), RepoHealth::NotFound);

        // Missing folder inside an unreachable root -> Offline
        let fake_root = root.join("MissingDrive");
        let unreachable_target = fake_root.join("Repo");
        assert_eq!(
            classify_repo_path(&unreachable_target, Some(&fake_root)),
            RepoHealth::Offline
        );

        // Empty folder (no config / keys) -> NotInitialized
        let empty = root.join("EmptyRepo");
        fs::create_dir_all(&empty).unwrap();
        assert_eq!(classify_repo_path(&empty, Some(root)), RepoHealth::NotInitialized);

        // Only config without keys/ -> NotInitialized
        fs::write(empty.join("config"), b"restic").unwrap();
        assert_eq!(classify_repo_path(&empty, Some(root)), RepoHealth::NotInitialized);

        // Valid config + keys/ -> Online
        fs::create_dir_all(empty.join("keys")).unwrap();
        assert_eq!(classify_repo_path(&empty, Some(root)), RepoHealth::Online);

        // Regular file in place of repo dir -> NotInitialized
        let file_repo = root.join("NotADir");
        fs::write(&file_repo, b"oops").unwrap();
        assert_eq!(
            classify_repo_path(&file_repo, Some(root)),
            RepoHealth::NotInitialized
        );
    }
}
