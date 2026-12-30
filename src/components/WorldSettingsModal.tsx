import { useState } from "react";
import { ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { DetectedWorld, WorldConfig } from "../types";

interface WorldSettingsModalProps {
  world: DetectedWorld;
  isElevated: boolean;
  onClose: () => void;
  onSave: (cfg: WorldConfig) => Promise<void>;
  onPruneNow: () => Promise<void>;
  onRestartAsAdmin: () => Promise<void>;
}

const INTERVAL_PRESETS = [5, 10, 15, 30, 60];

export function WorldSettingsModal({
  world,
  isElevated,
  onClose,
  onSave,
  onPruneNow,
  onRestartAsAdmin,
}: WorldSettingsModalProps) {
  const [form, setForm] = useState<WorldConfig>({ ...world.config });
  const [saving, setSaving] = useState(false);
  const [pruning, setPruning] = useState(false);

  const handleTogglePeriodic = (enabled: boolean) => {
    setForm((prev) => ({
      ...prev,
      periodicEnabled: enabled,
      // When enabling periodic backups while playing, VSS should default ON for crash safety
      useVssForPeriodic: enabled ? true : prev.useVssForPeriodic,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ...form,
        periodicIntervalMinutes: Math.max(1, form.periodicIntervalMinutes || 15),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handlePrune = async () => {
    setPruning(true);
    try {
      await onSave(form);
      await onPruneNow();
    } finally {
      setPruning(false);
    }
  };

  const needsAdminForVss = form.periodicEnabled && form.useVssForPeriodic && !isElevated;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              Backup & Retention Rules — {world.levelName}
            </h3>
            <p className="text-xs text-zinc-400">Configure automatic triggers and snapshot limits</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          {/* Auto on Close */}
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">
                Auto-snapshot when world or game closes
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Watches <code className="text-zinc-300">session.lock</code> and waits 3s after saving & quitting so all chunks are flushed safely.
              </p>
            </div>
            <input
              type="checkbox"
              checked={form.autoOnClose}
              onChange={(e) => setForm({ ...form, autoOnClose: e.target.checked })}
              className="mt-1 h-4 w-4 accent-emerald-500"
            />
          </label>

          {/* Periodic while playing */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  Periodic backups while playing
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Runs only while this world is actively open in Minecraft and modified since the last snapshot.
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.periodicEnabled}
                onChange={(e) => handleTogglePeriodic(e.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-500"
              />
            </label>

            {form.periodicEnabled && (
              <div className="mt-4 space-y-4 border-t border-zinc-800/80 pt-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Backup interval (minutes)
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {INTERVAL_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setForm({ ...form, periodicIntervalMinutes: m })}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          form.periodicIntervalMinutes === m
                            ? "bg-emerald-600 text-white"
                            : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={form.periodicIntervalMinutes}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          periodicIntervalMinutes: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-100"
                    />
                  </div>
                </div>

                {/* VSS Setting */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      {isElevated ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-amber-400" />
                      )}
                      <div>
                        <span className="text-xs font-medium text-zinc-100">
                          Use Windows VSS (crash-consistent live snapshot)
                        </span>
                        <p className="text-[11px] text-zinc-400">
                          Recommended while Minecraft writes chunks. Requires Administrator mode.
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.useVssForPeriodic}
                      onChange={(e) => setForm({ ...form, useVssForPeriodic: e.target.checked })}
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>

                  {needsAdminForVss && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
                      <span className="text-[11px] text-amber-200">
                        BackMine is not running as Administrator, so VSS periodic backups are paused.
                      </span>
                      <button
                        type="button"
                        onClick={onRestartAsAdmin}
                        className="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
                      >
                        Restart as Admin
                      </button>
                    </div>
                  )}

                  {needsAdminForVss && (
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-zinc-400">
                      <input
                        type="checkbox"
                        checked={form.allowNonVssFallback}
                        onChange={(e) =>
                          setForm({ ...form, allowNonVssFallback: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-amber-500"
                      />
                      Allow non-VSS fallback if not Admin (not recommended while actively saving chunks)
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Retention Limit */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  Snapshot Retention (Max Backups to Keep)
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Automatically prune older snapshots for this world and reclaim disk space.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePrune}
                disabled={pruning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
                {pruning ? "Pruning..." : "Prune Now"}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400">
                  Keep last N snapshots (0 = keep all)
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={form.keepLast ?? 0}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setForm({ ...form, keepLast: val === 0 ? null : val });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400">
                  Plus keep daily (optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={form.keepDaily ?? 0}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setForm({ ...form, keepDaily: val === 0 ? null : val });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
                />
              </div>
            </div>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={form.autoPrune}
                onChange={(e) => setForm({ ...form, autoPrune: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
              Auto-prune after each backup
            </label>
          </div>

          {/* Safety snapshots section */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-amber-100">
                  Safety snapshots before reverting
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Automatically snapshots your current world before overwriting it. Kept in a separate <strong className="text-zinc-300">Safety Snapshots</strong> section with its own keep limit.
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.safetySnapshotBeforeRestore}
                onChange={(e) =>
                  setForm({ ...form, safetySnapshotBeforeRestore: e.target.checked })
                }
                className="mt-1 h-4 w-4 accent-amber-500"
              />
            </label>

            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-amber-500/15 pt-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-zinc-400">
                  Max safety snapshots to keep (0 = keep all)
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={form.keepSafetyLast ?? 0}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setForm({ ...form, keepSafetyLast: val === 0 ? null : val });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={form.autoPruneSafety}
                  onChange={(e) => setForm({ ...form, autoPruneSafety: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
                Auto-prune old safety snapshots
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3.5">
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Rules"}
          </button>
        </div>
      </div>
    </div>
  );
}
