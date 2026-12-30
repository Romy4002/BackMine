use std::fs;
use std::path::Path;
use std::time::SystemTime;
use sysinfo::System;

/// Non-destructively probes `<world_path>/session.lock` using a Win32 exclusive lock test.
/// Never writes to or truncates `session.lock`.
#[cfg(windows)]
pub fn is_world_locked(world_path: &Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION,
        INVALID_HANDLE_VALUE,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, LockFileEx, UnlockFileEx, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY,
        OPEN_EXISTING,
    };
    use windows_sys::Win32::System::IO::OVERLAPPED;

    let lock_path = world_path.join("session.lock");
    if !lock_path.is_file() {
        return false;
    }

    let wide: Vec<u16> = lock_path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let handle = CreateFileW(
            wide.as_ptr(),
            0x80000000, // GENERIC_READ
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            std::ptr::null_mut(),
        );

        if handle == INVALID_HANDLE_VALUE {
            let err = GetLastError();
            return err == ERROR_SHARING_VIOLATION || err == ERROR_LOCK_VIOLATION;
        }

        let mut overlapped: OVERLAPPED = std::mem::zeroed();
        let ok = LockFileEx(
            handle,
            LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
            0,
            1,
            0,
            &mut overlapped,
        );

        if ok == 0 {
            let err = GetLastError();
            CloseHandle(handle);
            return err == ERROR_LOCK_VIOLATION || err == ERROR_SHARING_VIOLATION;
        }

        UnlockFileEx(handle, 0, 1, 0, &mut overlapped);
        CloseHandle(handle);
        false
    }
}

#[cfg(not(windows))]
pub fn is_world_locked(_world_path: &Path) -> bool {
    false
}

/// Checks whether a Minecraft Java process (`javaw.exe` / `java.exe`) appears to be running.
pub fn is_minecraft_java_running(sys: &mut System) -> bool {
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    for proc_info in sys.processes().values() {
        let name = proc_info.name().to_string_lossy().to_lowercase();
        if name == "javaw.exe" || name == "java.exe" || name == "minecraft.exe" {
            let cmd = proc_info
                .cmd()
                .iter()
                .map(|s| s.to_string_lossy().to_lowercase())
                .collect::<Vec<_>>()
                .join(" ");
            if cmd.is_empty()
                || cmd.contains("minecraft")
                || cmd.contains("mojang")
                || cmd.contains("prismlauncher")
                || cmd.contains("modrinth")
                || cmd.contains("curseforge")
                || cmd.contains("lwjgl")
                || cmd.contains("fabric")
                || cmd.contains("forge")
                || cmd.contains("neoforge")
            {
                return true;
            }
        }
    }
    false
}

/// Lightweight metadata fingerprint of gameplay data files (excluding `level.dat`
/// world-age ticks, `session.lock`, and `.tmp` files) to avoid triggering periodic
/// snapshots when a player is just standing AFK in a world.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorldFingerprint {
    pub file_count: u64,
    pub total_bytes: u64,
    pub latest_mtime: Option<SystemTime>,
}

pub fn world_gameplay_fingerprint(world_path: &Path) -> WorldFingerprint {
    let mut file_count = 0u64;
    let mut total_bytes = 0u64;
    let mut latest: Option<SystemTime> = None;

    for sub in [
        "region",
        "entities",
        "poi",
        "playerdata",
        "data",
        "DIM1/region",
        "DIM1/entities",
        "DIM-1/region",
        "DIM-1/entities",
    ] {
        let dir = world_path.join(sub);
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if name.ends_with(".tmp") || name == "session.lock" {
                    continue;
                }
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        file_count += 1;
                        total_bytes += meta.len();
                        if let Ok(m) = meta.modified() {
                            if latest.map_or(true, |cur| m > cur) {
                                latest = Some(m);
                            }
                        }
                    }
                }
            }
        }
    }

    WorldFingerprint {
        file_count,
        total_bytes,
        latest_mtime: latest,
    }
}

/// Checks the most recent modification time of `level.dat` and `region/*.mca`.
pub fn latest_world_mtime(world_path: &Path) -> Option<SystemTime> {
    let mut latest = world_gameplay_fingerprint(world_path).latest_mtime;
    if let Ok(meta) = fs::metadata(world_path.join("level.dat")) {
        if let Ok(m) = meta.modified() {
            if latest.map_or(true, |cur| m > cur) {
                latest = Some(m);
            }
        }
    }
    latest
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[cfg(windows)]
    #[test]
    fn detects_windows_exclusive_lock_on_session_lock() {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::Storage::FileSystem::{
            CreateFileW, LockFileEx, UnlockFileEx, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_READ,
            FILE_SHARE_WRITE, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY, OPEN_ALWAYS,
        };
        use windows_sys::Win32::System::IO::OVERLAPPED;

        let dir = TempDir::new().unwrap();
        let lock_file = dir.path().join("session.lock");
        fs::write(&lock_file, b"\x00\x00\x00\x00\x00\x00\x00\x01").unwrap();

        assert!(!is_world_locked(dir.path()));

        let wide: Vec<u16> = lock_file
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        unsafe {
            let h = CreateFileW(
                wide.as_ptr(),
                0xC0000000, // GENERIC_READ | GENERIC_WRITE
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                std::ptr::null(),
                OPEN_ALWAYS,
                FILE_ATTRIBUTE_NORMAL,
                std::ptr::null_mut(),
            );
            let mut ov: OVERLAPPED = std::mem::zeroed();
            let locked = LockFileEx(
                h,
                LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
                0,
                1,
                0,
                &mut ov,
            );
            assert_ne!(locked, 0);
            assert!(is_world_locked(dir.path()));

            UnlockFileEx(h, 0, 1, 0, &mut ov);
            CloseHandle(h);
        }

        assert!(!is_world_locked(dir.path()));
    }
}
