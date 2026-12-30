export type RepoLocationType = "local" | "smb";

export type SnapshotTrigger = "manual" | "game_close" | "periodic" | "pre_restore";

export type RestoreMode = "overwrite" | "copy";

export interface ResticStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
}

export interface RepoConfig {
  id: string;
  name: string;
  locationType: RepoLocationType;
  path: string;
  resolvedUncPath: string | null;
  smbUsername: string | null;
  initialized: boolean;
}

export interface WorldConfig {
  worldId: string;
  folderPath: string;
  launcher: string;
  isCustom: boolean;
  autoOnClose: boolean;
  periodicEnabled: boolean;
  periodicIntervalMinutes: number;
  useVssForPeriodic: boolean;
  keepLast: number | null;
  keepDaily: number | null;
  keepWeekly: number | null;
  autoPrune: boolean;
  safetySnapshotBeforeRestore: boolean;
  keepSafetyLast: number | null;
  autoPruneSafety: boolean;
}

export interface AppSettings {
  resticPath: string | null;
  minimizeToTray: boolean;
  autoBackupsPaused: boolean;
  rememberAdminForVss: boolean;
  closeDebounceSeconds: number;
  customSaveRoots: string[];
  customWorldPaths: string[];
}

export interface SystemStatusDto {
  restic: ResticStatus;
  isElevated: boolean;
  autoElevateTaskRegistered: boolean;
  activeRepo: RepoConfig | null;
  repoOnline: boolean;
  settings: AppSettings;
  activeBackupWorldId: string | null;
}

export interface DetectedWorld {
  worldId: string;
  folderName: string;
  folderPath: string;
  levelName: string;
  version: string;
  gameMode: string;
  hardcore: boolean;
  lastPlayedMs: number | null;
  sizeBytes: number;
  iconDataUri: string | null;
  launcher: string;
  isCustom: boolean;
  isLocked: boolean;
  config: WorldConfig;
}

export interface DiscoveredWorld {
  folderName: string;
  folderPath: string;
  levelName: string;
  version: string;
  gameMode: string;
  hardcore: boolean;
  lastPlayedMs: number | null;
  sizeBytes: number;
  iconDataUri: string | null;
  launcher: string;
  isCustom: boolean;
  alreadyAdded: boolean;
}

export interface SnapshotSummary {
  id: string;
  shortId: string;
  time: string;
  hostname: string;
  paths: string[];
  tags: string[];
  worldId: string | null;
  worldName: string | null;
  trigger: SnapshotTrigger;
  message: string | null;
  vssUsed: boolean;
}

export interface BackupOutcome {
  snapshotId: string;
  skipped: boolean;
  filesNew: number;
  filesChanged: number;
  filesUnmodified: number;
  dataAdded: number;
  totalFilesProcessed: number;
  totalBytesProcessed: number;
  totalDuration: number;
  warnings: string[];
}

export interface BackupProgress {
  worldId: string;
  percentDone: number;
  filesDone: number;
  totalFiles: number;
  bytesDone: number;
  totalBytes: number;
}

export interface DiffFileEntry {
  action: string;
  path: string;
}

export interface DiffResult {
  snapshotA: string;
  snapshotB: string;
  changes: DiffFileEntry[];
  changedFiles: number;
  addedBytes: number;
  removedBytes: number;
  addedFiles: number;
  removedFiles: number;
}

export interface RepoStats {
  totalSize: number;
  totalFileCount: number;
  snapshotsCount: number;
}

export interface RestoreResult {
  restoredPath: string;
  mode: RestoreMode;
  safetySnapshotId: string | null;
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  level: "info" | "success" | "warning" | "error";
  title: string;
  detail: string;
  worldId: string | null;
}

export interface InspectRepoRequest {
  locationType: RepoLocationType;
  path: string;
  smbUsername: string | null;
  smbPassword: string | null;
}

export interface RepoInspectionResult {
  isResticRepo: boolean;
  resolvedPath: string;
  suggestedName: string;
  resolvedUncPath: string | null;
}

export interface SetupRepoRequest {
  name: string;
  locationType: RepoLocationType;
  path: string;
  password: string;
  smbUsername: string | null;
  smbPassword: string | null;
  createIfMissing: boolean;
}

export interface WorldLockEvent {
  worldId: string;
  isLocked: boolean;
  minecraftRunning: boolean;
}
