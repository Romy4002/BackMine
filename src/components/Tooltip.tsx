import { ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TooltipProps {
  content: string;
  children: ReactNode;
  side?: "top" | "bottom" | "right" | "left";
  className?: string;
}

export function Tooltip({
  content,
  children,
  side = "top",
  className = "inline-flex shrink-0",
}: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);

  const show = () => {
    const el = triggerRef.current;
    if (!el || !content) return;
    const rect = el.getBoundingClientRect();
    const gap = 8;
    const estWidth = Math.min(260, Math.max(120, content.length * 6));
    const estHeight = 44;

    let top = rect.top - gap;
    let left = rect.left + rect.width / 2;

    if (side === "top" && rect.top < estHeight + 16) {
      top = rect.bottom + gap;
      left = Math.min(
        window.innerWidth - estWidth / 2 - 12,
        Math.max(estWidth / 2 + 12, left),
      );
      setCoords({ top, left });
      setOpen(true);
      return;
    }

    if (side === "right") {
      top = rect.top + rect.height / 2;
      left = rect.right + gap;
    } else if (side === "left") {
      top = rect.top + rect.height / 2;
      left = rect.left - gap;
    } else if (side === "bottom") {
      top = rect.bottom + gap;
    }

    if (side === "top" || side === "bottom") {
      left = Math.min(
        window.innerWidth - estWidth / 2 - 12,
        Math.max(estWidth / 2 + 12, left),
      );
    }

    setCoords({ top, left });
    setOpen(true);
  };

  const transformClass =
    side === "right"
      ? "-translate-y-1/2"
      : side === "left"
        ? "-translate-x-full -translate-y-1/2"
        : side === "bottom"
          ? "-translate-x-1/2"
          : coords && triggerRef.current && coords.top > triggerRef.current.getBoundingClientRect().top
            ? "-translate-x-1/2"
            : "-translate-x-1/2 -translate-y-full";

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={() => setOpen(false)}
      onFocus={show}
      onBlur={() => setOpen(false)}
      className={className}
    >
      {children}
      {open &&
        coords &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className={`pointer-events-none fixed z-[100] max-w-[260px] rounded-DEFAULT bg-[#2F3034] px-2.5 py-1.5 text-[11px] font-medium leading-snug text-[#F1F0F5] shadow-[0_8px_24px_rgba(0,0,0,0.2)] ${transformClass}`}
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}
