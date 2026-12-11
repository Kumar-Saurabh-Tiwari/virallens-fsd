"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Download, LoaderCircle } from "lucide-react";
import { downloadRefinedPdf } from "./refinedPdf";

interface DownloadRefinedPdfButtonProps {
  documentId: string;
  filename: string;
  versionNumber: number;
  variant?: "button" | "menu";
}

export default function DownloadRefinedPdfButton({
  documentId,
  filename,
  versionNumber,
  variant = "button",
}: DownloadRefinedPdfButtonProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const feedbackTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (feedbackTimer.current !== null) {
        window.clearTimeout(feedbackTimer.current);
      }
    },
    [],
  );

  async function handleDownload(): Promise<void> {
    if (feedbackTimer.current !== null) {
      window.clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const downloadedName = await downloadRefinedPdf(documentId, filename, versionNumber);
      setFeedback(`Downloaded ${downloadedName}`);
    } catch (cause: unknown) {
      setFeedback(cause instanceof Error ? cause.message : "Could not prepare the Refined PDF.");
    } finally {
      setBusy(false);
      feedbackTimer.current = window.setTimeout(() => setFeedback(null), 4200);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          void handleDownload();
        }}
        className={
          variant === "menu"
            ? "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-cyan-100/[0.08] hover:text-cyan-100 disabled:opacity-50"
            : "cream-button-secondary inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-100/15 bg-cyan-100/[0.045] px-3 py-2 text-xs font-medium text-cyan-100 transition hover:border-cyan-100/30 hover:bg-cyan-100/[0.08] disabled:cursor-wait disabled:opacity-60"
        }
      >
        {busy ? (
          <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Download size={13} aria-hidden="true" />
        )}
        {busy ? "Preparing PDF..." : "Download Refined PDF"}
      </button>
      <AnimatePresence>
        {feedback !== null && (
          <motion.p
            role={feedback.startsWith("Downloaded ") ? "status" : "alert"}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="fixed bottom-4 right-4 z-[110] flex max-w-[min(90vw,420px)] items-center gap-2 rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-foreground shadow-2xl"
          >
            {feedback.startsWith("Downloaded ") && <Check size={14} className="shrink-0 text-accent-secondary" aria-hidden="true" />}
            <span className="break-all">{feedback}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </>
  );
}
