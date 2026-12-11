"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, FileText, LoaderCircle, Sparkles } from "lucide-react";
import type { DocumentStatus } from "./types";
import { getProgressRange } from "./uploadProgress";

export interface UploadProgressActivity {
  documentId: string | null;
  filename: string;
  status: DocumentStatus;
  progress: number;
  stageStartedAt: number;
  startedAt: number;
  estimatedSeconds: number;
  error?: string;
}

interface UploadScanProgressProps {
  activity: UploadProgressActivity;
  variant?: "card" | "floating" | "compact";
}

export default function UploadScanProgress({
  activity,
  variant = "card",
}: UploadScanProgressProps) {
  const [now, setNow] = useState(0);
  const reduceMotion = useReducedMotion();
  const [stageStart, stageEnd] = getProgressRange(activity.status);
  const stageDurationMs = Math.max(
    1000,
    activity.estimatedSeconds * 1000 * ((stageEnd - stageStart) / 100),
  );
  const elapsedStageMs = Math.max(0, now - activity.stageStartedAt);
  const interpolatedProgress =
    activity.status === "uploading" || stageEnd === stageStart
      ? stageStart
      : stageStart + Math.min(1, elapsedStageMs / stageDurationMs) * (stageEnd - stageStart);
  const progress = Math.max(0, Math.min(100, Math.max(activity.progress, interpolatedProgress)));
  const complete = activity.status === "ready";
  const failed = activity.status === "failed";
  const elapsedSeconds = now === 0 ? 0 : Math.max(0, Math.floor((now - activity.startedAt) / 1000));
  const remainingSeconds = Math.max(0, activity.estimatedSeconds - elapsedSeconds);
  const phaseLabel = getPhaseLabel(activity.status, progress);
  const timeLabel = complete
    ? "Just finished"
    : failed
      ? "No document changes were saved"
      : remainingSeconds <= 1
        ? "Finalizing..."
        : `Est. ~${remainingSeconds}s remaining`;

  useEffect(() => {
    if (activity.status === "ready" || activity.status === "failed") {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activity.startedAt, activity.status]);

  if (variant === "compact") {
    return (
      <div
        className={`grid size-11 place-items-center rounded-xl border ${
          complete ? "border-emerald-200/20 bg-emerald-200/[0.06]" : "border-cyan-100/20 bg-cyan-100/[0.05]"
        }`}
        title={`${activity.filename} · ${Math.round(progress)}% · ${phaseLabel}`}
        aria-label={`Upload progress for ${activity.filename}: ${Math.round(progress)} percent`}
      >
        <ProgressRing progress={progress} complete={complete} failed={failed} />
      </div>
    );
  }

  return (
    <motion.section
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.99 }}
      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 28 }}
      role="status"
      aria-live="polite"
      aria-label={`Processing ${activity.filename}: ${Math.round(progress)} percent`}
      className={`overflow-hidden rounded-2xl border border-cyan-100/15 bg-[#0b111c]/95 shadow-[0_18px_60px_-32px_rgba(34,211,238,0.42)] backdrop-blur-2xl ${
        variant === "floating" ? "fixed bottom-4 right-4 z-[65] w-[min(90vw,420px)]" : ""
      }`}
    >
      <div className="flex items-center gap-3 p-3.5 sm:p-4">
        <ProgressRing progress={progress} complete={complete} failed={failed} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-lg border border-cyan-100/10 bg-cyan-100/[0.05] text-cyan-100">
              <FileText size={12} aria-hidden="true" />
            </span>
            <h2 className="truncate text-xs font-semibold text-slate-100">
              {complete ? "Document ready" : failed ? "Scan needs attention" : "Live processing"}
            </h2>
            {!complete && !failed && (
              <LoaderCircle size={12} className="ml-auto shrink-0 animate-spin text-cyan-100 motion-reduce:animate-none" aria-hidden="true" />
            )}
          </div>
          <p className="mt-1 truncate text-[10px] text-slate-500">{activity.filename}</p>
          <p className={`mt-1 text-[10px] font-medium ${failed ? "text-rose-200" : complete ? "text-emerald-200" : "text-cyan-100"}`}>
            {failed ? activity.error ?? phaseLabel : phaseLabel}
          </p>
        </div>
        <span className={`shrink-0 text-right text-[10px] tabular-nums ${complete ? "text-emerald-200" : "text-slate-400"}`}>
          <span className="block font-semibold">{Math.round(progress)}%</span>
          <span className="mt-1 block max-w-24">{timeLabel}</span>
        </span>
      </div>
      <div className="relative h-1 overflow-hidden bg-white/[0.06]">
        <motion.div
          className={`absolute inset-y-0 left-0 w-full origin-left ${
            failed ? "bg-rose-300" : complete ? "bg-emerald-300" : "bg-gradient-to-r from-cyan-200 via-cyan-100 to-emerald-200"
          }`}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: progress / 100 }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 24 }}
        />
        {!complete && !failed && !reduceMotion && (
          <motion.div
            aria-hidden="true"
            className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/35 to-transparent"
            animate={{ x: ["-100%", "420%"] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
          />
        )}
      </div>
      {complete && (
        <motion.div
          aria-hidden="true"
          initial={reduceMotion ? false : { scale: 0.2, opacity: 0 }}
          animate={reduceMotion ? { opacity: 1 } : { scale: [0.2, 1.3, 1], opacity: [0, 1, 0] }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.8, ease: "easeOut" }}
          className="pointer-events-none absolute right-8 top-8 text-emerald-200"
        >
          <Sparkles size={18} aria-hidden="true" />
        </motion.div>
      )}
    </motion.section>
  );
}

function ProgressRing({
  progress,
  complete,
  failed,
}: {
  progress: number;
  complete: boolean;
  failed: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const circumference = 2 * Math.PI * 17;
  return (
    <span className="relative grid size-11 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="-rotate-90 size-11" aria-hidden="true">
        <circle cx="20" cy="20" r="17" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke={failed ? "#fda4af" : complete ? "#6ee7b7" : "#a5f3fc"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - progress / 100) }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 100, damping: 20 }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[10px] font-semibold tabular-nums text-slate-100">
        <AnimatePresence mode="wait" initial={false}>
          {complete ? (
            <motion.span
              key="complete"
              initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-emerald-200"
            >
              <Check size={15} aria-hidden="true" />
            </motion.span>
          ) : failed ? (
            <span key="failed" className="text-rose-200">!</span>
          ) : (
            <motion.span key="progress">{Math.round(progress)}</motion.span>
          )}
        </AnimatePresence>
      </span>
    </span>
  );
}

function getPhaseLabel(status: DocumentStatus, progress: number): string {
  if (status === "failed") return "Processing failed";
  if (status === "ready") return "100% Complete";
  if (status === "uploading") {
    return progress < 25 ? "Uploading file..." : "Upload complete · starting scan...";
  }
  if (status === "parsing_tables") return "Parsing tables & layout...";
  if (status === "chunking") return "Semantic chunking...";
  if (status === "embedding") return "Generating vector embeddings...";
  return "Structuring executive brief...";
}
