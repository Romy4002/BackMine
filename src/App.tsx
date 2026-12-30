import { useCallback, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { FolderPlus } from "lucide-react";
import { api } from "./api/backmine";
import { ActivityLogDrawer } from "./components/ActivityLogDrawer";
import { AddWorldModal } from "./components/AddWorldModal";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { RepoSetupModal } from "./components/RepoSetupModal";
import { RestoreModal } from "./components/RestoreModal";
import { Sidebar } from "./components/Sidebar";
import { SnapshotDiffModal } from "./components/SnapshotDiffModal";
import { SnapshotTimeline } from "./components/SnapshotTimeline";
import { WorldSettingsModal } from "./components/WorldSettingsModal";
import {
  ActivityEntry,
  BackupProgress,
  DetectedWorld,
  DiffResult,
  RepoHealth,
  RepoStats,
  RestoreMode,
  SnapshotSummary,
  SystemStatusDto,
  WorldConfig,
  WorldLockEvent,
} from "./types";

export function App() {
  const [status, setStatus] = useState<SystemStatusDto | null>(null);
  const [repoStats, setRepoStats] = useState<RepoStats | null>(null);
  const [worlds, setWorlds] = useState<DetectedWorld[]>([]);
  const [selectedWorldId, setSelectedWorldId] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [syncingSnapshots, setSyncingSnapshots] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [backupProgress, setBackupProgress] = useState<BackupProgress | null>(null);
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([]);
  const [toastError, setToastError] = useState<string | null>(null);

  const [onboardingActive, setOnboardingActive] = useState(false);
  const [showRepoSetup, setShowRepoSetup] = useState(false);
  const [showAddWorld, setShowAddWorld] = useState(false);
  const [showWorldSettings, setShowWorldSettings] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<SnapshotSummary | null>(null);
  const [diffState, setDiffState] = useState<{
    snapA: SnapshotSummary;
    snapB: SnapshotSummary;
    result: DiffResult | null;
    loading: boolean;
    error: string | null;
  } | null>(null);

  const selectedWorld = useMemo(
    () => worlds.find((w) => w.worldId === selectedWorldId) ?? null,
    [worlds, selectedWorldId],
  );

  const refreshSystemAndStats = useCallback(async () => {
    const sys = await api.getSystemStatus();
    setStatus(sys);
    if (!sys.restic.installed || !sys.activeRepo?.initialized) {
      setOnboardingActive(true);
    }
    if (sys.activeRepo?.initialized && sys.repoOnline) {
      api.getRepoStats().then(setRepoStats).catch(() => {});
    } else {
      setRepoStats(null);
    }
    return sys;
  }, []);

  const refreshWorlds = useCallback(async () => {
    setScanning(true);
    try {
      const detected = await api.scanWorlds();
      setWorlds(detected);
      setSelectedWorldId((cur) => {
        if (cur && detected.some((w) => w.worldId === cur)) return cur;
        return detected[0]?.worldId ?? null;
      });
    } catch (e) {
      setToastError(String(e));
    } finally {
      setScanning(false);
    }
  }, []);

  const refreshSnapshots = useCallback(
    async (worldId: string | null, repoReady: boolean) => {
      if (!worldId || !repoReady) {
        setSnapshots([]);
        return;
      }
      setLoadingSnapshots(true);
      try {
        const list = await api.listWorldSnapshots(worldId);
        setSnapshots(list);
      } catch (e) {
        setToastError(String(e));
      } finally {
        setLoadingSnapshots(false);
      }
    },
    [],
  );

  useEffect(() => {
    refreshSystemAndStats();
    refreshWorlds();
    api.getActivityLog().then(setActivityLog).catch(() => {});
  }, [refreshSystemAndStats, refreshWorlds]);

  const repoReady = Boolean(
    status?.restic.installed && status?.activeRepo?.initialized && status?.repoOnline,
  );

  useEffect(() => {
    refreshSnapshots(selectedWorldId, repoReady);
  }, [selectedWorldId, repoReady, refreshSnapshots]);

  // Subscribe to live Tauri backend events
  useEffect(() => {
    const unlisteners: Array<() => void> = [];

    listen<WorldLockEvent>("world-lock-changed", (ev) => {
      setWorlds((prev) =>
        prev.map((w) =>
          w.worldId === ev.payload.worldId ? { ...w, isLocked: ev.payload.isLocked } : w,
        ),
      );
    }).then((u) => unlisteners.push(u));

    listen<string>("backup-started", (ev) => {
      setStatus((prev) => (prev ? { ...prev, activeBackupWorldId: ev.payload } : prev));
    }).then((u) => unlisteners.push(u));

    listen<BackupProgress>("backup-progress", (ev) => {
      setBackupProgress(ev.payload);
    }).then((u) => unlisteners.push(u));

    listen<string>("backup-finished", () => {
      setStatus((prev) => (prev ? { ...prev, activeBackupWorldId: null } : prev));
      setBackupProgress(null);
      refreshSystemAndStats();
    }).then((u) => unlisteners.push(u));

    listen<string>("snapshots-updated", (ev) => {
      if (ev.payload === selectedWorldId) {
        refreshSnapshots(selectedWorldId, true);
      }
      api.getRepoStats().then(setRepoStats).catch(() => {});
    }).then((u) => unlisteners.push(u));

    listen<ActivityEntry>("activity-log", (ev) => {
      setActivityLog((prev) => [ev.payload, ...prev].slice(0, 200));
    }).then((u) => unlisteners.push(u));

    listen<RepoHealth>("repo-status-changed", (ev) => {
      setStatus((prev) =>
        prev
          ? { ...prev, repoStatus: ev.payload, repoOnline: ev.payload === "online" }
          : prev,
      );
      if (ev.payload !== "online") {
        setRepoStats(null);
      }
    }).then((u) => unlisteners.push(u));

    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, [selectedWorldId, refreshSnapshots, refreshSystemAndStats]);

  const handleAddWorld = async (
    folderPath: string,
    launcher: string | null,
    isCustom: boolean,
  ) => {
    const updated = await api.addWorld(folderPath, launcher, isCustom);
    setWorlds(updated);
    const added = updated.find(
      (w) => w.folderPath.toLowerCase() === folderPath.toLowerCase(),
    );
    if (added) setSelectedWorldId(added.worldId);
  };

  const handleRemoveWorld = async (worldId: string) => {
    const updated = await api.removeWorld(worldId);
    setWorlds(updated);
    setSelectedWorldId((cur) => {
      if (cur && cur !== worldId && updated.some((w) => w.worldId === cur)) {
        return cur;
      }
      return updated[0]?.worldId ?? null;
    });
  };

  const handleSyncSnapshots = useCallback(async () => {
    setSyncingSnapshots(true);
    try {
      const sys = await refreshSystemAndStats();
      const ready = Boolean(
        sys.restic.installed && sys.activeRepo?.initialized && sys.repoOnline,
      );
      await refreshSnapshots(selectedWorldId, ready);
    } catch (e) {
      setToastError(String(e));
    } finally {
      setSyncingSnapshots(false);
    }
  }, [refreshSystemAndStats, refreshSnapshots, selectedWorldId]);

  const handleTogglePause = async () => {
    if (!status) return;
    try {
      const updated = await api.updateAppSettings({
        ...status.settings,
        autoBackupsPaused: !status.settings.autoBackupsPaused,
      });
      setStatus({ ...status, settings: updated });
    } catch (e) {
      setToastError(String(e));
    }
  };

  const handleCreateSnapshot = async (message: string | null) => {
    if (!selectedWorld) return;
    try {
      await api.createSnapshot(selectedWorld.worldId, message);
      await refreshSnapshots(selectedWorld.worldId, true);
      await refreshSystemAndStats();
    } catch (e) {
      setToastError(String(e));
    }
  };

  const handleSaveWorldConfig = async (cfg: WorldConfig) => {
    const saved = await api.updateWorldConfig(cfg);
    setWorlds((prev) =>
      prev.map((w) => (w.worldId === saved.worldId ? { ...w, config: saved } : w)),
    );
  };

  const handleRestore = async (mode: RestoreMode) => {
    if (!selectedWorld || !restoreTarget) return;
    try {
      const subpath = restoreTarget.paths[0] ?? selectedWorld.folderPath;
      await api.restoreWorldSnapshot(
        selectedWorld.worldId,
        restoreTarget.id,
        subpath,
        mode,
      );
      await refreshWorlds();
      await refreshSnapshots(selectedWorld.worldId, true);
    } catch (e) {
      setToastError(String(e));
    }
  };

  const handleCompare = async (snapA: SnapshotSummary, snapB: SnapshotSummary) => {
    setDiffState({ snapA, snapB, result: null, loading: true, error: null });
    try {
      const res = await api.compareSnapshots(snapA.id, snapB.id);
      setDiffState({ snapA, snapB, result: res, loading: false, error: null });
    } catch (e) {
      setDiffState({ snapA, snapB, result: null, loading: false, error: String(e) });
    }
  };

  const handleDeleteSnapshot = async (snap: SnapshotSummary) => {
    if (!selectedWorld) return;
    try {
      await api.deleteSnapshot(selectedWorld.worldId, snap.id);
      await refreshSnapshots(selectedWorld.worldId, true);
      await refreshSystemAndStats();
    } catch (e) {
      setToastError(String(e));
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.clearActivityLog();
      setActivityLog([]);
    } catch (e) {
      setToastError(String(e));
    }
  };

  if (onboardingActive && status) {
    return (
      <OnboardingWizard
        status={status}
        onRefreshStatus={refreshSystemAndStats}
        onFinish={async (firstAddedWorldId) => {
          setOnboardingActive(false);
          await refreshSystemAndStats();
          await refreshWorlds();
          if (firstAddedWorldId) {
            setSelectedWorldId(firstAddedWorldId);
          }
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface text-on-surface">
      <Sidebar
        status={status}
        repoStats={repoStats}
        worlds={worlds}
        selectedWorldId={selectedWorldId}
        scanning={scanning}
        activityCount={activityLog.length}
        onSelectWorld={setSelectedWorldId}
        onRescan={refreshWorlds}
        onAddWorld={() => setShowAddWorld(true)}
        onOpenRepoSetup={() => setShowRepoSetup(true)}
        onOpenWorldSettings={(worldId) => {
          setSelectedWorldId(worldId);
          setShowWorldSettings(true);
        }}
        onTogglePause={handleTogglePause}
        onOpenLogs={() => setShowLogs(true)}
      />

      <main className="relative flex flex-1 flex-col overflow-hidden bg-surface">
        {toastError && (
          <div className="mx-8 mt-4 flex items-center justify-between gap-3 rounded-DEFAULT bg-error-container px-4 py-2.5 text-[12px] font-medium text-on-error-container">
            <span>{toastError}</span>
            <button
              type="button"
              onClick={() => setToastError(null)}
              className="font-semibold underline hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        )}

        {selectedWorld ? (
          <SnapshotTimeline
            world={selectedWorld}
            snapshots={snapshots}
            loadingSnapshots={loadingSnapshots || syncingSnapshots}
            repoReady={repoReady}
            repoStatus={status?.repoStatus ?? null}
            repoPath={status?.activeRepo?.path ?? null}
            activeBackupProgress={
              backupProgress?.worldId === selectedWorld.worldId ? backupProgress : null
            }
            isBackingUpThisWorld={status?.activeBackupWorldId === selectedWorld.worldId}
            onCreateSnapshot={handleCreateSnapshot}
            onRefreshSnapshots={handleSyncSnapshots}
            onOpenFolder={(path) => {
              api.openFolderInExplorer(path).catch((e) => setToastError(String(e)));
            }}
            onOpenRestore={(snap) => setRestoreTarget(snap)}
            onCompare={handleCompare}
            onDeleteSnapshot={handleDeleteSnapshot}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-center">
            <div className="max-w-sm">
              <h2 className="font-display text-[22px] font-semibold text-on-surface">
                No worlds added yet
              </h2>
              <p className="mt-1.5 text-[13px] text-outline">
                Add only the Minecraft worlds you want BackMine to watch and snapshot. Each world keeps its own backup and retention rules.
              </p>
              <button
                type="button"
                onClick={() => setShowAddWorld(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-DEFAULT bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-primary shadow-sm transition hover:bg-primary-container"
              >
                <FolderPlus className="h-4 w-4" />
                Add World
              </button>
            </div>
          </div>
        )}
      </main>

      {showRepoSetup && status && (
        <RepoSetupModal
          status={status}
          repoStats={repoStats}
          canClose={Boolean(status.restic.installed && status.activeRepo?.initialized)}
          onClose={() => setShowRepoSetup(false)}
          onCompleted={async () => {
            await refreshSystemAndStats();
          }}
        />
      )}

      {showAddWorld && (
        <AddWorldModal
          onClose={() => setShowAddWorld(false)}
          onAddWorld={handleAddWorld}
        />
      )}

      {showWorldSettings && selectedWorld && status && (
        <WorldSettingsModal
          world={selectedWorld}
          onClose={() => setShowWorldSettings(false)}
          onSave={handleSaveWorldConfig}
          onPruneNow={async () => {
            await api.pruneWorldSnapshots(selectedWorld.worldId);
            await refreshSnapshots(selectedWorld.worldId, true);
            await refreshSystemAndStats();
          }}
          onRemoveWorld={() => handleRemoveWorld(selectedWorld.worldId)}
        />
      )}

      {restoreTarget && selectedWorld && (
        <RestoreModal
          world={selectedWorld}
          snapshot={restoreTarget}
          onClose={() => setRestoreTarget(null)}
          onConfirmRestore={handleRestore}
        />
      )}

      {diffState && (
        <SnapshotDiffModal
          snapA={diffState.snapA}
          snapB={diffState.snapB}
          diff={diffState.result}
          loading={diffState.loading}
          error={diffState.error}
          onClose={() => setDiffState(null)}
        />
      )}

      {showLogs && (
        <ActivityLogDrawer
          entries={activityLog}
          onClose={() => setShowLogs(false)}
          onClear={handleClearLogs}
        />
      )}
    </div>
  );
}

export default App;
