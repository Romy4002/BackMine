<div align="center">
  <img src="src/assets/logo.png" alt="BackMine logo" width="88" height="88" />
  <h1>BackMine</h1>
  <p>Git-style incremental Minecraft: Java Edition world snapshots and rollbacks for Windows.</p>
  <p>
    <a href="https://github.com/Romy4002/BackMine/releases/latest">Download</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#features">Features</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#building-from-source">Build from Source</a>
  </p>
</div>

<p align="center">
  <img src="docs/screenshots/home-timeline.png" alt="BackMine world detail and snapshot timeline" width="100%" />
</p>

BackMine quietly watches the Minecraft worlds you choose and saves encrypted, deduplicated snapshots whenever you exit a world or click **Take Snapshot** — storing only changed data blocks instead of full world copies, so you can browse diffs and roll back anytime without losing progress.

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/onboarding.png" alt="Inspect-first repository onboarding" />
      <br />
      <sub><strong>Inspect-First Setup</strong> — opens existing Restic repos directly or creates a dedicated subfolder for new ones.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/snapshot-diff.png" alt="Snapshot Diff Viewer" />
      <br />
      <sub><strong>Snapshot Diff Viewer</strong> — inspect changed world paths, new/replaced blob sizes, and net delta.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/repo-settings.png" alt="Repository and Settings" />
      <br />
      <sub><strong>Repository &amp; Settings</strong> — live health status, storage stats, password export, and stale lock recovery.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/world-settings.png" alt="World Backup and Retention Rules" />
      <br />
      <sub><strong>Per-World Rules</strong> — configure on-close backups, regular retention, and isolated safety snapshot limits.</sub>
    </td>
  </tr>
</table>

---

## Features

| Feature | Description |
| --- | --- |
| **Incremental & Encrypted** | Uses **Restic** content-defined chunking and AES-256 encryption so only changed chunks are written across snapshots. |
| **Automatic On-Close Backups** | Non-destructively monitors `session.lock` via Win32 `LockFileEx` and snapshots shortly after Minecraft finishes flushing chunks. Skips duplicates when nothing changed. |
| **Safe by Design** | Backups are paused while a world is actively **Playing** — no Admin privileges, no VSS hacks, and no corrupted mid-save snapshots. |
| **Opt-In Launcher Detection** | Discovers worlds from **Official Launcher**, **Prism Launcher**, **Modrinth App**, **CurseForge**, and custom folders with `level.dat` metadata and icons. Nothing is added automatically. |
| **Local & SMB Repositories** | Back up to a local folder, mapped drive, or `\\Server\Share` UNC path. Passwords stay safely in **Windows Credential Manager**. |
| **Live Repo Health Checks** | Distinguishes **Online**, **Repo Not Found** (moved/deleted), **Not Initialized** (missing metadata), and **Offline** (unreachable drive/NAS). |
| **Git-Style Timeline & Revert** | Add commit-like notes, view file-level diffs, and revert **in-place** (with an optional automatic **Pre-Revert** safety snapshot) or **as a separate copy**. |
| **Isolated Retention Policies** | Regular history (`Keep last N`, optional daily limits) and **Safety Snapshots** are configured and pruned independently per world. |
| **Desktop-First Polish** | Custom themed frameless title bar, Windows system tray (`Open BackMine`, `Snapshot Closed World`, `Quit BackMine`), live Activity Log, and one-click File Explorer access. |
| **Clean Uninstaller** | The NSIS installer asks whether to remove BackMine's app data (settings, cache, downloaded Restic binary, and saved credentials) without ever touching your worlds or backups. |

## How It Works

```text
Exit world / close Minecraft
  → session.lock released (Win32 LockFileEx)
  → 3-second settle debounce
  → Incremental Restic snapshot (skips if unchanged)
  → Apply per-world retention rules (regular & safety kept separate)
```

---

## Getting Started

1. Download **`BackMine_<version>_x64-setup.exe`** (recommended) from the [latest release](https://github.com/Romy4002/BackMine/releases/latest) and run it.
2. Complete the 3-step onboarding wizard:
   1. **Restic Engine** — Download the official Windows `restic.exe` (SHA-256 verified) or select an existing binary.
   2. **Repository** — Pick a local folder or SMB share. BackMine opens an existing Restic repo or creates a new one in its own named subfolder.
   3. **Worlds** — Choose the Minecraft worlds you want to protect (or add a custom folder).

> **Keep your repository password safe.** Restic repositories are encrypted — if you lose your passphrase, backups cannot be restored. You can copy your saved passphrase anytime from **Repository & Settings**.

> **SmartScreen note:** Releases are currently unsigned, so Windows may display a SmartScreen prompt (*More info → Run anyway*) on first launch.

### Where BackMine Stores Data

| Location | Contents |
| --- | --- |
| `%APPDATA%\BackMine\config.json` | Repository configuration, tracked worlds, and retention rules |
| `%LOCALAPPDATA%\BackMine\bin\restic.exe` | Downloaded official Restic binary (if installed via BackMine) |
| `%LOCALAPPDATA%\com.backmine.app` | WebView2 runtime cache |
| Windows Credential Manager (`*.BackMine`) | Encrypted Restic repository and optional SMB share passwords |

---

## Tech Stack

- **Backend & Shell**: [Rust](https://www.rust-lang.org/), [Tauri v2](https://v2.tauri.app/), Tokio, `quartz_nbt`, `sysinfo`, `keyring`, `windows-sys`, `reqwest`
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons
- **Backup Engine**: [Restic](https://restic.net/) CLI (`--json` streaming progress, diff, retention, restore)

## Building from Source

### Prerequisites

- Windows 10/11 (x64)
- [Node.js](https://nodejs.org/) v18+
- [Rust](https://www.rust-lang.org/) (MSVC toolchain) + Visual Studio Build Tools (*Desktop development with C++*)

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

Release bundles are generated under `src-tauri/target/release/bundle/`.

## Feedback & Ideas

BackMine is actively evolving — your ideas shape what gets built next.

- **Request a feature** or share an idea (new launchers, workflows, UI improvements): [Open a Feature Request](https://github.com/Romy4002/BackMine/issues/new?template=feature_request.yml)
- **Found a bug?** Let us know so we can fix it: [Report a Bug](https://github.com/Romy4002/BackMine/issues/new?template=bug_report.yml)
- **Like the project?** Star the repo or open an issue to say hi and share how you use BackMine.

Pull requests are welcome too — for larger changes, open an issue first so we can align on the approach.

## License

Released under the [MIT License](LICENSE). BackMine is not affiliated with Mojang Studios or Microsoft.
