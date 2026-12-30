import { X } from "lucide-react";
import { ActivityEntry } from "../types";
import { formatClockTime } from "../utils/format";
import { Tooltip } from "./Tooltip";

interface ActivityLogDrawerProps {
  entries: ActivityEntry[];
  onClose: () => void;
  onClear: () => void;
}

export function ActivityLogDrawer({
  entries,
  onClose,
  onClear,
}: ActivityLogDrawerProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 top-9 z-50 flex justify-end bg-on-surface/20 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-[420px] flex-col border-l border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div>
            <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
              Activity Log
            </h3>
            <p className="mt-0.5 text-[12px] text-outline">
              Background backups, restores, and pruning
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

        {/* Entries */}
        <div className="flex-1 overflow-y-auto">
          {entries.length === 0 ? (
            <div className="px-6 py-16 text-center text-[13px] text-outline">
              No activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/45">
              {entries.map((entry) => {
                const dotColor =
                  entry.level === "success"
                    ? "bg-primary"
                    : entry.level === "warning"
                      ? "bg-warning"
                      : entry.level === "error"
                        ? "bg-error"
                        : "bg-info";

                return (
                  <div key={entry.id} className="flex items-start gap-3 px-6 py-4">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[13px] font-semibold text-on-surface">
                          {entry.title}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-outline">
                          {formatClockTime(entry.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 break-words text-[12px] leading-relaxed text-on-surface-variant">
                        {entry.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-outline-variant/45 bg-surface-container-low px-6 py-3.5 text-[12px]">
          <span className="tabular-nums text-outline">
            {entries.length} {entries.length === 1 ? "event" : "events"}
          </span>
          <Tooltip content="Clears all events from this session's activity log view." side="top">
            <button
              type="button"
              onClick={onClear}
              disabled={entries.length === 0}
              className="font-medium text-on-surface transition hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear Log
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
