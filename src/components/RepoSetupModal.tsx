import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Network,
  Pencil,
  Unlock,
  X,
} from "lucide-react";
import logoImg from "../assets/logo.png";
import { api } from "../api/backmine";
import { RepoStats, SystemStatusDto } from "../types";
import { formatBytes, repoStatusMeta } from "../utils/format";
import { RepoConnectionForm } from "./RepoConnectionForm";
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
  const repoHealth = existing
    ? (status.repoStatus ?? (status.repoOnline ? "online" : "offline"))
    : null;
  const repoMeta = repoStatusMeta(repoHealth);
  const isAlreadyConfigured = Boolean(status.restic.installed && existing?.initialized);
  const [editingRepo, setEditingRepo] = useState(!existing?.initialized);
  const [installingRestic, setInstallingRestic] = useState(false);
  const [minimizeToTray, setMinimizeToTray] = useState(
    status.settings.minimizeToTray,
  );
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
    <div className="fixed inset-x-0 bottom-0 top-9 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <img
              src={logoImg}
              alt="BackMine"
              className="h-10 w-10 shrink-0 select-none drop-shadow-sm"
              draggable={false}
            />
            <div>
              <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
                {isAlreadyConfigured && !editingRepo
                  ? "Repository & Settings"
                  : "Change Repository"}
              </h3>
              <p className="mt-0.5 text-[12px] text-outline">
                {isAlreadyConfigured && !editingRepo
                  ? "Connected backup storage details, Restic engine, and app preferences."
                  : "Pick a folder — BackMine opens an existing Restic repo or helps you create a new one."}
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
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${repoMeta.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${repoMeta.dotClass}`}
                        />
                        {repoMeta.label}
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

                {repoHealth && repoHealth !== "online" && (
                  <div
                    className={`mt-3 rounded-DEFAULT px-3 py-2 text-[12px] font-medium ${
                      repoHealth === "not_found"
                        ? "bg-error-container text-on-error-container"
                        : "bg-warning-container text-on-warning-container"
                    }`}
                  >
                    {repoHealth === "not_found"
                      ? "This repository folder no longer exists. It may have been moved or deleted — restore it or click Change Repository."
                      : repoHealth === "not_initialized"
                        ? "This folder is missing Restic repository metadata (config or keys/). Reconnect a valid repository or click Change Repository."
                        : "Could not reach this destination. Check that the drive or SMB network share is connected."}
                  </div>
                )}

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
          <RepoConnectionForm
            initialLocationType={existing?.locationType ?? "local"}
            initialPath=""
            initialSmbUsername=""
            disabledSubmit={!status.restic.installed}
            submitIcon={<Cloud className="h-4 w-4" />}
            topSlot={
              !status.restic.installed ? (
                <div className="rounded-md border border-outline-variant/55 bg-surface-container-low p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-on-surface">
                      Restic Engine
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                      <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                      Not installed
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-on-surface-variant">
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
              ) : null
            }
            leadingFooter={
              canClose ? (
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
              ) : null
            }
            onConnected={async () => {
              await onCompleted();
              setEditingRepo(false);
              setInfoMsg("Repository connected.");
            }}
          />
        )}
      </div>
    </div>
  );
}
