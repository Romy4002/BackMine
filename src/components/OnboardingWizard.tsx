import { useCallback, useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api/backmine";
import { DiscoveredWorld, RepoLocationType, SystemStatusDto } from "../types";
import { formatBytes, previewRepoFolderPath, shortLauncherName } from "../utils/format";
import { Tooltip } from "./Tooltip";

interface OnboardingWizardProps {
  status: SystemStatusDto;
  onRefreshStatus: () => Promise<SystemStatusDto | void>;
  onFinish: (firstAddedWorldId: string | null) => Promise<void>;
}

export function OnboardingWizard({
  status,
  onRefreshStatus,
  onFinish,
}: OnboardingWizardProps) {
  // Resume on Step 2 automatically if Restic is already installed on launch
  const [step, setStep] = useState<1 | 2 | 3>(() =>
    status.restic.installed && !status.activeRepo?.initialized ? 2 : 1,
  );

  // Step 1 state
  const [installingRestic, setInstallingRestic] = useState(false);
  const [enablingVss, setEnablingVss] = useState(false);

  // Step 2 state
  const [locationType, setLocationType] = useState<RepoLocationType>(
    status.activeRepo?.locationType ?? "local",
  );
  const [repoName, setRepoName] = useState(
    status.activeRepo?.name ?? "BackMine Repository",
  );
  const [repoPath, setRepoPath] = useState(status.activeRepo?.path ?? "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [smbUsername, setSmbUsername] = useState(
    status.activeRepo?.smbUsername ?? "",
  );
  const [smbPassword, setSmbPassword] = useState("");
  const [createIfMissing, setCreateIfMissing] = useState(true);
  const [connecting, setConnecting] = useState(false);

  // Step 3 state
  const [discovered, setDiscovered] = useState<DiscoveredWorld[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [scanningWorlds, setScanningWorlds] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const resticVersion = status.restic.version
    ? status.restic.version.replace(/^restic\s+/i, "").split(" ")[0]
    : null;

  const isRemembered =
    status.settings.rememberAdminForVss && status.autoElevateTaskRegistered;

  const loadDiscoveredWorlds = useCallback(async () => {
    setScanningWorlds(true);
    setError(null);
    try {
      const list = await api.discoverWorlds();
      setDiscovered(list);
      // Worlds are strictly opt-in: keep newly discovered worlds unchecked until chosen.
      setSelectedPaths((prev) => {
        const next = new Set<string>();
        for (const w of list) {
          if (prev.has(w.folderPath)) next.add(w.folderPath);
        }
        return next;
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setScanningWorlds(false);
    }
  }, []);

  useEffect(() => {
    if (step === 3) {
      loadDiscoveredWorlds();
    }
  }, [step, loadDiscoveredWorlds]);

  const handleInstallRestic = async () => {
    setInstallingRestic(true);
    setError(null);
    try {
      await api.installRestic();
      await onRefreshStatus();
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
      try {
        await api.setCustomResticPath(selected);
        await onRefreshStatus();
      } catch (e) {
        setError(String(e));
      }
    }
  };

  const handleEnableVss = async () => {
    setEnablingVss(true);
    setError(null);
    try {
      await api.enableRememberedAdmin();
      await onRefreshStatus();
    } catch (e) {
      setError(String(e));
    } finally {
      setEnablingVss(false);
    }
  };

  const handlePickRepoFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      setRepoPath(selected);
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

  const handleConnectRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    setError(null);
    try {
      await api.setupRepository({
        name: repoName,
        locationType,
        path: repoPath,
        password,
        smbUsername:
          locationType === "smb" && smbUsername.trim() ? smbUsername.trim() : null,
        smbPassword: locationType === "smb" && smbPassword ? smbPassword : null,
        createIfMissing,
      });
      await onRefreshStatus();
      setStep(3);
    } catch (e) {
      setError(String(e));
    } finally {
      setConnecting(false);
    }
  };

  const toggleWorld = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleAddCustomFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected !== "string") return;
    setError(null);
    try {
      await api.addWorld(selected, "Custom World", true);
      setSelectedPaths((prev) => new Set(prev).add(selected));
      await loadDiscoveredWorlds();
    } catch (e) {
      setError(String(e));
    }
  };

  const handleFinish = async () => {
    setFinishing(true);
    setError(null);
    try {
      let firstAddedId: string | null = null;
      for (const w of discovered) {
        if (selectedPaths.has(w.folderPath) && !w.alreadyAdded) {
          const updated = await api.addWorld(w.folderPath, w.launcher, w.isCustom);
          if (!firstAddedId) {
            const match = updated.find(
              (t) => t.folderPath.toLowerCase() === w.folderPath.toLowerCase(),
            );
            if (match) firstAddedId = match.worldId;
          }
        }
      }
      await onFinish(firstAddedId);
    } catch (e) {
      setError(String(e));
    } finally {
      setFinishing(false);
    }
  };

  const headerCopy =
    step === 1
      ? {
          title: "Protect your Minecraft worlds, effortlessly.",
          subtitle:
            "Automatic snapshots on game close, live in-game checkpoints, and fast deduplicated recovery—without touching a terminal.",
        }
      : step === 2
        ? {
            title: "Choose where backups live",
            subtitle:
              "Store encrypted snapshots on a local drive or a shared NAS folder on your network.",
          }
        : {
            title:
              discovered.length === 0
                ? "Select worlds to protect"
                : `We found ${discovered.length} Minecraft ${
                    discovered.length === 1 ? "world" : "worlds"
                  }`,
            subtitle:
              "Select which worlds to protect automatically. You can customize retention rules per world later.",
          };

  return (
    <div className="flex min-h-screen w-screen items-center justify-center bg-surface p-6">
      <div className="flex w-full max-w-[600px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="border-b border-outline-variant/45 px-7 pb-6 pt-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-DEFAULT bg-primary text-on-primary shadow-sm">
                <Box className="h-[18px] w-[18px]" strokeWidth={2.1} />
              </div>
              <span className="font-display text-[17px] font-semibold tracking-tight text-on-surface">
                BackMine
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 w-6 rounded-full transition-colors ${
                      idx <= step ? "bg-primary" : "bg-surface-container-highest"
                    }`}
                  />
                ))}
              </div>
              <span className="text-[12px] font-medium tabular-nums text-outline">
                Step {step} of 3
              </span>
            </div>
          </div>

          <h1 className="mt-5 font-display text-[26px] font-semibold leading-8 tracking-[-0.02em] text-on-surface">
            {headerCopy.title}
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-outline">
            {headerCopy.subtitle}
          </p>
        </div>

        {/* Step Content */}
        {step === 1 && (
          <>
            <div className="space-y-3.5 px-7 py-6">
              {/* Restic Engine Card */}
              <div className="rounded-md border border-outline-variant/55 bg-surface-container-low/65 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-DEFAULT border border-outline-variant/55 bg-surface-container-lowest text-primary">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-[14px] font-semibold text-on-surface">
                        Restic Backup Engine
                      </div>
                      <p className="mt-0.5 text-[12px] text-outline">
                        Required for encrypted, deduplicated world snapshots.
                      </p>
                    </div>
                  </div>
                  {status.restic.installed ? (
                    <span className="shrink-0 rounded-full bg-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                      Installed
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                      Not Installed
                    </span>
                  )}
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-3">
                  <span
                    className="min-w-0 flex-1 truncate font-mono text-[12px] text-outline tabular-nums"
                    title={status.restic.path ?? ""}
                  >
                    {status.restic.installed
                      ? `${resticVersion ? `v${resticVersion} · ` : ""}Windows x64`
                      : "Windows x64 · SHA-256 verified"}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <Tooltip content="Select an existing restic.exe on your PC." side="top">
                      <button
                        type="button"
                        onClick={handleBrowseRestic}
                        className={
                          status.restic.installed
                            ? "whitespace-nowrap text-[12px] font-medium text-on-surface-variant transition hover:text-on-surface"
                            : "inline-flex items-center gap-1.5 whitespace-nowrap rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container"
                        }
                      >
                        {!status.restic.installed && (
                          <FolderOpen className="h-3.5 w-3.5 text-on-surface-variant" />
                        )}
                        {status.restic.installed ? "Change .exe" : "Browse .exe"}
                      </button>
                    </Tooltip>
                    {!status.restic.installed && (
                      <Tooltip content="Download and verify the latest official Windows Restic binary from GitHub." side="top">
                        <button
                          type="button"
                          onClick={handleInstallRestic}
                          disabled={installingRestic}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-DEFAULT bg-primary px-3 py-1.5 text-[12px] font-semibold text-on-primary transition hover:bg-primary-container disabled:opacity-50"
                        >
                          {installingRestic ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {installingRestic ? "Downloading..." : "Download Restic"}
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional VSS Admin Card */}
              <div className="flex items-center justify-between gap-4 rounded-md border border-outline-variant/55 bg-surface-container-lowest p-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-DEFAULT bg-info-container text-info">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-on-surface">
                        Live In-Game VSS Snapshots
                      </span>
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
                        Optional
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-outline">
                      Run as Administrator to back up worlds while Minecraft is open (remembered after one UAC prompt).
                    </p>
                  </div>
                </div>

                {status.isElevated ? (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-secondary-container px-2.5 py-1 text-[11px] font-semibold text-primary">
                    {isRemembered ? "Remembered" : "Enabled"}
                  </span>
                ) : (
                  <Tooltip content="One-time UAC setup via Windows Task Scheduler so future launches skip the UAC prompt." side="left">
                    <button
                      type="button"
                      onClick={handleEnableVss}
                      disabled={enablingVss}
                      className="shrink-0 whitespace-nowrap rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container disabled:opacity-50"
                    >
                      {enablingVss ? "Setting up..." : "Enable VSS"}
                    </button>
                  </Tooltip>
                )}
              </div>

              {error && (
                <div className="rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-7 py-4">
              <span className="text-[12px] text-outline">
                {status.restic.installed
                  ? "Restic engine ready"
                  : "Required before connecting a repository"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                disabled={!status.restic.installed}
                className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <form onSubmit={handleConnectRepo}>
            <div className="space-y-4 px-7 py-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] font-medium text-on-surface-variant">
                  Storage location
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-on-surface-variant">
                    Repository name
                  </label>
                  <input
                    type="text"
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-on-surface-variant">
                    Folder path
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={repoPath}
                      onChange={(e) => setRepoPath(e.target.value)}
                      placeholder={
                        locationType === "smb"
                          ? "\\\\NAS\\Backups\\BackMine"
                          : "D:\\BackMine\\Repository"
                      }
                      className="min-w-0 flex-1 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handlePickRepoFolder}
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

              {repoPath.trim() && (
                <p
                  className="-mt-1.5 truncate rounded-sm bg-surface-container-low px-2.5 py-1.5 font-mono text-[11px] text-on-surface-variant"
                  title={previewRepoFolderPath(repoPath, repoName)}
                >
                  Repository folder: {previewRepoFolderPath(repoPath, repoName)}
                </p>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-medium text-on-surface-variant">
                    Encryption passphrase
                  </label>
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
                <div className="relative mt-1">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter repository passphrase..."
                    className="w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest py-2 pl-3 pr-10 font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                  >
                    {showPw ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={createIfMissing}
                  onChange={(e) => setCreateIfMissing(e.target.checked)}
                  className="bm-check"
                />
                Initialize a new repository if one does not exist at this path
              </label>

              {error && (
                <div className="rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-7 py-4">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3.5 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={connecting}
                className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:opacity-50"
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {connecting ? "Connecting..." : "Connect & Continue"}
                {!connecting && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <>
            <div className="px-7 py-5">
              <div className="mb-3 flex items-center justify-between gap-3 text-[12px]">
                <span className="font-medium tabular-nums text-outline">
                  {selectedPaths.size} of {discovered.length} selected
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAddCustomFolder}
                    className="inline-flex items-center gap-1.5 font-medium text-on-surface transition hover:text-primary"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-on-surface-variant" />
                    Add Folder
                  </button>
                  <button
                    type="button"
                    onClick={loadDiscoveredWorlds}
                    disabled={scanningWorlds}
                    className="inline-flex items-center gap-1.5 font-medium text-on-surface transition hover:text-primary disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-on-surface-variant ${
                        scanningWorlds ? "animate-spin" : ""
                      }`}
                    />
                    Rescan
                  </button>
                </div>
              </div>

              {scanningWorlds ? (
                <div className="flex items-center justify-center rounded-md border border-outline-variant/55 py-12 text-[13px] text-outline">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
                  Scanning launcher folders...
                </div>
              ) : discovered.length === 0 ? (
                <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-low/50 px-5 py-10 text-center">
                  <p className="text-[13px] font-medium text-on-surface">
                    No worlds found in standard launcher folders
                  </p>
                  <p className="mt-1 text-[12px] text-outline">
                    Click Add Folder above to pick a custom world, or finish setup and add worlds later.
                  </p>
                </div>
              ) : (
                <div className="max-h-[260px] divide-y divide-outline-variant/45 overflow-y-auto rounded-md border border-outline-variant/55 bg-surface-container-lowest">
                  {discovered.map((world) => {
                    const checked =
                      world.alreadyAdded || selectedPaths.has(world.folderPath);

                    return (
                      <div
                        key={world.folderPath}
                        onClick={() => {
                          if (!world.alreadyAdded) toggleWorld(world.folderPath);
                        }}
                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition hover:bg-surface-container-low/45"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-sm bg-surface-container-high ring-1 ring-outline-variant/40">
                            {world.iconDataUri ? (
                              <img
                                src={world.iconDataUri}
                                alt={world.levelName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-outline">
                                MC
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-semibold text-on-surface">
                              {world.levelName}
                            </div>
                            <div className="truncate text-[12px] text-outline tabular-nums">
                              {shortLauncherName(world.launcher)} · {world.version} ·{" "}
                              {formatBytes(world.sizeBytes)}
                            </div>
                          </div>
                        </div>

                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={world.alreadyAdded}
                          onChange={() => toggleWorld(world.folderPath)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select ${world.levelName}`}
                          className="bm-check"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {error && (
                <div className="mt-3 rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-7 py-4">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                className="inline-flex items-center gap-1.5 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3.5 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={finishing}
                className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:opacity-50"
              >
                {finishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {finishing ? "Finishing..." : "Finish Setup & Open BackMine"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
