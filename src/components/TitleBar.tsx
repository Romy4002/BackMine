import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import logoImg from "../assets/logo.png";

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let active = true;

    const syncMaximized = () => {
      win
        .isMaximized()
        .then((m) => {
          if (active) setMaximized(m);
        })
        .catch(() => {});
    };

    syncMaximized();
    const unlistenPromise = win.onResized(syncMaximized);

    return () => {
      active = false;
      unlistenPromise.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleToggleMaximize = () => {
    getCurrentWindow().toggleMaximize().catch(() => {});
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(() => {});
  };

  return (
    <header className="relative z-[60] flex h-9 w-full shrink-0 items-center justify-between border-b border-outline-variant/45 bg-surface-container-low select-none">
      {/* Draggable Brand & Title Area (double-click maximizes/restores) */}
      <div
        data-tauri-drag-region
        className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3.5 pr-4"
      >
        <img
          src={logoImg}
          alt=""
          data-tauri-drag-region
          draggable={false}
          className="h-4 w-4 shrink-0 pointer-events-none"
        />
        <span
          data-tauri-drag-region
          className="pointer-events-none truncate font-display text-[12px] font-semibold tracking-tight text-on-surface"
        >
          BackMine
        </span>
      </div>

      {/* Native-feel Window Controls */}
      <div className="flex h-full shrink-0 items-center">
        <button
          type="button"
          onClick={handleMinimize}
          aria-label="Minimize"
          className="inline-flex h-full w-11 items-center justify-center text-on-surface-variant transition-colors hover:bg-surface-container-highest/85 hover:text-on-surface"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={handleToggleMaximize}
          aria-label={maximized ? "Restore" : "Maximize"}
          className="inline-flex h-full w-11 items-center justify-center text-on-surface-variant transition-colors hover:bg-surface-container-highest/85 hover:text-on-surface"
        >
          {maximized ? (
            <Copy className="h-3 w-3 -scale-x-100" strokeWidth={1.75} />
          ) : (
            <Square className="h-3 w-3" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="inline-flex h-full w-11 items-center justify-center text-on-surface-variant transition-colors hover:bg-[#C42B1C] hover:text-white"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
