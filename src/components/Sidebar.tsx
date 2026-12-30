import {
  FolderPlus,
  HardDrive,
  Network,
  Pause,
  Play,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { DetectedWorld, RepoStats, SystemStatusDto } from "../types";
import { formatBytes } from "../utils/format";

interface SidebarProps {
  status: SystemStatusDto | null;
  repoStats: RepoStats | null;
  worlds: DetectedWorld[];
  selectedWorldId: string | null;
  scanning: boolean;
  onSelectWorld: (worldId: string) => void;
  onRescan: () => void;
  onAddCustomWorld: () => void;
  onOpenRepoSetup: () => void;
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
  onSelectWorld,
  onRescan,
  onAddCustomWorld,
  onOpenRepoSetup,
  onTogglePause,
  onOpenLogs,
  onRestartAsAdmin,
}: SidebarProps) {
  const repo = status?.activeRepo ?? null;
  const paused = status?.settings.autoBackupsPaused ?? false;
  const anyVssWorldNeedsAdmin =
    !status?.isElevated &&
    worlds.some((w) => w.config.periodicEnabled && w.config.useVssForPeriodic && !w.config.allowNonVssFallback);

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-900/60">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/30">
            <span className="text-sm font-bold text-emerald-400">BM</span>
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100">BackMine</h1>
            <p className="text-[11px] text-zinc-400">Git-style World Snapshots</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {status?.isElevated ? (
            <span
              title="Running as Administrator (Windows VSS enabled)"
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/25"
            >
              <ShieldCheck className="h-3 w-3" />
              VSS Ready
            </span>
          ) : (
            <button
              onClick={onRestartAsAdmin}
              title="Restart as Administrator for Windows VSS live periodic snapshots"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition ${
                anyVssWorldNeedsAdmin
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
                  : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
              }`}
            >
              <ShieldAlert className="h-3 w-3" />
              Admin
            </button>
          )}
        </div>
      </div>

      {/* Repository Status Card */}
      <div className="border-b border-zinc-800/80 p-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {repo?.locationType === "smb" ? (
                  <Network className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                )}
                <span className="truncate text-xs font-medium text-zinc-200">
                  {repo ? repo.name : "No Repository"}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-zinc-500" title={repo?.path ?? ""}>
                {repo ? repo.path : "Configure local or SMB storage"}
              </p>
            </div>
            <button
              onClick={onOpenRepoSetup}
              title="Repository & App Settings"
              className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  !repo
                    ? "bg-zinc-600"
                    : status?.repoOnline
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                      : "bg-amber-400"
                }`}
              />
              <span className="text-zinc-400">
                {!repo ? "Setup required" : status?.repoOnline ? "Online" : "Offline / Unreachable"}
              </span>
            </span>
            {repoStats && (
              <span className="font-mono text-zinc-400">
                {formatBytes(repoStats.totalSize)} • {repoStats.snapshotsCount} snaps
              </span>
            )}
          </div>
        </div>

        {/* Auto-backup global pause/resume */}
        <div className="mt-2 flex items-center gap-1.5">
          <button
            onClick={onTogglePause}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              paused
                ? "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? "Auto-Backups Paused" : "Auto-Watcher Active"}
          </button>
          <button
            onClick={onOpenLogs}
            title="View Activity Log"
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Terminal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Worlds Header */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Minecraft Worlds ({worlds.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onAddCustomWorld}
            title="Add custom world folder"
            className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onRescan}
            disabled={scanning}
            title="Rescan launcher world folders"
            className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* World List */}
      <div className="flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
        {worlds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center">
            <p className="text-xs text-zinc-400">No Java Edition worlds detected.</p>
            <button
              onClick={onAddCustomWorld}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Browse World Folder
            </button>
          </div>
        ) : (
          worlds.map((world) => {
            const active = world.worldId === selectedWorldId;
            const isBackingUp = status?.activeBackupWorldId === world.worldId;
            return (
              <button
                key={world.worldId}
                onClick={() => onSelectWorld(world.worldId)}
                className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                  active
                    ? "bg-emerald-500/15 ring-1 ring-emerald-500/40"
                    : "hover:bg-zinc-800/60"
                }`}
              >
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-800 ring-1 ring-zinc-700/70">
                  {world.iconDataUri ? (
                    <img
                      src={world.iconDataUri}
                      alt={world.levelName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs font-bold text-zinc-500">
                      MC
                    </div>
                  )}
                  {world.isLocked && (
                    <span
                      title="Currently open in Minecraft"
                      className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-zinc-900 bg-emerald-400"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-semibold text-zinc-100">
                      {world.levelName}
                    </span>
                    {isBackingUp ? (
                      <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                        Saving
                      </span>
                    ) : world.isLocked ? (
                      <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                        Playing
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="truncate">{world.launcher}</span>
                    <span>•</span>
                    <span className="shrink-0">{world.version}</span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
