"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Info } from "lucide-react";

interface InfoPopoverProps {
  title: string;
  description: string;
  tip: string;
}

interface Position {
  top: number;
  left: number;
}

const panelWidth = 288;

export default function InfoPopover({ title, description, tip }: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position>({ top: 12, left: 12 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduceMotion = useReducedMotion();
  const id = `info-popover-${useId().replace(/:/g, "")}`;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (trigger === null) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const width = Math.min(panelWidth, window.innerWidth - 24);
    const height = panelRef.current?.getBoundingClientRect().height ?? 184;
    const left = Math.max(12, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12));
    const below = rect.bottom + height + 12 <= window.innerHeight;
    const top = below ? rect.bottom + 8 : rect.top - height - 8;
    setPosition({
      top: Math.max(12, Math.min(top, window.innerHeight - height - 12)),
      left,
    });
  }, []);

  function show(): void {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    updatePosition();
    setOpen(true);
  }

  function scheduleClose(): void {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
    }
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    const frame = window.requestAnimationFrame(updatePosition);
    const handleViewportChange = () => window.requestAnimationFrame(updatePosition);
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("resize", handleViewportChange, { passive: true });
    window.addEventListener("scroll", handleViewportChange, true);
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, updatePosition]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) {
        clearTimeout(closeTimer.current);
      }
    },
    [],
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Information: ${title}`}
        aria-controls={id}
        aria-expanded={open}
        onClick={show}
        onMouseEnter={show}
        onMouseLeave={scheduleClose}
        onFocus={show}
        onBlur={() => setOpen(false)}
        className="info-popover-trigger inline-grid size-6 shrink-0 place-items-center rounded-full border border-accent/20 bg-accent/10 text-accent transition hover:scale-105 hover:border-accent/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Info size={13} aria-hidden="true" />
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panelRef}
                id={id}
                role="dialog"
                aria-label={title}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 3 }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 28 }}
                style={{
                  top: position.top,
                  left: position.left,
                  width: `min(${panelWidth}px, calc(100vw - 24px))`,
                  maxHeight: "calc(100vh - 24px)",
                  overflowY: "auto",
                }}
                onMouseEnter={() => {
                  if (closeTimer.current !== null) {
                    clearTimeout(closeTimer.current);
                    closeTimer.current = null;
                  }
                }}
                onMouseLeave={scheduleClose}
                className="fixed z-[120] rounded-2xl border border-border bg-surface-raised p-4 text-foreground shadow-2xl"
              >
                <h3 className="text-xs font-semibold">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-muted">{description}</p>
                <p className="mt-3 rounded-xl border border-accent-secondary/15 bg-accent-secondary/5 px-3 py-2 text-[11px] leading-5 text-accent-secondary">
                  <span className="font-semibold">Tip: </span>{tip}
                </p>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
