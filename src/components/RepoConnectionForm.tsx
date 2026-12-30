import { ReactNode, useCallback, useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  KeyRound,
  Loader2,
  Search,
} from "lucide-react";
import { api } from "../api/backmine";
import { RepoInspectionResult, RepoLocationType } from "../types";
import { previewRepoFolderPath } from "../utils/format";
import { Tooltip } from "./Tooltip";

interface RepoConnectionFormProps {
  initialLocationType?: RepoLocationType;
  initialPath?: string;
  initialSmbUsername?: string;
  disabledSubmit?: boolean;
  leadingFooter: ReactNode;
  submitIcon?: ReactNode;
  topSlot?: ReactNode;
  onConnected: () => Promise<void>;
}

export function RepoConnectionForm({
  initialLocationType = "local",
  initialPath = "",
  initialSmbUsername = "",
  disabledSubmit = false,
  leadingFooter,
  submitIcon,
  topSlot,
  onConnected,
}: RepoConnectionFormProps) {
  const [locationType, setLocationType] =
    useState<RepoLocationType>(initialLocationType);
  const [path, setPath] = useState(initialPath);
  const [smbUsername, setSmbUsername] = useState(initialSmbUsername);
  const [smbPassword, setSmbPassword] = useState("");

  const [checking, setChecking] = useState(false);
  const [inspection, setInspection] = useState<RepoInspectionResult | null>(null);

  const [repoName, setRepoName] = useState("BackMine Repository");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runInspect = useCallback(
    async (
      targetPath: string,
      targetType: RepoLocationType,
      targetUser: string,
      targetPass: string,
    ) => {
      const trimmed = targetPath.trim();
      if (!trimmed) {
        setInspection(null);
        return;
      }
      setChecking(true);
      setError(null);
      try {
        const res = await api.inspectRepositoryPath({
          locationType: targetType,
          path: trimmed,
          smbUsername:
            targetType === "smb" && targetUser.trim() ? targetUser.trim() : null,
          smbPassword: targetType === "smb" && targetPass ? targetPass : null,
        });
        setInspection(res);
        if (res.isResticRepo) {
          setRepoName(res.suggestedName);
        } else {
          setRepoName((prev) => prev.trim() || "BackMine Repository");
        }
      } catch (e) {
        setInspection(null);
        setError(String(e));
      } finally {
        setChecking(false);
      }
    },
    [],
  );

  // Auto-inspect local paths cleanly after a short typing pause
  useEffect(() => {
    if (locationType !== "local") return;
    const trimmed = path.trim();
    if (!trimmed) {
      setInspection(null);
      return;
    }
    const timer = window.setTimeout(() => {
      runInspect(trimmed, "local", "", "");
    }, 350);
    return () => window.clearTimeout(timer);
  }, [path, locationType, runInspect]);

  const handlePickFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      setPath(selected);
      setInspection(null);
      setPassword("");
      await runInspect(selected, locationType, smbUsername, smbPassword);
    }
  };

  const handleSwitchType = (next: RepoLocationType) => {
    setLocationType(next);
    setInspection(null);
    setError(null);
    setPassword("");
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
    if (!inspection) {
      await runInspect(path, locationType, smbUsername, smbPassword);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.setupRepository({
        name: inspection.isResticRepo ? inspection.suggestedName : repoName,
        locationType,
        path: inspection.resolvedPath,
        password,
        smbUsername:
          locationType === "smb" && smbUsername.trim() ? smbUsername.trim() : null,
        smbPassword: locationType === "smb" && smbPassword ? smbPassword : null,
        createIfMissing: !inspection.isResticRepo,
      });
      await onConnected();
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const isExisting = Boolean(inspection?.isResticRepo);
  const canSubmit =
    Boolean(inspection) &&
    !checking &&
    !submitting &&
    !disabledSubmit &&
    password.trim().length > 0 &&
    (isExisting || repoName.trim().length > 0);

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-4 overflow-y-auto px-6 py-5">
        {topSlot}

        {/* Storage Type Segmented Control */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-on-surface-variant">
            Storage location
          </span>
          <div className="inline-flex rounded-DEFAULT bg-surface-container p-0.5">
            <button
              type="button"
              onClick={() => handleSwitchType("local")}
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
              onClick={() => handleSwitchType("smb")}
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

        {/* Step A: Path Selection */}
        <div>
          <label className="block text-[12px] font-medium text-on-surface-variant">
            {locationType === "smb"
              ? "SMB folder path (UNC \\\\Server\\Share\\... or mapped drive)"
              : "Folder path"}
          </label>
          <div className="mt-1 flex gap-1.5">
            <input
              type="text"
              required
              value={path}
              onChange={(e) => {
                setPath(e.target.value);
                setInspection(null);
                setError(null);
              }}
              placeholder={
                locationType === "smb"
                  ? "\\\\NAS\\Backups"
                  : "D:\\Backups"
              }
              className="min-w-0 flex-1 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
            />
            <Tooltip content="Browse for a folder." side="top">
              <button
                type="button"
                onClick={handlePickFolder}
                aria-label="Browse folder"
                className="flex shrink-0 items-center justify-center rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </Tooltip>
            {locationType === "smb" && (
              <Tooltip content="Check whether this SMB folder already contains a Restic repository." side="top">
                <button
                  type="button"
                  disabled={!path.trim() || checking}
                  onClick={() =>
                    runInspect(path, locationType, smbUsername, smbPassword)
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[12px] font-medium text-on-surface transition hover:bg-surface-container disabled:opacity-50"
                >
                  {checking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Check
                </button>
              </Tooltip>
            )}
          </div>
        </div>

        {/* Optional SMB Credentials */}
        {locationType === "smb" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          </div>
        )}

        {/* Inspection Loading */}
        {checking && (
          <div className="flex items-center gap-2 rounded-DEFAULT bg-surface-container-low px-3.5 py-2.5 text-[12px] text-outline">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            Checking folder for an existing Restic repository...
          </div>
        )}

        {/* Branch A: Existing Restic Repository Detected */}
        {!checking && inspection && isExisting && (
          <div className="space-y-4 rounded-md border border-primary/25 bg-secondary-container/25 p-4">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-primary">
                  Existing Restic repository detected
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-on-surface-variant">
                  {inspection.suggestedName}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-on-surface-variant">
                Repository password
              </label>
              <div className="relative mt-1">
                <input
                  type={showPw ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter existing repository password..."
                  className="w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest py-2 pl-3 pr-10 font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? "Hide password" : "Show password"}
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
          </div>
        )}

        {/* Branch B: New Repository (Not a Restic Repo) */}
        {!checking && inspection && !isExisting && (
          <div className="space-y-3.5 rounded-md border border-outline-variant/60 bg-surface-container-low/65 p-4">
            <div className="flex items-start gap-2.5">
              <FolderPlus className="mt-0.5 h-4 w-4 shrink-0 text-on-surface-variant" />
              <div>
                <div className="text-[13px] font-semibold text-on-surface">
                  No Restic repository found here — create a new one
                </div>
                <p className="mt-0.5 text-[12px] text-outline">
                  Choose a name and password. BackMine will create a dedicated subfolder for it.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-on-surface-variant">
                Repository name
              </label>
              <input
                type="text"
                required
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                placeholder="BackMine Repository"
                className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
              <p
                className="mt-1.5 truncate rounded-sm bg-surface-container-lowest px-2.5 py-1 font-mono text-[11px] text-on-surface-variant"
                title={previewRepoFolderPath(inspection.resolvedPath, repoName)}
              >
                Will create: {previewRepoFolderPath(inspection.resolvedPath, repoName)}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[12px] font-medium text-on-surface-variant">
                  Encryption password
                </label>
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
              <div className="relative mt-1">
                <input
                  type={showPw ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password for this repository..."
                  className="w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest py-2 pl-3 pr-10 font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? "Hide password" : "Show password"}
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
          </div>
        )}

        {error && (
          <div className="rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
            {error}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
        <div>{leadingFooter}</div>
        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            submitIcon ?? null
          )}
          {submitting
            ? isExisting
              ? "Opening..."
              : "Creating..."
            : !inspection
              ? "Check Folder"
              : isExisting
                ? "Open Repository"
                : "Create Repository"}
        </button>
      </div>
    </form>
  );
}
