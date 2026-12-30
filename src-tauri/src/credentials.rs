use keyring::Entry;
use std::path::Path;
use std::time::Duration;
use thiserror::Error;

const KEYRING_SERVICE: &str = "BackMine";

#[derive(Debug, Error)]
pub enum CredentialError {
    #[error("Credential store error: {0}")]
    Keyring(#[from] keyring::Error),
    #[error("SMB connection error: {0}")]
    Smb(String),
    #[error("Windows API error: {0}")]
    Win32(String),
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

/// Checks whether the current BackMine process has Windows Administrator elevation
/// (required for Windows VSS / `--use-fs-snapshot`).
#[cfg(windows)]
pub fn is_process_elevated() -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut return_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            &mut elevation as *mut _ as *mut _,
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut return_len,
        );
        CloseHandle(token);
        ok != 0 && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_process_elevated() -> bool {
    false
}

/// Relaunches BackMine with a UAC elevation prompt (`runas`) and optional arguments.
#[cfg(windows)]
pub fn relaunch_as_admin_with_args(args: Option<&str>) -> Result<(), CredentialError> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let exe = std::env::current_exe().map_err(|e| CredentialError::Win32(e.to_string()))?;
    let exe_str = exe.to_string_lossy().to_string();
    let verb = to_wide_null("runas");
    let file = to_wide_null(&exe_str);
    let params = args.map(to_wide_null);
    let params_ptr = params.as_ref().map_or(std::ptr::null(), |p| p.as_ptr());

    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            params_ptr,
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    } as isize;

    if result <= 32 {
        return Err(CredentialError::Win32(format!(
            "Failed to request Administrator elevation (ShellExecute code {})",
            result
        )));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn relaunch_as_admin_with_args(_args: Option<&str>) -> Result<(), CredentialError> {
    Err(CredentialError::Win32(
        "Elevation is only supported on Windows".into(),
    ))
}

pub fn relaunch_as_admin() -> Result<(), CredentialError> {
    relaunch_as_admin_with_args(None)
}

#[cfg(windows)]
pub const AUTO_ELEVATE_TASK_NAME: &str = "BackMineElevatedLaunch";

#[cfg(windows)]
const CREATE_NO_WINDOW_FLAG: u32 = 0x08000000;

#[cfg(windows)]
fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Checks whether the one-time Windows Task Scheduler elevated launcher exists.
#[cfg(windows)]
pub fn is_auto_elevate_task_registered() -> bool {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("schtasks")
        .args(["/Query", "/TN", AUTO_ELEVATE_TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_or(false, |s| s.success())
}

#[cfg(not(windows))]
pub fn is_auto_elevate_task_registered() -> bool {
    false
}

/// Registers an on-demand Windows Task Scheduler entry running the current executable
/// with `HighestAvailable` privileges so future launches skip the UAC prompt.
/// Must be called while elevated.
#[cfg(windows)]
pub fn register_auto_elevate_task() -> Result<(), CredentialError> {
    use std::os::windows::process::CommandExt;

    let exe = std::env::current_exe().map_err(|e| CredentialError::Win32(e.to_string()))?;
    let exe_str = escape_xml(&exe.to_string_lossy());
    let work_dir = exe
        .parent()
        .map(|p| escape_xml(&p.to_string_lossy()))
        .unwrap_or_default();

    let user = std::env::var("USERNAME").unwrap_or_default();
    let domain = std::env::var("USERDOMAIN").unwrap_or_default();
    let principal_id = if !domain.is_empty() && !user.is_empty() {
        escape_xml(&format!("{}\\{}", domain, user))
    } else {
        escape_xml(&user)
    };

    let xml = format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Launches BackMine elevated for Windows VSS live periodic snapshots without repeated UAC prompts.</Description>
  </RegistrationInfo>
  <Triggers />
  <Principals>
    <Principal id="Author">
      <UserId>{principal_id}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{exe_str}</Command>
      <Arguments>--elevated-launch</Arguments>
      <WorkingDirectory>{work_dir}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>"#
    );

    // Encode XML as UTF-16LE with BOM (required by schtasks /XML)
    let tmp_path = std::env::temp_dir().join("backmine-elevate-task.xml");
    let mut utf16_bytes = Vec::with_capacity(2 + xml.len() * 2);
    utf16_bytes.extend_from_slice(&[0xFF, 0xFE]);
    for unit in xml.encode_utf16() {
        utf16_bytes.extend_from_slice(&unit.to_le_bytes());
    }
    std::fs::write(&tmp_path, utf16_bytes).map_err(|e| CredentialError::Win32(e.to_string()))?;

    let output = std::process::Command::new("schtasks")
        .args([
            "/Create",
            "/TN",
            AUTO_ELEVATE_TASK_NAME,
            "/XML",
            &tmp_path.to_string_lossy(),
            "/F",
        ])
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .output()
        .map_err(|e| CredentialError::Win32(e.to_string()))?;

    let _ = std::fs::remove_file(&tmp_path);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(CredentialError::Win32(format!(
            "Failed to register elevated launch task: {}",
            stderr
        )));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn register_auto_elevate_task() -> Result<(), CredentialError> {
    Err(CredentialError::Win32("Only supported on Windows".into()))
}

#[cfg(windows)]
pub fn remove_auto_elevate_task() -> Result<(), CredentialError> {
    use std::os::windows::process::CommandExt;
    let output = std::process::Command::new("schtasks")
        .args(["/Delete", "/TN", AUTO_ELEVATE_TASK_NAME, "/F"])
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .output()
        .map_err(|e| CredentialError::Win32(e.to_string()))?;
    if !output.status.success() && is_auto_elevate_task_registered() {
        return Err(CredentialError::Win32(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn remove_auto_elevate_task() -> Result<(), CredentialError> {
    Ok(())
}

/// Triggers the registered elevated Task Scheduler entry with no UAC prompt.
#[cfg(windows)]
pub fn relaunch_via_elevated_task() -> Result<(), CredentialError> {
    use std::os::windows::process::CommandExt;
    let output = std::process::Command::new("schtasks")
        .args(["/Run", "/TN", AUTO_ELEVATE_TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .output()
        .map_err(|e| CredentialError::Win32(e.to_string()))?;
    if !output.status.success() {
        return Err(CredentialError::Win32(format!(
            "Failed to run elevated launch task: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn relaunch_via_elevated_task() -> Result<(), CredentialError> {
    Err(CredentialError::Win32("Only supported on Windows".into()))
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

/// Checks whether a local or SMB destination path is reachable within `timeout_ms`.
/// Prevents offline NAS hosts from stalling the UI or background scheduler.
pub async fn check_destination_reachable(path: &str, timeout_ms: u64) -> bool {
    let target = path.to_string();
    let check_path = extract_smb_share_root(&target).unwrap_or_else(|| {
        // For local paths, check the nearest existing ancestor or drive root
        let p = Path::new(&target);
        if p.exists() {
            target.clone()
        } else if let Some(parent) = p.parent() {
            if parent.exists() {
                parent.to_string_lossy().to_string()
            } else {
                p.ancestors()
                    .find(|a| a.exists())
                    .map(|a| a.to_string_lossy().to_string())
                    .unwrap_or_else(|| target.clone())
            }
        } else {
            target.clone()
        }
    });

    let fut = tokio::task::spawn_blocking(move || Path::new(&check_path).exists());
    match tokio::time::timeout(Duration::from_millis(timeout_ms), fut).await {
        Ok(Ok(exists)) => exists,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
