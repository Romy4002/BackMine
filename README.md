# BackMine

Git-style incremental Minecraft: Java Edition world snapshots and rollbacks for Windows, powered by **Restic** and built with **Tauri v2 (Rust + React + TypeScript)**.

## Features

- **Incremental Deduplicated Backups**: Uses Restic content-defined chunking so only changed world blocks are stored across snapshots.
- **Multi-Launcher World Detection**: Automatically discovers worlds from the Official Launcher, Prism Launcher, Modrinth App, CurseForge, and custom folders, reading world metadata and icons from `level.dat` and `icon.png`.
- **Game & World Close Detection**: Non-destructively monitors `session.lock` via Win32 `LockFileEx` and triggers an automatic snapshot after Minecraft finishes flushing chunks.
- **Periodic In-Game Snapshots (with Windows VSS)**: Configurable per-world interval while actively playing, defaulting to Windows Volume Shadow Copy (`--use-fs-snapshot`) for crash-consistent live snapshots.
- **Local & SMB Network Storage**: Supports local folders, mapped drives, and `\\Server\Share` UNC paths with optional credentials stored in Windows Credential Manager.
- **Git-Style Timeline & Safe Revert**: Commit-like messages, file-level snapshot diffs, automatic pre-restore safety snapshots, and both **In-Place Revert** and **Restore as Separate Copy**.
- **Configurable Retention**: Per-world limits (`Keep last N`, optional daily retention) with automatic or manual pruning.

## Development

```bash
npm install
npm run tauri dev
```

Run tests:

```bash
npm run build
cd src-tauri && cargo test
```
