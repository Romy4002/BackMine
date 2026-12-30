import { useMemo, useState } from "react";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  FilePenLine,
  Loader2,
  RefreshCw,
  Shield,
} from "lucide-react";
import { BackupProgress, DetectedWorld, SnapshotSummary } from "../types";
import {
  formatBytes,
  formatExactTime,
  formatRelativeTime,
  formatShortDateTime,
  triggerMeta,
} from "../utils/format";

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

  const pct = activeBackupProgress
    ? Math.round(activeBackupProgress.percentDone * 100)
    : 0;

  const regularRetentionText = useMemo(() => {
    const parts: string[] = [];
    if (world.config.keepLast && world.config.keepLast > 0) {
      parts.push(`Last ${world.config.keepLast}`);
    }
    if (world.config.keepDaily && world.config.keepDaily > 0) {
      parts.push(`${world.config.keepDaily} daily`);
    }
    return parts.length > 0 ? parts.join(" · ") : "Keep all";
  }, [world.config.keepLast, world.config.keepDaily]);

  const safetyRetentionText = !world.config.safetySnapshotBeforeRestore
    ? "Disabled"
    : world.config.keepSafetyLast && world.config.keepSafetyLast > 0
      ? `Max ${world.config.keepSafetyLast}`
      : "Unlimited";

  const latestSyncedText = regularSnapshots[0]
    ? `Synced ${formatRelativeTime(regularSnapshots[0].time)}`
    : "No snapshots yet";

  return (
    <div className="flex h-full flex-1 flex-col overflow-y-auto bg-surface">
      <div className="mx-auto w-full max-w-[1040px] px-8 py-6">
        {/* World Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-surface-container-high ring-1 ring-outline-variant/50 shadow-[var(--shadow-card)]">
              {world.iconDataUri ? (
                <img
                  src={world.iconDataUri}
                  alt={world.levelName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-outline">
                  MC
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-[26px] font-semibold leading-8 tracking-[-0.02em] text-on-surface">
                  {world.levelName}
                </h1>
                {world.isLocked && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-info-container px-2.5 py-0.5 text-[12px] font-medium text-info">
                    <span className="h-1.5 w-1.5 rounded-full bg-info" />
                    Playing
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-outline tabular-nums">
                <span>
                  {world.gameMode} · {world.version}
                </span>
                <span>·</span>
                <span>{formatBytes(world.sizeBytes)}</span>
                <span>·</span>
                <span>Last played {formatRelativeTime(world.lastPlayedMs)}</span>
              </div>

              <div
                className="mt-1 max-w-2xl truncate font-mono text-[12px] text-on-surface-variant"
                title={world.folderPath}
              >
                {world.folderPath}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenWorldSettings}
            className="inline-flex shrink-0 items-center gap-2 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3.5 py-2 text-[13px] font-medium text-on-surface shadow-[var(--shadow-card)] transition hover:bg-surface-container-low"
          >
            <Shield className="h-4 w-4 text-on-surface-variant" />
            Backup & Retention Rules
          </button>
        </header>

        {/* 4-Column Rules Summary Card */}
        <section className="mt-5 grid grid-cols-2 divide-y divide-outline-variant/40 rounded-md border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-card)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5">
            <div className="text-[12px] text-outline">Auto on Close</div>
            <div className="mt-0.5 text-[13px] font-semibold text-on-surface">
              {world.config.autoOnClose ? "Enabled" : "Disabled"}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[12px] text-outline">Periodic In-Game</div>
            <div className="mt-0.5 text-[13px] font-semibold text-on-surface tabular-nums">
              {world.config.periodicEnabled
                ? `Every ${world.config.periodicIntervalMinutes}m${
                    world.config.useVssForPeriodic ? " · VSS" : ""
                  }`
                : "Off"}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[12px] text-outline">Regular Retention</div>
            <div className="mt-0.5 text-[13px] font-semibold text-on-surface tabular-nums">
              {regularRetentionText}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[12px] text-outline">Safety Limit</div>
            <div className="mt-0.5 text-[13px] font-semibold text-on-surface tabular-nums">
              {safetyRetentionText}
            </div>
          </div>
        </section>

        {/* Manual Snapshot Bar */}
        <form
          onSubmit={handleCreate}
          className="mt-5 rounded-md border border-outline-variant/55 bg-surface-container-lowest p-3 shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <FilePenLine className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <input
                type="text"
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
                placeholder="Optional snapshot note (e.g. Before Ender Dragon fight)"
                disabled={!repoReady || isBackingUpThisWorld}
                className="w-full rounded-DEFAULT border border-outline-variant/65 bg-surface-container-low py-2.5 pl-9 pr-3 text-[13px] text-on-surface placeholder-outline transition focus:border-primary focus:bg-surface-container-lowest focus:outline-none disabled:opacity-50"
              />
            </div>

            <button
              type="submit"
              disabled={!repoReady || submitting || isBackingUpThisWorld}
              className="inline-flex shrink-0 items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting || isBackingUpThisWorld ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {isBackingUpThisWorld ? "Snapshotting..." : "Take Snapshot"}
            </button>
          </div>

          {isBackingUpThisWorld && (
            <div className="mt-3 border-t border-outline-variant/40 pt-2.5">
              <div className="flex items-center justify-between text-[12px] text-on-surface-variant">
                <span>Creating incremental snapshot (deduplicating changed chunks)...</span>
                <span className="font-mono font-medium tabular-nums text-primary">{pct}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200"
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          )}
        </form>

        {/* Snapshot History Section */}
        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[19px] font-semibold tracking-tight text-on-surface">
                Snapshot History
              </h2>
              <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[12px] font-semibold tabular-nums text-on-surface-variant">
                {regularSnapshots.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[12px] font-medium text-on-surface-variant tabular-nums">
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loadingSnapshots ? "animate-spin text-primary" : "text-primary"
                }`}
              />
              <span>{loadingSnapshots ? "Refreshing..." : latestSyncedText}</span>
            </div>
          </div>

          {!repoReady ? (
            <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-lowest p-10 text-center">
              <p className="text-[14px] font-medium text-on-surface">
                Connect a Local or SMB repository to start taking snapshots.
              </p>
              <p className="mt-1 text-[12px] text-outline">
                Open Repository Setup from the sliders icon in the sidebar.
              </p>
            </div>
          ) : regularSnapshots.length === 0 ? (
            <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-lowest p-10 text-center">
              <p className="text-[14px] font-medium text-on-surface">
                No snapshots for this world yet
              </p>
              <p className="mt-1 text-[12px] text-outline">
                Take a manual snapshot above or play and close Minecraft to capture one automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/45 overflow-hidden rounded-md border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-card)]">
              {regularSnapshots.map((snap, idx) => {
                const badge = triggerMeta(snap.trigger);
                const prevSnap = regularSnapshots[idx + 1] ?? null;

                return (
                  <div
                    key={snap.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-surface-container-low/45"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-medium text-on-surface tabular-nums">
                          {snap.shortId}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {snap.vssUsed && (
                          <span
                            title="Captured via Windows Volume Shadow Copy (VSS)"
                            className="rounded-full bg-info-container px-2 py-0.5 text-[11px] font-semibold text-info"
                          >
                            VSS
                          </span>
                        )}
                        {idx === 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-secondary-container px-2 py-0.5 text-[11px] font-semibold text-primary">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                            Latest
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-[14px] font-medium text-on-surface">
                        {snap.message || "Snapshot captured"}
                      </p>

                      <p
                        className="mt-0.5 text-[12px] text-outline tabular-nums"
                        title={formatExactTime(snap.time)}
                      >
                        {formatRelativeTime(snap.time)} · {formatShortDateTime(snap.time)} ·{" "}
                        {snap.hostname || "local"}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-[13px] font-medium">
                      {prevSnap && (
                        <button
                          type="button"
                          onClick={() => onCompare(prevSnap, snap)}
                          title={`Compare ${prevSnap.shortId} → ${snap.shortId}`}
                          className="text-on-surface-variant transition hover:text-on-surface"
                        >
                          Diff
                        </button>
                      )}
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenRestore(snap)}
                          className="font-semibold text-primary transition hover:text-primary-container"
                        >
                          Revert
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap)}
                        className="text-error transition hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Safety Snapshots Section (Separate Collapsible) */}
        {repoReady && (
          <section className="mt-7 pb-6">
            <button
              type="button"
              onClick={() => setShowSafetySection((v) => !v)}
              className="flex w-full items-center justify-between py-2 text-left"
            >
              <div className="flex items-center gap-2">
                {showSafetySection ? (
                  <ChevronDown className="h-4 w-4 text-on-surface-variant" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-on-surface-variant" />
                )}
                <h2 className="font-display text-[19px] font-semibold tracking-tight text-on-surface">
                  Safety Snapshots
                </h2>
                <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[12px] font-semibold tabular-nums text-on-surface-variant">
                  {safetySnapshots.length}
                </span>
              </div>
              <span className="text-[12px] font-medium tabular-nums text-on-surface-variant">
                {world.config.keepSafetyLast && world.config.keepSafetyLast > 0
                  ? `Max ${world.config.keepSafetyLast}`
                  : "Unlimited"}
              </span>
            </button>

            {showSafetySection && (
              <div className="mt-2 overflow-hidden rounded-md border border-outline-variant/55 bg-surface-container-low/75 shadow-[var(--shadow-card)]">
                {safetySnapshots.length === 0 ? (
                  <p className="px-5 py-6 text-center text-[13px] text-outline">
                    No pre-restore safety snapshots saved for this world.
                  </p>
                ) : (
                  <div className="divide-y divide-outline-variant/45">
                    {safetySnapshots.map((snap, idx) => {
                      const compareTarget =
                        safetySnapshots[idx + 1] ?? regularSnapshots[0] ?? null;

                      return (
                        <div
                          key={snap.id}
                          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-surface-container-lowest/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[12px] font-medium text-on-surface tabular-nums">
                                {snap.shortId}
                              </span>
                              <span className="rounded-full bg-warning-container px-2 py-0.5 text-[11px] font-semibold text-warning">
                                Pre-Revert
                              </span>
                            </div>

                            <p className="mt-1 text-[14px] font-medium text-on-surface">
                              {snap.message || "Safety backup before restoring"}
                            </p>

                            <p
                              className="mt-0.5 text-[12px] text-outline tabular-nums"
                              title={formatExactTime(snap.time)}
                            >
                              {formatRelativeTime(snap.time)} · {formatShortDateTime(snap.time)}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-4 text-[13px] font-medium">
                            {compareTarget && (
                              <button
                                type="button"
                                onClick={() => onCompare(compareTarget, snap)}
                                title={`Compare ${compareTarget.shortId} → ${snap.shortId}`}
                                className="text-on-surface-variant transition hover:text-on-surface"
                              >
                                Diff
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenRestore(snap)}
                              className="font-semibold text-primary transition hover:text-primary-container"
                            >
                              Revert
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSnapshot(snap)}
                              className="text-error transition hover:underline"
                            >
                              Delete
                            </button>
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
