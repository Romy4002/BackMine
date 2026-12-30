import { GitCompare, Loader2, X } from "lucide-react";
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

export function SnapshotDiffModal({
  snapA,
  snapB,
  diff,
  loading,
  error,
  onClose,
}: SnapshotDiffModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Changes: {snapA.shortId} → {snapB.shortId}
              </h3>
              <p className="text-xs text-zinc-400">
                Comparing modified, added, and removed world files
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-zinc-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Calculating Restic snapshot diff...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
              {error}
            </div>
          ) : diff ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-zinc-800 px-2.5 py-1 text-zinc-300">
                  {diff.changedFiles || diff.changes.length} file changes
                </span>
                <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                  +{formatBytes(diff.addedBytes)} new blobs
                </span>
                <span className="rounded-md bg-red-500/10 px-2.5 py-1 text-red-300">
                  -{formatBytes(diff.removedBytes)} replaced blobs
                </span>
                <span className="rounded-md bg-zinc-800/70 px-2.5 py-1 text-zinc-400">
                  Net: {diff.addedBytes >= diff.removedBytes ? "+" : "-"}
                  {formatBytes(Math.abs(diff.addedBytes - diff.removedBytes))}
                </span>
              </div>

              <p className="mb-3 text-[11px] text-zinc-400">
                Note: Minecraft re-saves compressed <code className="text-zinc-300">.mca</code> chunks and <code className="text-zinc-300">level.dat</code> even when standing still, which can show equal added/replaced blob sizes in Restic diff while the net world size barely changes.
              </p>

              {diff.changes.length === 0 ? (
                <p className="py-8 text-center text-xs text-zinc-400">
                  No file changes detected between these two snapshots.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs">
                  {diff.changes.slice(0, 400).map((c, i) => (
                    <div key={`${c.path}-${i}`} className="flex items-center gap-3 px-3 py-1.5">
                      <span
                        className={`w-6 shrink-0 text-center font-bold ${
                          c.action.includes("+")
                            ? "text-emerald-400"
                            : c.action.includes("-")
                              ? "text-red-400"
                              : c.action.includes("M")
                                ? "text-amber-400"
                                : "text-sky-400"
                        }`}
                      >
                        {c.action}
                      </span>
                      <span className="truncate text-zinc-300" title={c.path}>
                        {c.path}
                      </span>
                    </div>
                  ))}
                  {diff.changes.length > 400 && (
                    <div className="px-3 py-2 text-center text-zinc-500">
                      Showing first 400 of {diff.changes.length} changes
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
