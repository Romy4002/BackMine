# BackMine — Agent Guide

## Overview
BackMine is a lightweight Windows desktop app for Git-style incremental Minecraft: Java Edition world snapshots and rollbacks, powered by **Restic** and built with **Tauri v2** (Rust backend + Windows WebView2 + React/TypeScript UI).

## Stack & Commands
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons (`@tauri-apps/api`, `@tauri-apps/plugin-dialog`).
  - Build / typecheck: `npm run build` (`tsc && vite build`)
- **Backend**: Rust (Tauri v2, Tokio, `quartz_nbt`, `flate2`, `sysinfo`, `keyring`, `windows-sys`, `reqwest`, `sha2`, `zip`).
  - Dev app: `npm run tauri dev` (requires MSVC `link.exe` on `PATH` / Visual Studio Developer shell)
  - Unit tests: `cargo test --offline --manifest-path src-tauri/Cargo.toml` (with `vcvars64.bat` initialized; 14 tests)
  - Build backend: `cargo build --offline --manifest-path src-tauri/Cargo.toml`
- **Git**: Global config uses `C:/Users/Romy/.gitconfig-personal`.

## Architecture & Key Modules

### Rust Backend (`src-tauri/src/`)
- `config.rs`: Persistent `AppConfig` at `%APPDATA%\BackMine\config.json` (`RepoConfig`, `RepoHealth`, `WorldConfig`, `AppSettings`). Uses Serde defaults for backward-compatible additions (e.g., `keep_safety_last`, `auto_prune_safety`), `is_restic_repo_dir` (`config` + `keys/`), `resolve_repo_folder_path` (creates/uses a subfolder named after the repository unless already inside one), and deterministic `stable_world_id_for_path` so removed/re-added worlds retain the same ID offline.
- `credentials.rs`: Windows Credential Manager (`keyring`) for Restic repo and SMB passwords; Win32 `WNetGetConnectionW` to resolve mapped drives (`Z:\...`) to UNC paths (`\\Server\Share\...`); `WNetAddConnection2W` for SMB auth; `check_repo_health` (distinguishes `online`, `offline`, `not_found`, `not_initialized` via root reachability + `is_restic_repo_dir`) and bounded destination reachability probes.
- `restic/`:
  - `mod.rs`: Locates `restic.exe` (custom path, `%LOCALAPPDATA%\BackMine\bin\restic.exe`, sibling, or `PATH`) and downloads latest official Windows amd64 release with `SHA256SUMS` verification.
  - `models.rs`: DTOs (`ResticStatus`, `SnapshotSummary`, `BackupOutcome`, `DiffResult`, `RepoStats`) and portable tag encoding (`backmine`, `world:<id>`, `name:<enc>`, `trigger:<manual|close|pre-restore>`, `msg:<enc>`). Legacy `periodic` tags decode cleanly as `Manual`.
  - `client.rs`: Async Restic CLI wrapper (`CREATE_NO_WINDOW`), streaming `--json` progress, `--skip-if-unchanged` handling, `diff --json` parsing (`modifier` field + `changed_files`/`added`/`removed`), deterministic bucket-separated retention (`select_snapshots_to_forget` / `apply_world_retention`), `restore`, `unlock`, and `stats`.
  - `queue.rs`: `RepoJobQueue` (`tokio::sync::Mutex`) serializing mutating repo operations to prevent Restic lock collisions.
- `minecraft/`:
  - `scanner.rs`: Discovers available worlds across Official Launcher, Prism Launcher, Modrinth App, CurseForge, and custom folders (`discover_available_worlds`, without auto-adding them); loads only explicitly tracked worlds from `config.worlds` (`load_tracked_worlds`); reads `level.dat` NBT and `icon.png`; updates `Data.LevelName` for copy restores.
  - `watcher.rs`: Non-destructive Win32 `LockFileEx` probe on `session.lock` and `sysinfo` Java process check.
  - `restore.rs`: Atomic staging swap for `Overwrite` (refuses while locked) and `Copy` restore with unique naming and `LevelName` update.
- `scheduler.rs`: 2s background watcher loop, 3s world-close debounce (`game_close` auto-snapshot), refuses **all** backups while a world is locked (`Playing`), and activity logging.
- `commands.rs` & `lib.rs`: Tauri IPC command handlers (`inspect_repository_path`, `setup_repository`, `discover_worlds`, `add_world` which reconnects existing Restic `world_id` by normalized path, `remove_world`, `clear_activity_log`, `open_folder_in_explorer`, etc.), Windows system tray (`Open BackMine`, `Snapshot Closed World`, `Quit BackMine`), and minimize-to-tray behavior.
- `src-tauri/nsis/hooks.nsh`: NSIS uninstall hooks (`NSIS_HOOK_PREUNINSTALL` / `NSIS_HOOK_POSTUNINSTALL`) — prompts interactively if the user didn't check `"Delete the application data"` (skipped on upgrades/silent uninstalls), and removes `%APPDATA%\BackMine`, `%LOCALAPPDATA%\BackMine`, and `*.BackMine` Credential Manager entries alongside Tauri's `com.backmine.app` data without touching worlds or backup repositories.
- `src-tauri/icons/` & `src/assets/logo.png`: Hi-res 3D emerald glass voxel-stack squircle app icon (`source-icon.png` -> `npm run tauri icon` desktop assets + `public/logo.png` favicon).

