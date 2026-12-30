import { SnapshotTrigger } from "../types";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeTime(isoOrMs: string | number | null | undefined): string {
  if (isoOrMs === null || isoOrMs === undefined) return "Unknown";
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return "Unknown";

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatExactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function shortLauncherName(launcher: string): string {
  if (launcher.startsWith("Prism")) return "Prism";
  if (launcher.startsWith("Modrinth")) return "Modrinth";
  if (launcher.startsWith("CurseForge")) return "CurseForge";
  if (launcher.startsWith("Official")) return "Official";
  return launcher;
}

export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/[ .]+$/, "");
  return cleaned || "BackMine Repository";
}

export function previewRepoFolderPath(basePath: string, repoName: string): string {
  const trimmed = basePath.trim().replace(/\//g, "\\").replace(/\\+$/, "");
  if (!trimmed) return "";
  const folder = sanitizeFolderName(repoName);
  const parts = trimmed.split("\\");
  const last = parts[parts.length - 1] ?? "";
  if (last.toLowerCase() === folder.toLowerCase()) {
    return trimmed;
  }
  return `${trimmed}\\${folder}`;
}

export function triggerMeta(trigger: SnapshotTrigger): {
  label: string;
  className: string;
} {
  switch (trigger) {
    case "manual":
      return {
        label: "Manual",
        className: "bg-surface-container text-on-surface-variant",
      };
    case "game_close":
      return {
        label: "Game Close",
        className: "bg-surface-container text-on-surface-variant",
      };
    case "periodic":
      return {
        label: "Periodic",
        className: "bg-surface-container text-on-surface-variant",
      };
    case "pre_restore":
      return {
        label: "Pre-Revert",
        className: "bg-warning-container text-on-warning-container",
      };
  }
}
