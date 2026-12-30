import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Box,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  Network,
  Pencil,
  Unlock,
  X,
} from "lucide-react";
import { api } from "../api/backmine";
import { RepoLocationType, RepoStats, SystemStatusDto } from "../types";
import { formatBytes, previewRepoFolderPath } from "../utils/format";
import { Tooltip } from "./Tooltip";

interface RepoSetupModalProps {
  status: SystemStatusDto;
  repoStats: RepoStats | null;
  canClose: boolean;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function RepoSetupModal({
  status,
  repoStats,
  canClose,
  onClose,
  onCompleted,
}: RepoSetupModalProps) {
  const existing = status.activeRepo;
  const isAlreadyConfigured = Boolean(status.restic.installed && existing?.initialized);
  const [editingRepo, setEditingRepo] = useState(!existing?.initialized);

  const [installingRestic, setInstallingRestic] = useState(false);
  const [locationType, setLocationType] = useState<RepoLocationType>(
    existing?.locationType ?? "local",
  );
  const [name, setName] = useState(existing?.name ?? "BackMine Repository");
  const [path, setPath] = useState(existing?.path ?? "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [smbUsername, setSmbUsername] = useState(existing?.smbUsername ?? "");
  const [smbPassword, setSmbPassword] = useState("");
  const [createIfMissing, setCreateIfMissing] = useState(true);
  const [minimizeToTray, setMinimizeToTray] = useState(
    status.settings.minimizeToTray,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const resticVersion = status.restic.version
    ? status.restic.version.replace(/^restic\s+/i, "").split(" ")[0]
    : null;

  const handleInstallRestic = async () => {
    setInstallingRestic(true);
    setError(null);
    setInfoMsg(null);
    try {
      await api.installRestic();
      await onCompleted();
      setInfoMsg("Official Restic binary downloaded and verified.");
    } catch (e) {
      setError(String(e));
    } finally {
      setInstallingRestic(false);
    }
  };

  const handleBrowseRestic = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Executable", extensions: ["exe"] }],
    });
    if (typeof selected === "string") {
      setError(null);
      setInfoMsg(null);
      try {
        await api.setCustomResticPath(selected);
        await onCompleted();
        setInfoMsg("Updated Restic executable path.");
      } catch (e) {
        setError(String(e));
      }
    }
  };

