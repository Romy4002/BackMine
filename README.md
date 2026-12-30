<div align="center">
  <img src="src/assets/logo.png" alt="BackMine logo" width="96" height="96" />
  <h1>BackMine</h1>
  <p><strong>Git-style incremental Minecraft: Java Edition world snapshots and rollbacks for Windows.</strong></p>
  <p>Powered by <a href="https://restic.net/">Restic</a> · Built with <a href="https://v2.tauri.app/">Tauri v2</a>, Rust, React &amp; TypeScript</p>
</div>

---

BackMine watches the Minecraft worlds you choose and saves encrypted, deduplicated snapshots whenever you exit a world or click **Take Snapshot** — storing only changed data blocks instead of full world copies.

## Features

- **Incremental, Encrypted Snapshots** — Powered by Restic content-defined chunking and AES-256 encryption. Only changed chunks are written across snapshots, keeping disk and NAS usage small.
- **Automatic On-Close Backups** — Non-destructively monitors `session.lock` via Win32 `LockFileEx` and captures a snapshot a few seconds after you leave a world or close Minecraft. Skips duplicate snapshots when nothing changed.
- **No Risky Live Backups** — Snapshots are intentionally paused while a world is actively **Playing**, ensuring every backup is clean and consistent without requiring Administrator privileges or VSS.
- **Opt-In Multi-Launcher Detection** — Discovers worlds from the **Official Launcher**, **Prism Launcher**, **Modrinth App**, **CurseForge**, and custom folders, displaying icons and metadata read directly from `level.dat`. Nothing is added automatically — you pick exactly which worlds to track.
- **Local & SMB Network Repositories** — Store snapshots on a local folder, mapped network drive, or `\\Server\Share` UNC path. Inspect-first setup opens existing Restic repos directly or creates a dedicated subfolder for new ones, with passwords stored in Windows Credential Manager.
- **Accurate Repository Health Checks** — Clearly distinguishes between **Online**, **Repo Not Found** (moved/deleted), **Not Initialized** (missing Restic metadata), and **Offline** (unreachable drive/NAS).
- **Git-Style Timeline, Diffs & Safe Revert** — Add commit-like notes, inspect file-level diffs and net byte delta between snapshots, and revert either **in-place** (with an optional automatic **Pre-Revert** safety snapshot) or **as a separate copy**.
- **Separate Retention Policies** — Configure regular history (`Keep last N`, daily limits) and **Safety Snapshots** independently per world, with automatic or manual pruning.
- **System Tray & Activity Log** — Runs quietly in the Windows tray (`Open BackMine`, `Snapshot Closed World`, `Quit BackMine`) with live activity telemetry and one-click folder access in File Explorer.
- **Clean Uninstaller** — The Windows NSIS installer asks whether to remove BackMine's app data on uninstall (settings, cached WebView2 data, downloaded Restic binary, and saved credentials) without ever touching your Minecraft worlds or backup repositories.

## Getting Started

### End Users (Windows 10/11, x64)

1. Download the latest `BackMine_<version>_x64-setup.exe` from the [Releases](../../releases) page and run it.
2. Follow the 3-step onboarding wizard:
   1. **Restic Engine** — Download the verified official Windows `restic.exe` (SHA-256 checked) or browse to an existing binary.
   2. **Repository** — Pick a local folder or SMB share. BackMine opens an existing Restic repository or creates a new one in a dedicated subfolder.
   3. **Worlds** — Select the Minecraft worlds you want to protect (or add a custom folder).

> **Keep your repository password safe.** Restic repositories are encrypted — if you lose your passphrase, backups cannot be restored. You can copy your saved passphrase anytime from **Repository & Settings**.

### Where BackMine Stores Data

| Location | Contents |
| --- | --- |
| `%APPDATA%\BackMine\config.json` | Repository configuration, tracked worlds, and retention rules |
| `%LOCALAPPDATA%\BackMine\bin\restic.exe` | Downloaded official Restic binary (if installed via BackMine) |
| `%LOCALAPPDATA%\com.backmine.app` | WebView2 runtime cache |
| Windows Credential Manager (`*.BackMine`) | Encrypted Restic repository and optional SMB share passwords |

## Tech Stack

- **Desktop Shell & Backend**: Rust, Tauri v2, Tokio, `quartz_nbt`, `sysinfo`, `keyring`, `windows-sys`, `reqwest`
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons
- **Backup Engine**: [Restic](https://restic.net/) CLI (`--json` progress, diff, retention, restore)

## Building from Source

### Prerequisites

- Windows 10/11 (x64)
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://www.rust-lang.org/) toolchain (MSVC) + Visual Studio Build Tools (C++ workload)

### Commands

```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Typecheck and build frontend
npm run build

# Run Rust unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build Windows release installers (.exe and .msi)
npm run tauri build
```

Release bundles are written to `src-tauri/target/release/bundle/`.
