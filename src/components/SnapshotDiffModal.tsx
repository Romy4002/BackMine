import { ArrowRight, Info, Loader2, X } from "lucide-react";
import { DiffResult, SnapshotSummary } from "../types";
import { formatBytes } from "../utils/format";

interface SnapshotDiffModalProps {
  snapA: SnapshotSummary;
  snapB: SnapshotSummary;
  diff: DiffResult | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

const MAX_ROWS = 400;

export function SnapshotDiffModal({
  snapA,
  snapB,
  diff,
  loading,
  error,
  onClose,
}: SnapshotDiffModalProps) {
  const totalChanges = diff ? diff.changedFiles || diff.changes.length : 0;
  const shownChanges = diff ? diff.changes.slice(0, MAX_ROWS) : [];
  const hiddenCount = diff ? Math.max(0, totalChanges - shownChanges.length) : 0;

  return (
    <div className="fixed inset-x-0 bottom-0 top-9 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-[780px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div>
            <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
              Snapshot Diff Viewer
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[12px] tabular-nums">
              <span className="rounded-sm bg-surface-container px-2 py-0.5 text-on-surface-variant">
                {snapA.shortId}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-outline" />
              <span className="rounded-sm bg-secondary-container px-2 py-0.5 font-medium text-primary">
                {snapB.shortId}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-[13px] text-outline">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
              Calculating Restic snapshot diff...
            </div>
          ) : error ? (
            <div className="rounded-md bg-error-container px-4 py-3 text-[13px] font-medium text-on-error-container">
              {error}
            </div>
          ) : diff ? (
            <div className="space-y-4">
              {/* 4-column Stats Summary */}
              <div className="grid grid-cols-2 gap-4 rounded-md border border-outline-variant/55 bg-surface-container-low px-5 py-4 sm:grid-cols-4">
                <div>
                  <div className="text-[12px] text-outline">Changed Files</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-on-surface">
                    {totalChanges} {totalChanges === 1 ? "file" : "files"}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-outline">New Blob Size</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-primary">
                    +{formatBytes(diff.addedBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-outline">Replaced Blob Size</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-on-surface">
                    {formatBytes(diff.removedBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-outline">Net Size Change</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-on-surface">
                    {diff.addedBytes >= diff.removedBytes ? "+" : "-"}
                    {formatBytes(Math.abs(diff.addedBytes - diff.removedBytes))}
                  </div>
                </div>
              </div>

              {/* Info Note */}
              <div className="flex items-start gap-2.5 rounded-md bg-info-container px-4 py-3 text-[12px] leading-relaxed text-on-info-container">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                <span>
                  Modified Minecraft region files (<code className="font-mono">.mca</code>) rewrite internal chunk headers, which can show matching new and replaced blob sizes even for small in-world edits or standing still.
                </span>
              </div>

              {/* Changed Paths Table */}
              <div className="overflow-hidden rounded-md border border-outline-variant/55 bg-surface-container-lowest">
                <div className="flex items-center justify-between border-b border-outline-variant/45 bg-surface-container-low/70 px-4 py-2.5 text-[12px]">
                  <span className="font-semibold text-on-surface-variant">
                    Changed Paths
                  </span>
                  <span className="tabular-nums text-outline">
                    Showing {shownChanges.length} of {totalChanges}
                  </span>
                </div>

                {shownChanges.length === 0 ? (
                  <p className="px-4 py-10 text-center text-[13px] text-outline">
                    No file changes detected between these two snapshots.
                  </p>
                ) : (
                  <div className="divide-y divide-outline-variant/40">
                    {shownChanges.map((c, i) => {
                      const badgeStyle = c.action.includes("+")
                        ? "bg-secondary-container text-primary"
                        : c.action.includes("-")
                          ? "bg-error-container text-error"
                          : c.action.includes("M")
                            ? "bg-info-container text-info"
                            : "bg-warning-container text-warning";

                      return (
                        <div
                          key={`${c.path}-${i}`}
                          className="flex items-center gap-3 px-4 py-2.5 text-[12px]"
                        >
                          <span
                            className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-sm px-1 font-mono text-[11px] font-semibold ${badgeStyle}`}
                          >
                            {c.action}
                          </span>
                          <span
                            className="truncate font-mono text-on-surface"
                            title={c.path}
                          >
                            {c.path}
                          </span>
                        </div>
                      );
                    })}
                    {hiddenCount > 0 && (
                      <div className="bg-surface-container-low/70 px-4 py-2.5 text-center text-[12px] text-outline">
                        +{hiddenCount} additional file(s) truncated for readability
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
