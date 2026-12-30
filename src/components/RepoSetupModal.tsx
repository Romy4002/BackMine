import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  Network,
  Unlock,
  X,
} from "lucide-react";
import { api } from "../api/backmine";
import { RepoLocationType, SystemStatusDto } from "../types";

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
  const [name, setName] = useState(existing?.name ?? "BackMine Vault");
  const [path, setPath] = useState(existing?.path ?? "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [smbUsername, setSmbUsername] = useState(existing?.smbUsername ?? "");
  const [smbPassword, setSmbPassword] = useState("");
  const [createIfMissing, setCreateIfMissing] = useState(true);
  const [minimizeToTray, setMinimizeToTray] = useState(status.settings.minimizeToTray);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportedPw, setExportedPw] = useState<string | null>(null);
  const [unlockMsg, setUnlockMsg] = useState<string | null>(null);

  const handleInstallRestic = async () => {
    setInstallingRestic(true);
    setError(null);
    try {
      await api.installRestic();
      await onCompleted();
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
    const picks = Array.from({ length: 4 }, () => {
      const idx = Math.floor(Math.random() * words.length);
      return words[idx];
    });
    const num = Math.floor(100 + Math.random() * 900);
    setPassword(`${picks.join("-")}-${num}`);
    setShowPw(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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
        smbUsername: locationType === "smb" && smbUsername.trim() ? smbUsername.trim() : null,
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
    try {
      const pw = await api.getRepoPasswordForExport();
      setExportedPw(pw);
      await navigator.clipboard.writeText(pw);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleUnlock = async () => {
    setUnlockMsg(null);
    try {
      await api.unlockStaleRepo();
      setUnlockMsg("Cleared stale repository locks.");
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              Repository & Restic Setup
            </h3>
            <p className="text-xs text-zinc-400">
              Configure Restic and choose a Local Folder or SMB Share for your backups
            </p>
          </div>
          {canClose && (
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto p-5">
          {/* Step 1: Restic Engine */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  1. Restic Engine
                </div>
                {status.restic.installed ? (
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{status.restic.version || "Restic ready"}</span>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-amber-300">
                    Restic binary not found yet. Download official verified binary or select existing restic.exe.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!status.restic.installed && (
                  <button
                    type="button"
                    onClick={handleInstallRestic}
                    disabled={installingRestic}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {installingRestic ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {installingRestic ? "Downloading..." : "Download Restic"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBrowseRestic}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Browse .exe
                </button>
              </div>
            </div>
          </div>

          {/* Step 2: Storage Target */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              2. Backup Destination
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLocationType("local")}
                className={`flex items-center justify-center gap-2 rounded-lg border py-2 text-xs font-medium transition ${
                  locationType === "local"
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" />
                Local Folder
              </button>
              <button
                type="button"
                onClick={() => setLocationType("smb")}
                className={`flex items-center justify-center gap-2 rounded-lg border py-2 text-xs font-medium transition ${
                  locationType === "smb"
                    ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Network className="h-3.5 w-3.5" />
                SMB Network Share
              </button>
            </div>

            <div>
              <label className="block text-xs text-zinc-400">Repository Label</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400">
                {locationType === "smb"
                  ? "SMB Path (UNC \\\\Server\\Share\\BackMine or Mapped Drive Z:\\BackMine)"
                  : "Local Folder Path"}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  required
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder={
                    locationType === "smb" ? "\\\\NAS\\Backups\\BackMine" : "D:\\Backups\\BackMine"
                  }
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handlePickFolder}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Browse
                </button>
              </div>
            </div>

            {locationType === "smb" && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] text-zinc-400">
                    SMB Username (optional if already signed in)
                  </label>
                  <input
                    type="text"
                    value={smbUsername}
                    onChange={(e) => setSmbUsername(e.target.value)}
                    placeholder="NAS\\user"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400">SMB Password (optional)</label>
                  <input
                    type="password"
                    value={smbPassword}
                    onChange={(e) => setSmbPassword(e.target.value)}
                    placeholder="Saved in Credential Manager"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Password */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                3. Repository Password
              </div>
              <button
                type="button"
                onClick={handleGeneratePassphrase}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
              >
                <KeyRound className="h-3 w-3" />
                Generate Passphrase
              </button>
            </div>
            <p className="text-[11px] text-zinc-400">
              Restic encrypts every snapshot. Use a simple memorable password (saved securely in Windows Credential Manager).
            </p>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter repository password..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-3 pr-10 text-xs text-zinc-100"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={createIfMissing}
                onChange={(e) => setCreateIfMissing(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Initialize a new Restic repository if one doesn&apos;t exist at this path yet
            </label>
          </div>

          {/* App & Recovery Options */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={minimizeToTray}
                onChange={(e) => setMinimizeToTray(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Minimize to System Tray on close
            </label>

            {existing?.initialized && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportPassword}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Copy className="h-3 w-3" />
                  Copy Saved Password
                </button>
                <button
                  type="button"
                  onClick={handleUnlock}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Unlock className="h-3 w-3" />
                  Unlock Stale Locks
                </button>
              </div>
            )}
          </div>

          {exportedPw && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
              Password copied to clipboard: <code className="font-mono">{exportedPw}</code>
            </div>
          )}
          {unlockMsg && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs text-sky-200">
              {unlockMsg}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-3">
            {canClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!status.restic.installed || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {submitting ? "Connecting..." : "Connect Repository"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
