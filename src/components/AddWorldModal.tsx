import { useCallback, useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, FolderOpen, Loader2, Plus, RefreshCw, Search, X } from "lucide-react";
import { api } from "../api/backmine";
import { DiscoveredWorld } from "../types";
import { formatBytes, formatRelativeTime, shortLauncherName } from "../utils/format";

interface AddWorldModalProps {
  onClose: () => void;
  onAddWorld: (folderPath: string, launcher: string | null, isCustom: boolean) => Promise<void>;
}

export function AddWorldModal({ onClose, onAddWorld }: AddWorldModalProps) {
  const [discovered, setDiscovered] = useState<DiscoveredWorld[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [addingPath, setAddingPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDiscovered = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.discoverWorlds();
      setDiscovered(list);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscovered();
  }, [loadDiscovered]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return discovered;
    return discovered.filter(
      (w) =>
        w.levelName.toLowerCase().includes(q) ||
        w.launcher.toLowerCase().includes(q) ||
        w.folderPath.toLowerCase().includes(q) ||
        w.version.toLowerCase().includes(q),
    );
  }, [discovered, query]);

  const handleAdd = async (world: DiscoveredWorld) => {
    setAddingPath(world.folderPath);
    setError(null);
    try {
      await onAddWorld(world.folderPath, world.launcher, world.isCustom);
      setDiscovered((prev) =>
        prev.map((w) =>
          w.folderPath === world.folderPath ? { ...w, alreadyAdded: true } : w,
        ),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setAddingPath(null);
    }
  };

  const handleBrowseCustom = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected !== "string") return;
    setAddingPath(selected);
    setError(null);
    try {
      await onAddWorld(selected, "Custom World", true);
      await loadDiscovered();
    } catch (e) {
      setError(String(e));
    } finally {
      setAddingPath(null);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 top-9 z-50 flex items-center justify-center bg-on-surface/25 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-hidden rounded-lg border border-outline-variant/55 bg-surface-container-lowest shadow-[var(--shadow-popover)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/45 px-6 py-5">
          <div>
            <h3 className="font-display text-[19px] font-semibold leading-6 tracking-tight text-on-surface">
              Add World
            </h3>
            <p className="mt-0.5 text-[12px] text-outline">
              Select only the Minecraft worlds you want BackMine to track and back up.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={loadDiscovered}
              disabled={loading}
              title="Rescan launcher folders"
              className="rounded-sm p-1.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm p-1.5 text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="border-b border-outline-variant/40 px-6 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter detected worlds by name, launcher, or version..."
              className="w-full rounded-DEFAULT border border-outline-variant/65 bg-surface-container-low py-2 pl-9 pr-3 text-[13px] text-on-surface placeholder-outline focus:border-primary focus:bg-surface-container-lowest focus:outline-none"
            />
          </div>
        </div>

        {/* World List */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <div className="mb-3 rounded-DEFAULT bg-error-container px-3.5 py-2.5 text-[12px] font-medium text-on-error-container">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-14 text-[13px] text-outline">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
              Scanning Official, Prism, Modrinth, and CurseForge folders...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-low/50 px-6 py-12 text-center">
              <p className="text-[14px] font-medium text-on-surface">
                {discovered.length === 0
                  ? "No Minecraft worlds found in standard launcher folders"
                  : "No worlds match your search"}
              </p>
              <p className="mt-1 text-[12px] text-outline">
                Use Browse Custom Folder below to pick any world directory containing level.dat.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/45 overflow-hidden rounded-md border border-outline-variant/55 bg-surface-container-lowest">
              {filtered.map((world) => {
                const isAdding = addingPath === world.folderPath;

                return (
                  <div
                    key={world.folderPath}
                    className="flex items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-surface-container-low/45"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-sm bg-surface-container-high ring-1 ring-outline-variant/40">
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
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14px] font-semibold text-on-surface">
                            {world.levelName}
                          </span>
                          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
                            {shortLauncherName(world.launcher)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-outline tabular-nums">
                          <span>
                            {world.gameMode} · {world.version}
                          </span>
                          <span>·</span>
                          <span>{formatBytes(world.sizeBytes)}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(world.lastPlayedMs)}</span>
                        </div>
                        <div
                          className="mt-0.5 truncate font-mono text-[11px] text-on-surface-variant"
                          title={world.folderPath}
                        >
                          {world.folderPath}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {world.alreadyAdded ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary-container px-3 py-1 text-[12px] font-semibold text-primary">
                          <Check className="h-3.5 w-3.5" />
                          Added
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAdd(world)}
                          disabled={isAdding}
                          className="inline-flex items-center gap-1.5 rounded-DEFAULT bg-primary px-3 py-1.5 text-[12px] font-semibold text-on-primary transition hover:bg-primary-container disabled:opacity-50"
                        >
                          {isAdding ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/45 bg-surface-container-low px-6 py-4">
          <button
            type="button"
            onClick={handleBrowseCustom}
            disabled={addingPath !== null}
            className="inline-flex items-center gap-2 rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-3.5 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4 text-on-surface-variant" />
            Browse Custom Folder...
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-DEFAULT border border-outline-variant/75 bg-surface-container-lowest px-4 py-2 text-[13px] font-medium text-on-surface transition hover:bg-surface-container"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
