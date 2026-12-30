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
  KeyRound,
  Loader2,
  Unlock,
  X,
} from "lucide-react";
import { api } from "../api/backmine";
import { RepoLocationType, SystemStatusDto } from "../types";
import { Tooltip } from "./Tooltip";

interface RepoSetupModalProps {
  status: SystemStatusDto;
  canClose: boolean;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function RepoSetupModal({
  status,
  canClose,
  onClose,
  onCompleted,
}: RepoSetupModalProps) {
  const existing = status.activeRepo;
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
      try {
        await api.setCustomResticPath(selected);
        await onCompleted();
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
      onClose();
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
      setInfoMsg("Stale repository locks cleared. Ready to connect.");
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-[680px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-DEFAULT bg-primary text-on-primary">
              <Box className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
                Repository & Restic Setup
              </h3>
              <p className="mt-0.5 text-[12px] text-outline">
                Configure your Restic backup engine and encrypted storage destination.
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

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-5 overflow-y-auto px-6 py-5">
            {/* Step 1: Restic Engine */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant">
                    Step 1
                  </span>
                  <span className="text-[14px] font-semibold text-on-surface">
                    Restic Engine
                  </span>
                </div>
                {status.restic.installed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    Installed{resticVersion ? ` · v${resticVersion}` : ""}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                    Not installed
                  </span>
                )}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT border border-outline-variant/55 bg-surface-container-low px-3.5 py-2.5">
                <span
                  className="min-w-0 flex-1 truncate font-mono text-[12px] text-on-surface-variant"
                  title={status.restic.path ?? ""}
                >
                  {status.restic.path || "Download verified Restic or locate restic.exe"}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <Tooltip content="Downloads the latest official Windows Restic binary from GitHub and verifies its SHA-256 checksum." side="top">
                    <button
                      type="button"
                      onClick={handleInstallRestic}
                      disabled={installingRestic}
                      className="inline-flex items-center gap-1.5 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container disabled:opacity-50"
                    >
                      {installingRestic ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {installingRestic ? "Downloading..." : "Download Restic"}
                    </button>
                  </Tooltip>
                  <Tooltip content="Select an existing restic.exe already installed on your PC." side="top">
                    <button
                      type="button"
                      onClick={handleBrowseRestic}
                      className="inline-flex items-center gap-1.5 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Browse .exe
                    </button>
                  </Tooltip>
                </div>
              </div>
            </div>

            {/* Step 2: Backup Destination */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant">
                    Step 2
                  </span>
                  <span className="text-[14px] font-semibold text-on-surface">
                    Backup Destination
                  </span>
                </div>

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
            </div>

            {/* Step 3: Repository Password */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant">
                    Step 3
                  </span>
                  <span className="text-[14px] font-semibold text-on-surface">
                    Repository Password
                  </span>
                </div>
                <Tooltip content="Generates a random 4-word passphrase for repository encryption." side="left">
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

              <div className="relative mt-2.5">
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

            {/* App & Recovery Row */}
            <div className="border-t border-outline-variant/45 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-on-surface-variant">
                  <input
                    type="checkbox"
                    checked={minimizeToTray}
                    onChange={(e) => setMinimizeToTray(e.target.checked)}
                    className="bm-check"
                  />
                  Minimize to system tray when closing window
                </label>

                {existing?.initialized && (
                  <div className="flex flex-wrap items-center gap-4 text-[12px] font-medium text-on-surface">
                    <Tooltip content="Copies the saved repository password from Windows Credential Manager to your clipboard." side="top">
                      <button
                        type="button"
                        onClick={handleExportPassword}
                        className="inline-flex items-center gap-1.5 text-on-surface-variant transition hover:text-on-surface"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Saved Password
                      </button>
                    </Tooltip>
                    <Tooltip content="Removes leftover Restic lock files if a previous backup was interrupted (e.g., power loss or crash)." side="top">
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
                )}
              </div>

              {infoMsg && (
                <div className="mt-3 flex items-center gap-2 rounded-DEFAULT bg-secondary-container/75 px-3.5 py-2 text-[12px] font-medium text-primary">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {error && (
                <div className="mt-3 rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
            {canClose && (
              <button
                type="button"
                onClick={onClose}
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
      </div>
    </div>
  );
}
