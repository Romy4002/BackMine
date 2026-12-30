import { useState } from "react";
import { ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { DetectedWorld, WorldConfig } from "../types";
import { Tooltip } from "./Tooltip";

interface WorldSettingsModalProps {
  world: DetectedWorld;
  isElevated: boolean;
  autoElevateTaskRegistered: boolean;
  rememberAdminForVss: boolean;
  onClose: () => void;
  onSave: (cfg: WorldConfig) => Promise<void>;
  onPruneNow: () => Promise<void>;
  onEnableRememberedAdmin: () => Promise<void>;
  onDisableRememberedAdmin: () => Promise<void>;
  onRemoveWorld: () => Promise<void>;
}

const INTERVAL_PRESETS = [5, 10, 15, 30, 60];

export function WorldSettingsModal({
  world,
  isElevated,
  autoElevateTaskRegistered,
  rememberAdminForVss,
  onClose,
  onSave,
  onPruneNow,
  onEnableRememberedAdmin,
  onDisableRememberedAdmin,
  onRemoveWorld,
}: WorldSettingsModalProps) {
  const [form, setForm] = useState<WorldConfig>({
    ...world.config,
    useVssForPeriodic: true,
    periodicEnabled: isElevated ? world.config.periodicEnabled : false,
  });
  const [saving, setSaving] = useState(false);
  const [pruning, setPruning] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  const handleTogglePeriodic = () => {
    if (!isElevated) return;
    setForm((prev) => ({
      ...prev,
      periodicEnabled: !prev.periodicEnabled,
      useVssForPeriodic: true,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ...form,
        useVssForPeriodic: true,
        periodicEnabled: isElevated ? form.periodicEnabled : false,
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
      await onSave({
        ...form,
        useVssForPeriodic: true,
        periodicEnabled: isElevated ? form.periodicEnabled : false,
      });
      await onPruneNow();
    } finally {
      setPruning(false);
    }
  };

  const isRemembered = rememberAdminForVss && autoElevateTaskRegistered;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-[680px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-sm bg-surface-container-high ring-1 ring-outline-variant/40">
              {world.iconDataUri ? (
                <img
                  src={world.iconDataUri}
                  alt={world.levelName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-outline">
                  MC
                </div>
              )}
            </div>
            <div>
              <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
                World Backup & Retention Rules
              </h3>
              <p className="mt-0.5 text-[12px] text-outline">
                {world.levelName} · {world.launcher} ({world.version})
              </p>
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
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* Auto-snapshot on close */}
          <div className="flex items-center justify-between gap-4 rounded-md border border-outline-variant/55 bg-surface-container-low px-4 py-3.5">
            <div>
              <div className="text-[14px] font-semibold text-on-surface">
                Auto-snapshot on game close
              </div>
              <p className="mt-0.5 text-[12px] text-outline">
                Automatically creates a snapshot when you exit this world or close Minecraft.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.autoOnClose}
              data-checked={form.autoOnClose}
              onClick={() => setForm({ ...form, autoOnClose: !form.autoOnClose })}
              className="bm-toggle"
            >
              <span className="bm-toggle-thumb" />
            </button>
          </div>

          {/* Periodic backups while playing */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-on-surface">
                  Periodic backups while playing
                </div>
                <p className="mt-0.5 text-[12px] text-outline">
                  Capture regular checkpoints during active play sessions. Requires Windows VSS (Administrator access).
                </p>
              </div>
              <Tooltip
                content={
                  isElevated
                    ? "Creates crash-consistent checkpoints while you play using Windows VSS."
                    : "Enable Windows VSS Admin access below to turn on periodic backups."
                }
                side="left"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.periodicEnabled}
                  aria-label="Toggle periodic backups while playing"
                  disabled={!isElevated}
                  data-checked={form.periodicEnabled}
                  onClick={handleTogglePeriodic}
                  className="bm-toggle"
                >
                  <span className="bm-toggle-thumb" />
                </button>
              </Tooltip>
            </div>

            {!isElevated ? (
              <div className="rounded-md bg-warning-container p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-[12px] text-on-warning-container">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div>
                      <div className="font-semibold">
                        Windows VSS (Admin) required for periodic backups
                      </div>
                      <p className="mt-0.5 opacity-90">
                        Accept one UAC prompt to set up BackMine so future launches stay VSS-ready without asking again.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={adminBusy}
                    onClick={async () => {
                      setAdminBusy(true);
                      try {
                        await onEnableRememberedAdmin();
                      } finally {
                        setAdminBusy(false);
                      }
                    }}
                    className="shrink-0 rounded-DEFAULT bg-warning px-3 py-1.5 text-[12px] font-semibold text-on-warning transition hover:brightness-95 disabled:opacity-50"
                  >
                    {adminBusy ? "Setting up..." : "Enable VSS & Remember"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-outline-variant/55 bg-surface-container-low px-4 py-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-primary">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Windows VSS active
                    {isRemembered
                      ? " · Remembered (no future UAC prompts)"
                      : ""}
                  </span>
                </div>
                {isRemembered ? (
                  <Tooltip content="Removes the saved elevated launcher task so BackMine starts normally next time." side="left">
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={async () => {
                        setAdminBusy(true);
                        try {
                          await onDisableRememberedAdmin();
                        } finally {
                          setAdminBusy(false);
                        }
                      }}
                      className="text-[12px] font-medium text-outline hover:text-on-surface disabled:opacity-50"
                    >
                      Forget Admin
                    </button>
                  </Tooltip>
                ) : (
                  <Tooltip content="Saves a Windows Task Scheduler launcher so BackMine skips the UAC prompt on future opens." side="left">
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={async () => {
                        setAdminBusy(true);
                        try {
                          await onEnableRememberedAdmin();
                        } finally {
                          setAdminBusy(false);
                        }
                      }}
                      className="text-[12px] font-semibold text-primary hover:text-primary-container disabled:opacity-50"
                    >
                      {adminBusy ? "Saving..." : "Remember (Skip Future UAC)"}
                    </button>
                  </Tooltip>
                )}
              </div>
            )}

            {isElevated && form.periodicEnabled && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[12px] font-medium text-on-surface-variant">
                    Interval
                  </span>
                  {INTERVAL_PRESETS.map((m) => {
                    const selected = form.periodicIntervalMinutes === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, periodicIntervalMinutes: m })
                        }
                        className={`rounded-DEFAULT border px-3 py-1.5 text-[12px] font-medium tabular-nums transition ${
                          selected
                            ? "border-primary/40 bg-secondary-container text-primary"
                            : "border-outline-variant/65 bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low"
                        }`}
                      >
                        {m}m
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={form.periodicIntervalMinutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        periodicIntervalMinutes: Math.max(
                          1,
                          Number(e.target.value) || 1,
                        ),
                      })
                    }
                    className="w-20 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 py-1.5 text-center font-mono text-[13px] tabular-nums text-on-surface focus:border-primary focus:outline-none"
                  />
                  <span className="text-[12px] text-outline">min</span>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-outline-variant/45 pt-5">
            {/* Regular Snapshot Retention */}
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-[14px] font-semibold text-on-surface">
                Regular Snapshot Retention
              </h4>
              <Tooltip
                content="Applies your regular and safety retention limits right now and deletes expired snapshots to reclaim disk space."
                side="left"
              >
                <button
                  type="button"
                  onClick={handlePrune}
                  disabled={pruning}
                  className="inline-flex items-center gap-1.5 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-1.5 text-[12px] font-medium text-on-surface transition hover:bg-surface-container disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5 text-on-surface-variant" />
                  {pruning ? "Pruning..." : "Prune Now"}
                </button>
              </Tooltip>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-on-surface-variant">
                  Keep last N snapshots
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
                  className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 font-mono text-[13px] tabular-nums text-on-surface focus:border-primary focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-outline">Enter 0 to keep all snapshots</p>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-on-surface-variant">
                  Keep daily snapshots (optional)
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
                  className="mt-1 w-full rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3 py-2 font-mono text-[13px] tabular-nums text-on-surface focus:border-primary focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-outline">One snapshot retained per day</p>
              </div>
            </div>

            <Tooltip
              content="Automatically removes expired regular snapshots right after each new backup completes."
              side="top"
              className="mt-3 inline-flex"
            >
              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={form.autoPrune}
                  onChange={(e) => setForm({ ...form, autoPrune: e.target.checked })}
                  className="bm-check"
                />
                Auto-prune older snapshots after each backup
              </label>
            </Tooltip>
          </div>

          <div className="border-t border-outline-variant/45 pt-5">
            {/* Safety Snapshots */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-on-surface">
                  Safety Snapshots
                </div>
                <p className="mt-0.5 text-[12px] text-outline">
                  Create a pre-restore safety snapshot before reverting this world.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.safetySnapshotBeforeRestore}
                data-checked={form.safetySnapshotBeforeRestore}
                onClick={() =>
                  setForm({
                    ...form,
                    safetySnapshotBeforeRestore: !form.safetySnapshotBeforeRestore,
                  })
                }
                className="bm-toggle"
              >
                <span className="bm-toggle-thumb" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="text-[12px] font-medium text-on-surface-variant">
                  Max safety snapshots to keep
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={form.keepSafetyLast ?? 0}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setForm({ ...form, keepSafetyLast: val === 0 ? null : val });
                  }}
                  className="w-20 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-2.5 py-1.5 text-center font-mono text-[13px] tabular-nums text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <Tooltip
                content="Automatically deletes the oldest Pre-Revert safety snapshots whenever a new safety snapshot exceeds this limit."
                side="top"
              >
                <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-on-surface-variant">
                  <input
                    type="checkbox"
                    checked={form.autoPruneSafety}
                    onChange={(e) =>
                      setForm({ ...form, autoPruneSafety: e.target.checked })
                    }
                    className="bm-check"
                  />
                  Auto-prune old safety snapshots
                </label>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
          <div className="flex items-center gap-2">
            {confirmRemove ? (
              <>
                <span className="text-[12px] text-on-surface-variant">
                  Untrack this world?
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setRemoving(true);
                    try {
                      await onRemoveWorld();
                      onClose();
                    } finally {
                      setRemoving(false);
                    }
                  }}
                  disabled={removing}
                  className="rounded-DEFAULT bg-error px-3 py-1.5 text-[12px] font-semibold text-on-error transition hover:brightness-95 disabled:opacity-50"
                >
                  {removing ? "Removing..." : "Confirm Remove"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(false)}
                  className="text-[12px] font-medium text-outline hover:text-on-surface"
                >
                  Cancel
                </button>
              </>
            ) : (
              <Tooltip
                content="Stops tracking this world in BackMine. Your Minecraft world folder and existing Restic snapshots stay intact."
                side="top"
              >
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  className="text-[12px] font-medium text-error transition hover:underline"
                >
                  Remove from BackMine
                </button>
              </Tooltip>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-DEFAULT bg-primary px-4 py-2 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Rules"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
