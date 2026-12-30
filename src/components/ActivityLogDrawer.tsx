import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { ActivityEntry } from "../types";
import { formatExactTime } from "../utils/format";

interface ActivityLogDrawerProps {
  entries: ActivityEntry[];
  onClose: () => void;
}

export function ActivityLogDrawer({ entries, onClose }: ActivityLogDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Activity Log</h3>
            <p className="text-xs text-zinc-400">Background snapshots, restores, and alerts</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {entries.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-500">No activity recorded yet.</p>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  {entry.level === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : entry.level === "warning" ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  ) : entry.level === "error" ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-zinc-100">{entry.title}</div>
                    <div className="mt-0.5 break-words text-zinc-400">{entry.detail}</div>
                    <div className="mt-1 text-[10px] text-zinc-500">
                      {formatExactTime(entry.timestamp)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
