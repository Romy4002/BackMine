import { useState } from "react";
import { AlertTriangle, History, Loader2, X } from "lucide-react";
import { DetectedWorld, RestoreMode, SnapshotSummary } from "../types";
import {
  formatRelativeTime,
  formatShortDateTime,
  triggerMeta,
} from "../utils/format";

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
  const [mode, setMode] = useState<RestoreMode>(
    world.isLocked ? "copy" : "overwrite",
  );
  const [restoring, setRestoring] = useState(false);

  const badge = triggerMeta(snapshot.trigger);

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
    <div className="fixed inset-x-0 bottom-0 top-9 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[540px] overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div>
            <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
              Revert or Restore World
            </h3>
            <p className="mt-0.5 text-[12px] text-outline">
              {world.levelName} · {world.launcher}
            </p>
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
        <div className="space-y-4 px-6 py-5">
          {/* Snapshot Summary Card */}
          <div className="rounded-md border border-outline-variant/55 bg-surface-container-low p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px] font-medium tabular-nums text-on-surface">
                {snapshot.shortId}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="mt-1.5 text-[14px] font-medium text-on-surface">
              {snapshot.message || "Snapshot captured"}
            </p>
            <p className="mt-0.5 text-[12px] text-outline tabular-nums">
              {formatRelativeTime(snapshot.time)} · {formatShortDateTime(snapshot.time)} ·{" "}
              {snapshot.hostname || "local"}
            </p>
          </div>

          {/* Playing Warning Banner */}
          {world.isLocked && (
            <div className="flex items-start gap-2.5 rounded-md bg-warning-container px-4 py-3 text-on-warning-container">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="text-[12px] leading-relaxed">
                <div className="font-semibold">World is currently open in Minecraft</div>
                <p className="mt-0.5 opacity-90">
                  In-place revert is locked while Playing. Exit the world to revert in place, or restore as a separate copy now.
                </p>
              </div>
            </div>
          )}

          {/* Mode Selection */}
          <div>
            <div className="mb-2 text-[12px] font-medium text-on-surface-variant">
              Choose restore mode
            </div>

            <div className="space-y-2.5">
              {/* Revert In-Place */}
              <label
                className={`flex items-start gap-3 rounded-md border p-3.5 transition ${
                  world.isLocked
                    ? "cursor-not-allowed border-outline-variant/45 bg-surface-container-low/60 opacity-60"
                    : mode === "overwrite"
                      ? "cursor-pointer border-primary bg-secondary-container/25"
                      : "cursor-pointer border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container-low/50"
                }`}
              >
                <input
                  type="radio"
                  name="restoreMode"
                  disabled={world.isLocked}
                  checked={mode === "overwrite"}
                  onChange={() => setMode("overwrite")}
                  className="mt-1 h-4 w-4 accent-[#005232]"
                />
                <div>
                  <div className="text-[13px] font-semibold text-on-surface">
                    Revert In-Place
                  </div>
                  <p className="mt-0.5 text-[12px] text-outline">
                    Replaces the current world folder.{" "}
                    {world.config.safetySnapshotBeforeRestore
                      ? "A pre-revert safety snapshot will be created automatically first."
                      : "Pre-revert safety snapshots are currently disabled in World Rules."}
                  </p>
                </div>
              </label>

              {/* Restore as Copy */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-md border p-3.5 transition ${
                  mode === "copy"
                    ? "border-primary bg-secondary-container/25"
                    : "border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container-low/50"
                }`}
              >
                <input
                  type="radio"
                  name="restoreMode"
                  checked={mode === "copy"}
                  onChange={() => setMode("copy")}
                  className="mt-1 h-4 w-4 accent-[#005232]"
                />
                <div>
                  <div className="text-[13px] font-semibold text-on-surface">
                    Restore as a Separate Copy
                  </div>
                  <p className="mt-0.5 text-[12px] text-outline">
                    Creates a new world folder alongside the original (
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {world.folderName} (Restored)
                    </span>
                    ). Safe while playing.
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={restoring}
            className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={restoring || (mode === "overwrite" && world.isLocked)}
            className="inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
          >
            {restoring ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <History className="h-4 w-4" />
            )}
            {restoring
              ? "Restoring..."
              : mode === "overwrite"
                ? "Revert World"
                : "Restore as Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
