import { invoke } from "@tauri-apps/api/core";
import {
  ActivityEntry,
  AppSettings,
  BackupOutcome,
  DetectedWorld,
  DiffResult,
  DiscoveredWorld,
  InspectRepoRequest,
  RepoConfig,
  RepoInspectionResult,
  RepoStats,
  ResticStatus,
  RestoreMode,
  RestoreResult,
  SetupRepoRequest,
  SnapshotSummary,
  SystemStatusDto,
  WorldConfig,
} from "../types";

export const api = {
  getSystemStatus: () => invoke<SystemStatusDto>("get_system_status"),
  installRestic: () => invoke<ResticStatus>("install_restic"),
  setCustomResticPath: (path: string | null) =>
    invoke<ResticStatus>("set_custom_restic_path", { path }),
  inspectRepositoryPath: (req: InspectRepoRequest) =>
    invoke<RepoInspectionResult>("inspect_repository_path", { req }),
  setupRepository: (req: SetupRepoRequest) => invoke<RepoConfig>("setup_repository", { req }),
  getRepoPasswordForExport: () => invoke<string>("get_repo_password_for_export"),
  scanWorlds: () => invoke<DetectedWorld[]>("scan_worlds"),
  discoverWorlds: () => invoke<DiscoveredWorld[]>("discover_worlds"),
  addWorld: (folderPath: string, launcher: string | null, isCustom: boolean) =>
    invoke<DetectedWorld[]>("add_world", { folderPath, launcher, isCustom }),
  addCustomWorld: (folderPath: string) =>
    invoke<DetectedWorld[]>("add_custom_world", { folderPath }),
  removeWorld: (worldId: string) =>
    invoke<DetectedWorld[]>("remove_world", { worldId }),
  updateWorldConfig: (worldConfig: WorldConfig) =>
    invoke<WorldConfig>("update_world_config", { worldConfig }),
  updateAppSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_app_settings", { settings }),
  createSnapshot: (worldId: string, message: string | null) =>
    invoke<BackupOutcome>("create_snapshot", { worldId, message }),
  listWorldSnapshots: (worldId: string | null) =>
    invoke<SnapshotSummary[]>("list_world_snapshots", { worldId }),
  compareSnapshots: (snapshotA: string, snapshotB: string) =>
    invoke<DiffResult>("compare_snapshots", { snapshotA, snapshotB }),
  restoreWorldSnapshot: (
    worldId: string,
    snapshotId: string,
    snapshotSubpath: string | null,
    mode: RestoreMode,
  ) =>
    invoke<RestoreResult>("restore_world_snapshot", {
      worldId,
      snapshotId,
      snapshotSubpath,
      mode,
    }),
  pruneWorldSnapshots: (worldId: string) =>
    invoke<void>("prune_world_snapshots", { worldId }),
  deleteSnapshot: (worldId: string, snapshotId: string) =>
    invoke<void>("delete_snapshot", { worldId, snapshotId }),
  getRepoStats: () => invoke<RepoStats>("get_repo_stats"),
  unlockStaleRepo: () => invoke<void>("unlock_stale_repo"),
  getActivityLog: () => invoke<ActivityEntry[]>("get_activity_log"),
  clearActivityLog: () => invoke<void>("clear_activity_log"),
  restartAsAdmin: () => invoke<void>("restart_as_admin"),
  enableRememberedAdmin: () => invoke<boolean>("enable_remembered_admin"),
  disableRememberedAdmin: () => invoke<void>("disable_remembered_admin"),
};