### Frontend (`src/`)
- **Design System (`BackMine Crisp`)**: Light luminous palette (`#FAF8FE` surface, `#F4F3F8` sidebar, `#FFFFFF` cards, `#005232` forest-emerald primary, sapphire info, amber warning, crimson error) defined via Tailwind v4 `@theme` tokens in `src/index.css` with `Wix Madefor Display`, `Instrument Sans`, and `Red Hat Mono` (`tabular-nums`).
- `App.tsx`: Top-level state, Tauri event listeners (`world-lock-changed`, `backup-started/progress/finished`, `snapshots-updated`, `activity-log`), and modal orchestration.
- `api/backmine.ts` & `types/index.ts`: Typed Tauri IPC wrappers matching Rust DTOs.
- `components/`:
  - `Sidebar.tsx`: `296px` sidebar with brand header (no Admin/VSS pill), repository status card, Auto-backups toggle, Activity Log count row, tracked world list (`Playing` / `Saving` + always-visible per-world settings icon), and `Add World` button (no footer bar).
  - `OnboardingWizard.tsx`: First-run 3-step setup flow (Step 1: Restic engine, Step 2: Local/SMB repository + passphrase, Step 3: opt-in world picker with `Add Folder` / `Rescan`, starting unchecked).
  - `Tooltip.tsx`: Portal-based hover/focus tooltip component (`bg-[#2F3034]` / `#F1F0F5`, `shrink-0`) used for controls without inline descriptions.
  - `AddWorldModal.tsx`: Opt-in world picker showing detected launcher worlds (with `Add` / `Added` status and search filter) plus `Browse Custom Folder...`.
  - `SnapshotTimeline.tsx`: World header (no duplicate settings button — per-world settings live solely in `Sidebar`; small `FolderOpen` button next to the world path opens File Explorer), 3-column rules summary card, manual snapshot bar (disabled while `Playing`), grouped **Snapshot History** list, and separate collapsible **Safety Snapshots** section (`Pre-Revert`, hidden when `safetySnapshotBeforeRestore` is disabled).
  - `WorldSettingsModal.tsx`: Per-world toggles for auto-on-close, regular retention (`keepLast`, `keepDaily`, `autoPrune`), safety snapshot retention (`safetySnapshotBeforeRestore`, `keepSafetyLast`, `autoPruneSafety`), and `Remove from BackMine`.
  - `RestoreModal.tsx`: In-place overwrite (with optional pre-restore safety snapshot) vs restore as separate copy.
  - `SnapshotDiffModal.tsx`: Displays `restic diff` changed files (color-coded modifiers) and 4-column logical blob stats with net delta.
  - `RepoConnectionForm.tsx`: Shared inspect-first repository form used by both `OnboardingWizard` (Step 2) and `RepoSetupModal` — pick a path first; if an existing Restic repo is detected (`config` + `keys/`), shows password + `Open Repository`; otherwise shows name + subfolder preview + password + `Create Repository`.
  - `RepoSetupModal.tsx`: Connected repository details view (when already configured: status, location, UNC path, stats, password copy, stale lock unlock, Restic version, minimize-to-tray toggle, and `Change Repository`), plus `RepoConnectionForm` for switching/creating.
  - `ActivityLogDrawer.tsx`: Live telemetry drawer for backups, restores, skips, and warnings, with `Clear Log`.

## Conventions & Invariants
- Worlds are **opt-in**: never auto-add discovered worlds to `config.worlds`; users add/remove only the worlds they choose, and each world keeps its own `WorldConfig`.
- System tray menu has **only** 3 actions: `Open BackMine`, `Snapshot Closed World`, and `Quit BackMine`.
- Keep **regular** snapshot retention (`manual`, `game_close`) strictly separate from **safety** snapshot retention (`pre_restore`).
- **No backups are allowed while a world is actively `Playing` (`session.lock` locked)** — no periodic backups, no Windows VSS, and no Administrator elevation are used on this branch. Only **on-close** and **manual** snapshots (plus pre-restore safety snapshots on closed overwrites) are permitted.
- Do **not** show an Admin/VSS pill in the sidebar header.
- Show `Playing` on the active-world badge (do not include `session.lock active`).
- Do **not** show a **Revert** button on the latest regular snapshot (`idx === 0`).
- Commit after each verified logical change.
