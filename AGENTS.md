# BackMine — Agent Guide

## Overview
BackMine is a lightweight Windows desktop app for Git-style incremental Minecraft: Java Edition world snapshots and rollbacks, powered by **Restic** and built with **Tauri v2** (Rust backend + Windows WebView2 + React/TypeScript UI).

## Stack & Commands
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons (`@tauri-apps/api`, `@tauri-apps/plugin-dialog`).
  - Build / typecheck: `npm run build` (`tsc && vite build`)
- **Backend**: Rust (Tauri v2, Tokio, `quartz_nbt`, `flate2`, `sysinfo`, `keyring`, `windows-sys`, `reqwest`, `sha2`, `zip`).
  - Dev app: `npm run tauri dev` (requires MSVC `link.exe` on `PATH` / Visual Studio Developer shell)
  - Unit tests: `cargo test --offline --manifest-path src-tauri/Cargo.toml` (with `vcvars64.bat` initialized; 10 tests)
  - Build backend: `cargo build --offline --manifest-path src-tauri/Cargo.toml`
- **Git**: Global config uses `C:/Users/Romy/.gitconfig-personal`.

## Architecture & Key Modules

### Rust Backend (`src-tauri/src/`)
- `config.rs`: Persistent `AppConfig` at `%APPDATA%\BackMine\config.json` (`RepoConfig`, `WorldConfig`, `AppSettings`). Uses Serde defaults for backward-compatible additions (e.g., `keep_safety_last`, `auto_prune_safety`).
- `credentials.rs`: Windows Credential Manager (`keyring`) for Restic repo and SMB passwords; Win32 `WNetGetConnectionW` to resolve mapped drives (`Z:\...`) to UNC paths (`\\Server\Share\...`) for elevated VSS + SMB access; `WNetAddConnection2W` for SMB auth; bounded reachability probes; elevation check (`GetTokenInformation`) and UAC relaunch (`ShellExecuteW` `"runas"`).
- `restic/`:
  - `mod.rs`: Locates `restic.exe` (custom path, `%LOCALAPPDATA%\BackMine\bin\restic.exe`, sibling, or `PATH`) and downloads latest official Windows amd64 release with `SHA256SUMS` verification.
  - `models.rs`: DTOs (`ResticStatus`, `SnapshotSummary`, `BackupOutcome`, `DiffResult`, `RepoStats`) and portable tag encoding (`backmine`, `world:<id>`, `name:<enc>`, `trigger:<manual|close|periodic|pre-restore>`, `vss:true`, `msg:<enc>`).
  - `client.rs`: Async Restic CLI wrapper (`CREATE_NO_WINDOW`), streaming `--json` progress, `--skip-if-unchanged` handling, `diff --json` parsing (`modifier` field + `changed_files`/`added`/`removed`), deterministic bucket-separated retention (`select_snapshots_to_forget` / `apply_world_retention`), `restore`, `unlock`, and `stats`.
  - `queue.rs`: `RepoJobQueue` (`tokio::sync::Mutex`) serializing mutating repo operations to prevent Restic lock collisions.
- `minecraft/`:
  - `scanner.rs`: Discovers worlds across Official Launcher, Prism Launcher, Modrinth App, CurseForge, and custom folders; reads `level.dat` NBT and `icon.png`; updates `Data.LevelName` for copy restores.
  - `watcher.rs`: Non-destructive Win32 `LockFileEx` probe on `session.lock`, `sysinfo` Java process check, and `world_gameplay_fingerprint` (scans `region`, `entities`, `poi`, `playerdata`, `data`, `DIM1`/`DIM-1`, excluding `level.dat`, `session.lock`, `*.tmp`).
  - `restore.rs`: Atomic staging swap for `Overwrite` (refuses while locked) and `Copy` restore with unique naming and `LevelName` update.
- `scheduler.rs`: 2s background watcher loop, 3s world-close debounce, playing-only periodic snapshots (defaulting to Windows VSS; baselines `world_gameplay_fingerprint` on world open to avoid idle snapshots), and activity logging.
- `commands.rs` & `lib.rs`: Tauri IPC command handlers, Windows system tray (`Open`, `Snapshot Active / Recent World`, `Pause / Resume`, `Quit`), and minimize-to-tray behavior.

### Frontend (`src/`)
- `App.tsx`: Top-level state, Tauri event listeners (`world-lock-changed`, `backup-started/progress/finished`, `snapshots-updated`, `activity-log`), and modal orchestration.
- `api/backmine.ts` & `types/index.ts`: Typed Tauri IPC wrappers matching Rust DTOs.
- `components/`:
  - `Sidebar.tsx`: Repo status card, Admin/VSS pill, global pause/resume toggle, world list with `Playing` status, custom world picker.
  - `SnapshotTimeline.tsx`: World header, manual snapshot commit bar, regular **Snapshot History** timeline, and separate collapsible **Safety Snapshots** section.
  - `WorldSettingsModal.tsx`: Per-world toggles for auto-on-close, playing-only periodic interval + Windows VSS/Admin prompt, regular retention (`keepLast`, `keepDaily`, `autoPrune`), and safety snapshot retention (`safetySnapshotBeforeRestore`, `keepSafetyLast`, `autoPruneSafety`).
  - `RestoreModal.tsx`: In-place overwrite (with optional pre-restore safety snapshot) vs restore as separate copy.
  - `SnapshotDiffModal.tsx`: Displays `restic diff` changed files (color-coded modifiers) and logical blob stats with net delta.
  - `RepoSetupModal.tsx`: Restic binary setup/download, local/SMB repo config, password management/export, and stale lock unlock.
  - `ActivityLogDrawer.tsx`: Live log drawer for backups, restores, skips, and warnings.

## Conventions & Invariants
- Keep **regular** snapshot retention (`manual`, `game_close`, `periodic`) strictly separate from **safety** snapshot retention (`pre_restore`).
- Periodic backups run **only while playing** and default to Windows VSS (`--use-fs-snapshot`).
- Show `Playing` on the active-world badge (do not include `session.lock active`).
- Do **not** show a **Revert** button on the latest regular snapshot (`idx === 0`).
- Commit after each verified logical change.
