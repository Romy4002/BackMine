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
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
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

export function triggerMeta(trigger: SnapshotTrigger): {
  label: string;
  className: string;
} {
  switch (trigger) {
    case "manual":
      return {
        label: "Manual",
        className: "bg-sky-500/15 text-sky-300 border-sky-500/30",
      };
    case "game_close":
      return {
        label: "Game Close",
        className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    case "periodic":
      return {
        label: "Periodic",
        className: "bg-violet-500/15 text-violet-300 border-violet-500/30",
      };
    case "pre_restore":
      return {
        label: "Safety",
        className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
  }
}
