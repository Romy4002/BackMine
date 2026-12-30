import {
  Box,
  Clock,
  FolderPlus,
  History,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { DetectedWorld, RepoStats, SystemStatusDto } from "../types";
import { formatBytes, shortLauncherName } from "../utils/format";
import { Tooltip } from "./Tooltip";

interface SidebarProps {
  status: SystemStatusDto | null;
  repoStats: RepoStats | null;
  worlds: DetectedWorld[];
  selectedWorldId: string | null;
  scanning: boolean;
  activityCount: number;
  onSelectWorld: (worldId: string) => void;
  onRescan: () => void;
  onAddWorld: () => void;
  onOpenRepoSetup: () => void;
  onOpenWorldSettings: (worldId: string) => void;
  onTogglePause: () => void;
  onOpenLogs: () => void;
  onRestartAsAdmin: () => void;
}

export function Sidebar({
  status,
  repoStats,
  worlds,
  selectedWorldId,
  scanning,
  activityCount,
  onSelectWorld,
  onRescan,
  onAddWorld,
  onOpenRepoSetup,
  onOpenWorldSettings,
  onTogglePause,
  onOpenLogs,
  onRestartAsAdmin,
}: SidebarProps) {
  const repo = status?.activeRepo ?? null;
  const paused = status?.settings.autoBackupsPaused ?? false;
  const anyVssWorldNeedsAdmin =
    !status?.isElevated &&
    worlds.some(
      (w) =>
        w.config.periodicEnabled &&
        w.config.useVssForPeriodic &&
        !w.config.allowNonVssFallback,
    );

  const resticShortVersion = status?.restic.version
    ? status.restic.version.replace(/^restic\s+/i, "").split(" ")[0]
    : null;

  return (
    <aside className="flex h-full w-[296px] shrink-0 flex-col border-r border-outline-variant/45 bg-surface-container-low">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 pb-3 pt-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-DEFAULT bg-primary text-on-primary shadow-sm">
            <Box className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </div>
          <span className="font-display text-[17px] font-semibold tracking-tight text-on-surface">
            BackMine
          </span>
        </div>

        {status?.isElevated ? (
          <Tooltip content="Running as Administrator. Windows VSS is available for crash-consistent live periodic snapshots." side="bottom">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              VSS Ready
            </span>
          </Tooltip>
        ) : (
          <Tooltip content="Restart as Administrator to enable Windows VSS for safe live periodic snapshots." side="bottom">
            <button
              type="button"
              onClick={onRestartAsAdmin}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                anyVssWorldNeedsAdmin
                  ? "bg-warning-container text-warning hover:brightness-95"
                  : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  anyVssWorldNeedsAdmin ? "bg-warning" : "bg-outline"
                }`}
              />
              Admin
            </button>
          </Tooltip>
        )}
      </div>

      {/* Repository Status Card */}
      <div className="px-3.5 pb-3">
        <div className="rounded-md border border-outline-variant/55 bg-surface-container-lowest p-3.5 shadow-[var(--shadow-card)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    !repo
                      ? "bg-outline/60"
                      : status?.repoOnline
                        ? "bg-primary"
                        : "bg-warning"
                  }`}
                />
                <span className="truncate text-[13px] font-semibold text-on-surface">
                  {repo ? repo.name : "No Repository"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-outline">
                {!repo
                  ? "Setup required"
                  : `${repo.locationType === "smb" ? "SMB Share" : "Local Folder"} · ${
                      status?.repoOnline ? "Online" : "Offline"
                    }`}
              </p>
            </div>
            <Tooltip content="Configure Restic, backup destination (Local/SMB), password, and stale lock recovery." side="right">
              <button
                type="button"
                onClick={onOpenRepoSetup}
                aria-label="Repository settings"
                className="rounded-sm p-1.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
          </div>

          {repo && (
            <div
              className="mt-2.5 truncate rounded-sm bg-surface-container-low px-2.5 py-1.5 font-mono text-[11px] text-on-surface-variant"
              title={repo.path}
            >
              {repo.path}
            </div>
          )}

          {repo && (
            <div className="mt-2.5 flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-outline">
                {repoStats ? `${formatBytes(repoStats.totalSize)} stored` : "— stored"}
              </span>
              <span className="font-semibold text-on-surface">
                {repoStats ? `${repoStats.snapshotsCount} snapshots` : "—"}
              </span>
            </div>
          )}
        </div>

        {/* Auto-backups Toggle Row */}
        <Tooltip
          content="Global master switch: pauses or resumes automatic On-Close and Periodic backups across all tracked worlds. Manual snapshots still work."
          side="right"
          className="mt-2.5 block w-full"
        >
          <div className="flex items-center justify-between rounded-md border border-outline-variant/55 bg-surface-container-lowest px-3 py-2.5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-on-surface-variant" />
              <span className="text-[13px] font-medium text-on-surface">
                Auto-backups
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!paused}
              aria-label="Toggle automatic backups"
              data-checked={!paused}
              onClick={onTogglePause}
              className="bm-toggle"
            >
              <span className="bm-toggle-thumb" />
            </button>
          </div>
        </Tooltip>

        {/* Activity Log Row */}
        <Tooltip
          content="View recent backups, restores, skipped runs, and warnings."
          side="right"
          className="mt-2 block w-full"
        >
          <button
            type="button"
            onClick={onOpenLogs}
            className="flex w-full items-center justify-between rounded-md border border-outline-variant/55 bg-surface-container-lowest px-3 py-2.5 text-left shadow-[var(--shadow-card)] transition hover:border-outline-variant hover:bg-surface-bright"
          >
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-on-surface-variant" />
              <span className="text-[13px] font-medium text-on-surface">
                Activity Log
              </span>
            </div>
            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold tabular-nums text-on-surface-variant">
              {activityCount}
            </span>
          </button>
        </Tooltip>
      </div>

      {/* Worlds Section Header */}
      <div className="flex items-center justify-between px-4 pb-2 pt-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-outline">
          Worlds
        </span>
        <div className="flex items-center gap-0.5">
          <Tooltip content="Pick Minecraft worlds to track or add a custom world folder." side="top">
            <button
              type="button"
              onClick={onAddWorld}
              aria-label="Add World"
              className="rounded-sm p-1 text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
          <Tooltip content="Refresh tracked worlds' play status, sizes, and metadata." side="top">
            <button
              type="button"
              onClick={onRescan}
              disabled={scanning}
              aria-label="Refresh tracked worlds"
              className="rounded-sm p-1 text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* World List */}
      <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
        {worlds.length === 0 ? (
          <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-lowest/60 p-4 text-center">
            <p className="text-xs text-on-surface-variant">
              No worlds added yet.
            </p>
            <button
              type="button"
              onClick={onAddWorld}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-DEFAULT bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition hover:bg-primary-container"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Add World
            </button>
          </div>
        ) : (
          worlds.map((world) => {
            const active = world.worldId === selectedWorldId;
            const isBackingUp = status?.activeBackupWorldId === world.worldId;

            return (
              <div
                key={world.worldId}
                role="button"
                tabIndex={0}
                onClick={() => onSelectWorld(world.worldId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectWorld(world.worldId);
                  }
                }}
                className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-DEFAULT px-2.5 py-2 text-left transition ${
                  active
                    ? "border border-outline-variant/65 bg-surface-container-lowest shadow-[var(--shadow-card)]"
                    : "border border-transparent hover:bg-surface-container/80"
                }`}
              >
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-sm bg-surface-container-high ring-1 ring-outline-variant/40">
                  {world.iconDataUri ? (
                    <img
                      src={world.iconDataUri}
                      alt={world.levelName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-outline">
                      MC
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold text-on-surface">
                      {world.levelName}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isBackingUp ? (
                        <span className="text-[11px] font-semibold text-primary">
                          Saving
                        </span>
                      ) : world.isLocked ? (
                        <span
                          title="Playing"
                          className="h-2 w-2 rounded-full bg-info"
                        />
                      ) : null}
                      <Tooltip
                        content={`Backup schedule, VSS, retention limits, and remove options for ${world.levelName}.`}
                        side="right"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenWorldSettings(world.worldId);
                          }}
                          aria-label={`Settings for ${world.levelName}`}
                          className={`rounded-sm p-1 transition hover:bg-surface-container-high hover:text-on-surface ${
                            active ? "text-on-surface-variant" : "text-outline/75"
                          }`}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                  <div className="truncate text-[11px] text-outline">
                    {shortLauncherName(world.launcher)} · {world.version}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between border-t border-outline-variant/45 px-4 py-2.5 text-[11px] text-outline">
        <span className="font-mono tabular-nums">
          {resticShortVersion ? `Restic ${resticShortVersion}` : "Restic missing"}
        </span>
        <span className="font-medium text-on-surface-variant">
          {status?.settings.minimizeToTray ? "Tray Active" : "Tray Off"}
        </span>
      </div>
    </aside>
  );
}
