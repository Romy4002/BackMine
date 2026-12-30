import { useState } from "react";
import { AlertTriangle, Copy, Loader2, RotateCcw, ShieldCheck, X } from "lucide-react";
import { DetectedWorld, RestoreMode, SnapshotSummary } from "../types";
import { formatExactTime } from "../utils/format";

interface RestoreModalProps {
  world: DetectedWorld;
  snapshot: SnapshotSummary;
  onClose: () => void;
  onConfirmRestore: (mode: RestoreMode) => Promise<void>;
}

export function RestoreModal({
  world,
  snapshot,
  onClose,
  onConfirmRestore,
}: RestoreModalProps) {
  const [mode, setMode] = useState<RestoreMode>(world.isLocked ? "copy" : "overwrite");
  const [restoring, setRestoring] = useState(false);

  const handleConfirm = async () => {
    setRestoring(true);
    try {
      await onConfirmRestore(mode);
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              Revert World to Snapshot {snapshot.shortId}
            </h3>
            <p className="text-xs text-zinc-400">
              {snapshot.message || "Snapshot"} • {formatExactTime(snapshot.time)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5">
          {world.isLocked && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                This world is currently open in Minecraft. Save & quit to the title screen before using in-place overwrite, or restore as a separate copy right now.
              </span>
            </div>
          )}

          {/* Option 1: Overwrite */}
          <label
            className={`block cursor-pointer rounded-xl border p-4 transition ${
              world.isLocked
                ? "cursor-not-allowed border-zinc-800 bg-zinc-950/30 opacity-50"
                : mode === "overwrite"
                  ? "border-emerald-500/60 bg-emerald-500/10"
                  : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="restoreMode"
                disabled={world.isLocked}
                checked={mode === "overwrite"}
                onChange={() => setMode("overwrite")}
                className="mt-1 accent-emerald-500"
              />
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <RotateCcw className="h-4 w-4 text-emerald-400" />
                  Revert In-Place (Replace Current World)
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Replaces <code className="text-zinc-300">{world.folderName}</code> with this snapshot.
                </p>
                {world.config.safetySnapshotBeforeRestore && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    A safety snapshot of your current world will be taken automatically first.
                  </p>
                )}
              </div>
            </div>
          </label>

          {/* Option 2: Separate Copy */}
          <label
            className={`block cursor-pointer rounded-xl border p-4 transition ${
              mode === "copy"
                ? "border-sky-500/60 bg-sky-500/10"
                : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="restoreMode"
                checked={mode === "copy"}
                onChange={() => setMode("copy")}
                className="mt-1 accent-sky-500"
              />
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Copy className="h-4 w-4 text-sky-400" />
                  Restore as a Separate Copy
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Creates a new world folder alongside your current world (with{" "}
                  <code className="text-zinc-300">(Restored)</code> in its Minecraft world name) so both appear in-game.
                </p>
              </div>
            </div>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3.5">
          <button
            onClick={onClose}
            disabled={restoring}
            className="rounded-lg px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={restoring || (mode === "overwrite" && world.isLocked)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {restoring && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {restoring
              ? "Restoring..."
              : mode === "overwrite"
                ? "Revert World"
                : "Restore Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