  const handlePickFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      setPath(selected);
    }
  };

  const handleGeneratePassphrase = () => {
    const words = [
      "emerald",
      "obsidian",
      "redstone",
      "diamond",
      "nether",
      "bedrock",
      "creeper",
      "pickaxe",
      "beacon",
      "elytra",
      "enderman",
      "portal",
    ];
    const picks = Array.from(
      { length: 4 },
      () => words[Math.floor(Math.random() * words.length)],
    );
    const num = Math.floor(100 + Math.random() * 900);
    setPassword(`${picks.join("-")}-${num}`);
    setShowPw(true);
  };

  const handleToggleMinimize = async (next: boolean) => {
    setMinimizeToTray(next);
    setError(null);
    try {
      await api.updateAppSettings({
        ...status.settings,
        minimizeToTray: next,
      });
      await onCompleted();
    } catch (e) {
      setMinimizeToTray(!next);
      setError(String(e));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await api.updateAppSettings({
        ...status.settings,
        minimizeToTray,
      });
      await api.setupRepository({
        name,
        locationType,
        path,
        password,
        smbUsername:
          locationType === "smb" && smbUsername.trim() ? smbUsername.trim() : null,
        smbPassword: locationType === "smb" && smbPassword ? smbPassword : null,
        createIfMissing,
      });
      await onCompleted();
      setEditingRepo(false);
      setPassword("");
      setSmbPassword("");
      setInfoMsg("Repository connected.");
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportPassword = async () => {
    setError(null);
    try {
      const pw = await api.getRepoPasswordForExport();
      await navigator.clipboard.writeText(pw);
      setInfoMsg("Saved repository password copied to clipboard.");
    } catch (e) {
      setError(String(e));
    }
  };

  const handleUnlock = async () => {
    setError(null);
    setInfoMsg(null);
    try {
      await api.unlockStaleRepo();
      setInfoMsg("Stale repository locks cleared.");
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-DEFAULT bg-primary text-on-primary">
              <Box className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
                {isAlreadyConfigured && !editingRepo
                  ? "Repository & Settings"
                  : "Repository & Restic Setup"}
              </h3>
              <p className="mt-0.5 text-[12px] text-outline">
                {isAlreadyConfigured && !editingRepo
                  ? "Connected backup storage details, Restic engine, and app preferences."
                  : "Configure your Restic backup engine and encrypted storage destination."}
              </p>
            </div>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm p-1.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Details View (when already configured) */}
        {isAlreadyConfigured && !editingRepo && existing ? (
          <>
            <div className="space-y-5 overflow-y-auto px-6 py-5">
              {/* Connected Repository Details Card */}
              <div className="rounded-md border border-outline-variant/55 bg-surface-container-low/65 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {existing.locationType === "smb" ? (
                        <Network className="h-4 w-4 shrink-0 text-info" />
                      ) : (
                        <HardDrive className="h-4 w-4 shrink-0 text-primary" />
                      )}
                      <span className="text-[15px] font-semibold text-on-surface">
                        {existing.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          status.repoOnline
                            ? "bg-secondary-container text-primary"
                            : "bg-warning-container text-warning"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            status.repoOnline ? "bg-primary" : "bg-warning"
                          }`}
                        />
                        {status.repoOnline ? "Online" : "Offline"}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-outline">
                      {existing.locationType === "smb"
                        ? "SMB Network Share"
                        : "Local Folder"}
                      {existing.smbUsername ? ` · User: ${existing.smbUsername}` : ""}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfoMsg(null);
                      setEditingRepo(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container"
                  >
                    <Pencil className="h-3.5 w-3.5 text-on-surface-variant" />
                    Change Repository
                  </button>
                </div>

                <div className="mt-3 space-y-2 rounded-DEFAULT border border-outline-variant/45 bg-surface-container-lowest px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="shrink-0 text-outline">Location</span>
                    <span
                      className="min-w-0 truncate font-mono text-on-surface"
                      title={existing.path}
                    >
                      {existing.path}
                    </span>
                  </div>
                  {existing.resolvedUncPath &&
                    existing.resolvedUncPath !== existing.path && (
                      <div className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="shrink-0 text-outline">UNC path</span>
                        <span
                          className="min-w-0 truncate font-mono text-on-surface-variant"
                          title={existing.resolvedUncPath}
                        >
                          {existing.resolvedUncPath}
                        </span>
                      </div>
                    )}
                  {repoStats && (
                    <div className="flex items-center justify-between gap-3 border-t border-outline-variant/35 pt-2 text-[12px] tabular-nums">
                      <span className="text-outline">Storage used</span>
                      <span className="font-medium text-on-surface">
                        {formatBytes(repoStats.totalSize)} ·{" "}
                        {repoStats.snapshotsCount} snapshots
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 border-t border-outline-variant/35 pt-2 text-[12px]">
                    <span className="text-outline">Encryption key</span>
                    <span className="text-on-surface-variant">
                      Saved in Windows Credential Manager
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] font-medium">
                  <Tooltip
                    content="Copies the saved repository password from Windows Credential Manager to your clipboard."
                    side="top"
                  >
                    <button
                      type="button"
                      onClick={handleExportPassword}
                      className="inline-flex items-center gap-1.5 text-on-surface-variant transition hover:text-on-surface"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Saved Password
                    </button>
                  </Tooltip>
                  <Tooltip
                    content="Removes leftover Restic lock files if a previous backup was interrupted (e.g., power loss or crash)."
                    side="top"
                  >
                    <button
                      type="button"
                      onClick={handleUnlock}
                      className="inline-flex items-center gap-1.5 text-on-surface-variant transition hover:text-on-surface"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Unlock Stale Locks
                    </button>
                  </Tooltip>
                </div>
              </div>

              {/* Restic Engine Summary */}
              <div className="rounded-md border border-outline-variant/55 bg-surface-container-low/50 px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-on-surface">
                      Restic Engine
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      v{resticVersion || "ready"}
                    </span>
                  </div>
                  <Tooltip
                    content="Select a different restic.exe executable on your PC."
                    side="left"
                  >
                    <button
                      type="button"
                      onClick={handleBrowseRestic}
                      className="text-[12px] font-medium text-on-surface-variant transition hover:text-on-surface"
                    >
                      Change .exe
                    </button>
                  </Tooltip>
                </div>
                {status.restic.path && (
                  <p
                    className="mt-1 truncate font-mono text-[11px] text-outline"
                    title={status.restic.path}
                  >
                    {status.restic.path}
                  </p>
                )}
              </div>

              {/* App Preferences */}
              <div className="flex items-center justify-between gap-4 border-t border-outline-variant/45 pt-4">
                <div>
                  <div className="text-[13px] font-medium text-on-surface">
                    Minimize to system tray on close
                  </div>
                  <p className="mt-0.5 text-[12px] text-outline">
                    Keeps BackMine watching your worlds in the background when you close the window.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={minimizeToTray}
                  aria-label="Minimize to system tray on close"
                  data-checked={minimizeToTray}
                  onClick={() => handleToggleMinimize(!minimizeToTray)}
                  className="bm-toggle"
                >
                  <span className="bm-toggle-thumb" />
                </button>
              </div>

              {infoMsg && (
                <div className="flex items-center gap-2 rounded-DEFAULT bg-secondary-container/75 px-3.5 py-2 text-[12px] font-medium text-primary">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {error && (
                <div className="rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
              >
                Close
              </button>
            </div>
          </>
        ) : (
          /* Edit / Connect Form */
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-5 overflow-y-auto px-6 py-5">
              {!status.restic.installed && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-on-surface">
                      Restic Engine
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                      <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                      Not installed
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-3 rounded-DEFAULT border border-outline-variant/55 bg-surface-container-low px-3.5 py-2.5">
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-on-surface-variant">
                      Windows x64 · SHA-256 verified
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <Tooltip
                        content="Downloads the latest official Windows Restic binary from GitHub and verifies its SHA-256 checksum."
                        side="top"
                      >
                        <button
                          type="button"
                          onClick={handleInstallRestic}
                          disabled={installingRestic}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-DEFAULT bg-primary px-2.5 py-1.5 text-[12px] font-semibold text-on-primary transition hover:bg-primary-container disabled:opacity-50"
                        >
                          {installingRestic ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {installingRestic ? "Downloading..." : "Download Restic"}
                        </button>
                      </Tooltip>
                      <Tooltip
                        content="Select an existing restic.exe already installed on your PC."
                        side="top"
                      >
                        <button
                          type="button"
                          onClick={handleBrowseRestic}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Browse .exe
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-on-surface">
                    Backup Destination
                  </span>
                  <div className="inline-flex rounded-DEFAULT bg-surface-container p-0.5">
                    <button
                      type="button"
                      onClick={() => setLocationType("local")}
                      className={`rounded-sm px-3 py-1 text-[12px] font-medium transition ${
                        locationType === "local"
                          ? "bg-surface-container-lowest text-on-surface shadow-sm"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      Local Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocationType("smb")}
                      className={`rounded-sm px-3 py-1 text-[12px] font-medium transition ${
                        locationType === "smb"
                          ? "bg-surface-container-lowest text-on-surface shadow-sm"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      SMB Network Share
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-on-surface-variant">
                      Repository label
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-on-surface-variant">
                      Destination path
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        required
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                        placeholder={
                          locationType === "smb"
                            ? "\\\\NAS\\Backups\\BackMine"
                            : "D:\\Backups\\BackMine"
                        }
                        className="min-w-0 flex-1 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handlePickFolder}
                        title="Browse folder"
                        className="flex shrink-0 items-center justify-center rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
                      >
                        <FolderOpen className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {locationType === "smb" && (
                    <>
                      <div>
                        <label className="block text-[12px] font-medium text-on-surface-variant">
                          SMB username (optional)
                        </label>
                        <input
                          type="text"
                          value={smbUsername}
                          onChange={(e) => setSmbUsername(e.target.value)}
                          placeholder="NAS\\user"
                          className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-on-surface-variant">
                          SMB password (optional)
                        </label>
                        <input
                          type="password"
                          value={smbPassword}
                          onChange={(e) => setSmbPassword(e.target.value)}
                          placeholder="Saved in Credential Manager"
                          className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>

                {path.trim() && (
                  <p
                    className="mt-2.5 truncate rounded-sm bg-surface-container-low px-2.5 py-1.5 font-mono text-[11px] text-on-surface-variant"
                    title={previewRepoFolderPath(path, name)}
                  >
                    Repository folder: {previewRepoFolderPath(path, name)}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-on-surface">
                    Repository Password
                  </span>
                  <Tooltip
                    content="Generates a random 4-word passphrase for repository encryption."
                    side="left"
                  >
                    <button
                      type="button"
                      onClick={handleGeneratePassphrase}
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary transition hover:text-primary-container"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Generate Passphrase
                    </button>
                  </Tooltip>
                </div>

                <div className="relative mt-2">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter repository password..."
                    className="w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest py-2.5 pl-3.5 pr-10 font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    title={showPw ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[13px] text-on-surface-variant">
                  <input
                    type="checkbox"
                    checked={createIfMissing}
                    onChange={(e) => setCreateIfMissing(e.target.checked)}
                    className="bm-check"
                  />
                  Initialize a new repository if one does not exist at this path
                </label>
              </div>

              {error && (
                <div className="rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
              {canClose && (
                <button
                  type="button"
                  onClick={() => {
                    if (isAlreadyConfigured) {
                      setError(null);
                      setEditingRepo(false);
                    } else {
                      onClose();
                    }
                  }}
                  className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={!status.restic.installed || submitting}
                className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Cloud className="h-4 w-4" />
                )}
                {submitting ? "Connecting..." : "Connect Repository"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
