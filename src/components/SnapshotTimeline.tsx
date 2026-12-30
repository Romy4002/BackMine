import { useMemo, useState } from "react";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderOpen,
  GitBranch,
  GitCompare,
  History,
  Loader2,
  RotateCcw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { BackupProgress, DetectedWorld, SnapshotSummary } from "../types";
import { formatBytes, formatExactTime, formatRelativeTime, triggerMeta } from "../utils/format";

interface SnapshotTimelineProps {
  world: DetectedWorld;
  snapshots: SnapshotSummary[];
  loadingSnapshots: boolean;
  repoReady: boolean;
  activeBackupProgress: BackupProgress | null;
  isBackingUpThisWorld: boolean;
  onCreateSnapshot: (message: string | null) => Promise<void>;
  onOpenWorldSettings: () => void;
  onOpenRestore: (snapshot: SnapshotSummary) => void;
  onCompare: (snapA: SnapshotSummary, snapB: SnapshotSummary) => void;
  onDeleteSnapshot: (snapshot: SnapshotSummary) => void;
}

export function SnapshotTimeline({
  world,
  snapshots,
  loadingSnapshots,
  repoReady,
  activeBackupProgress,
  isBackingUpThisWorld,
  onCreateSnapshot,
  onOpenWorldSettings,
  onOpenRestore,
  onCompare,
  onDeleteSnapshot,
}: SnapshotTimelineProps) {
  const [commitMsg, setCommitMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showSafetySection, setShowSafetySection] = useState(false);

  const regularSnapshots = useMemo(
    () => snapshots.filter((s) => s.trigger !== "pre_restore"),
    [snapshots],
  );
  const safetySnapshots = useMemo(
    () => snapshots.filter((s) => s.trigger === "pre_restore"),
    [snapshots],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoReady || submitting || isBackingUpThisWorld) return;
    setSubmitting(true);
    try {
      await onCreateSnapshot(commitMsg.trim() ? commitMsg.trim() : null);
      setCommitMsg("");
    } finally {
      setSubmitting(false);
    }
  };

  const pct = activeBackupProgress ? Math.round(activeBackupProgress.percentDone * 100) : 0;

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* World Header */}
      <header className="border-b border-zinc-800/80 bg-zinc-900/30 px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-800 ring-1 ring-zinc-700/80">
              {world.iconDataUri ? (
                <img
                  src={world.iconDataUri}
                  alt={world.levelName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-base font-bold text-zinc-500">
                  MC
                </div>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-zinc-100">
                  {world.levelName}
                </h2>
                <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-300">
                  {world.gameMode}
                </span>
                <span className="rounded-md bg-zinc-800/80 px-2 py-0.5 text-xs text-zinc-400">
                  {world.version}
                </span>
                {world.isLocked && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Playing
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <FolderOpen className="h-3.5 w-3.5 text-zinc-500" />
                  <span className="max-w-md truncate font-mono text-[11px]" title={world.folderPath}>
                    {world.folderPath}
                  </span>
                </span>
                <span>•</span>
                <span>{formatBytes(world.sizeBytes)}</span>
                <span>•</span>
                <span>Last played {formatRelativeTime(world.lastPlayedMs)}</span>
              </div>
            </div>
          </div>

          <button
            onClick={onOpenWorldSettings}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
            Backup & Retention Rules
          </button>
        </div>

        {/* Rule pills summary */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`rounded-md border px-2 py-0.5 ${
              world.config.autoOnClose
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-800 bg-zinc-900 text-zinc-500"
            }`}
          >
            Auto on Close: {world.config.autoOnClose ? "ON" : "OFF"}
          </span>
          <span
            className={`rounded-md border px-2 py-0.5 ${
              world.config.periodicEnabled
                ? "border-violet-500/30 bg-violet-500/10 text-violet-300"
                : "border-zinc-800 bg-zinc-900 text-zinc-500"
            }`}
          >
            Periodic (In-Game):{" "}
            {world.config.periodicEnabled
              ? `Every ${world.config.periodicIntervalMinutes}m${world.config.useVssForPeriodic ? " (VSS)" : ""}`
              : "OFF"}
          </span>
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300">
            Retention:{" "}
            {world.config.keepLast && world.config.keepLast > 0
              ? `Keep last ${world.config.keepLast}`
              : "Keep all"}
          </span>
          <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-300">
            Safety:{" "}
            {!world.config.safetySnapshotBeforeRestore
              ? "OFF"
              : world.config.keepSafetyLast && world.config.keepSafetyLast > 0
                ? `Keep last ${world.config.keepSafetyLast}`
                : "Keep all"}
          </span>
        </div>

        {/* Commit / Manual Snapshot Bar */}
        <form onSubmit={handleCreate} className="mt-4 flex items-center gap-2.5">
          <div className="relative flex-1">
            <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              placeholder="Snapshot message (optional, e.g. Before Ender Dragon fight)..."
              disabled={!repoReady || isBackingUpThisWorld}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500/60 focus:outline-none disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={!repoReady || submitting || isBackingUpThisWorld}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting || isBackingUpThisWorld ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {isBackingUpThisWorld ? "Snapshotting..." : "Take Snapshot"}
          </button>
        </form>

        {/* Live Progress Bar */}
        {isBackingUpThisWorld && (
          <div className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2">
            <div className="flex items-center justify-between text-xs text-sky-300">
              <span>Incremental snapshot in progress (deduplicating changed chunks)...</span>
              <span className="font-mono">{pct}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-200"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </div>
        )}
      </header>

      {/* Snapshot History Timeline */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-zinc-400" />
            <h3 className="text-sm font-semibold text-zinc-200">
              Snapshot History ({regularSnapshots.length})
            </h3>
          </div>
          {loadingSnapshots && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Refreshing...
            </span>
          )}
        </div>

        {!repoReady ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
            <p className="text-sm font-medium text-zinc-300">
              Connect a Local or SMB Repository to start taking snapshots.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Click the gear icon in the left sidebar to configure Restic storage.
            </p>
          </div>
        ) : regularSnapshots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
            <p className="text-sm font-medium text-zinc-300">No snapshots for this world yet</p>
            <p className="mt-1 text-xs text-zinc-500">
              Click "Take Snapshot" above or just play & close Minecraft — BackMine will capture it automatically.
            </p>
          </div>
        ) : (
          <div className="relative space-y-3 pl-5 before:absolute before:bottom-3 before:left-2 before:top-3 before:w-px before:bg-zinc-800">
            {regularSnapshots.map((snap, idx) => {
              const badge = triggerMeta(snap.trigger);
              const prevSnap = regularSnapshots[idx + 1] ?? null;

              return (
                <div
                  key={snap.id}
                  className="group relative rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 transition hover:border-zinc-700 hover:bg-zinc-900/80"
                >
                  {/* Git graph node dot */}
                  <span
                    className={`absolute -left-[17px] top-5 h-3 w-3 rounded-full border-2 border-zinc-950 ${
                      idx === 0 ? "bg-emerald-400" : "bg-zinc-500 group-hover:bg-zinc-300"
                    }`}
                  />

                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                          {snap.shortId}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {snap.vssUsed && (
                          <span
                            title="Captured via crash-consistent Windows VSS snapshot"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300"
                          >
                            <Shield className="h-2.5 w-2.5" />
                            VSS
                          </span>
                        )}
                        {idx === 0 && (
                          <span className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                            Latest
                          </span>
                        )}
                      </div>

                      <p className="mt-1.5 text-sm font-medium text-zinc-100">
                        {snap.message || "Snapshot captured"}
                      </p>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="inline-flex items-center gap-1" title={formatExactTime(snap.time)}>
                          <Clock className="h-3 w-3 text-zinc-500" />
                          {formatRelativeTime(snap.time)} ({formatExactTime(snap.time)})
                        </span>
                        <span>•</span>
                        <span>Host: {snap.hostname || "local"}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {prevSnap && (
                        <button
                          onClick={() => onCompare(prevSnap, snap)}
                          title={`Compare ${prevSnap.shortId} -> ${snap.shortId}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
                        >
                          <GitCompare className="h-3.5 w-3.5" />
                          Diff
                        </button>
                      )}
                      {idx > 0 && (
                        <button
                          onClick={() => onOpenRestore(snap)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-900 transition hover:bg-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Revert
                        </button>
                      )}
                      <button
                        onClick={() => onDeleteSnapshot(snap)}
                        title="Delete this snapshot"
                        className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Separate Safety Snapshots Section */}
        {repoReady && (
          <section className="mt-8 rounded-2xl border border-amber-500/20 bg-amber-500/[0.03]">
            <button
              type="button"
              onClick={() => setShowSafetySection((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-amber-500/[0.05]"
            >
              <div className="flex items-center gap-2.5">
                {showSafetySection ? (
                  <ChevronDown className="h-4 w-4 text-amber-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-amber-400" />
                )}
                <ShieldCheck className="h-4 w-4 text-amber-400" />
                <span className="text-sm font-semibold text-amber-200">
                  Safety Snapshots ({safetySnapshots.length})
                </span>
                <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  {world.config.keepSafetyLast && world.config.keepSafetyLast > 0
                    ? `Max ${world.config.keepSafetyLast}`
                    : "Unlimited"}
                </span>
              </div>
              <span className="text-xs text-zinc-400">
                Pre-restore backups stored separately from regular history
              </span>
            </button>

            {showSafetySection && (
              <div className="border-t border-amber-500/15 p-4">
                {safetySnapshots.length === 0 ? (
                  <p className="py-4 text-center text-xs text-zinc-500">
                    No pre-restore safety snapshots saved for this world.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {safetySnapshots.map((snap, idx) => {
                      const compareTarget =
                        safetySnapshots[idx + 1] ?? regularSnapshots[0] ?? null;

                      return (
                        <div
                          key={snap.id}
                          className="rounded-xl border border-amber-500/20 bg-zinc-950/70 p-3.5 transition hover:border-amber-500/35"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                                  {snap.shortId}
                                </span>
                                <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                                  Safety Backup
                                </span>
                              </div>
                              <p className="mt-1.5 text-sm font-medium text-zinc-100">
                                {snap.message || "Safety backup before revert"}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3 text-zinc-500" />
                                  {formatRelativeTime(snap.time)} ({formatExactTime(snap.time)})
                                </span>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {compareTarget && (
                                <button
                                  onClick={() => onCompare(compareTarget, snap)}
                                  title={`Compare ${compareTarget.shortId} -> ${snap.shortId}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                                >
                                  <GitCompare className="h-3.5 w-3.5" />
                                  Diff
                                </button>
                              )}
                              <button
                                onClick={() => onOpenRestore(snap)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/90 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Revert
                              </button>
                              <button
                                onClick={() => onDeleteSnapshot(snap)}
                                title="Delete this safety snapshot"
                                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
