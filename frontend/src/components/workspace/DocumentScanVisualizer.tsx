"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Circle, FileText } from "lucide-react";
import type { DocumentStatus } from "./types";

const steps = [
  "Table extraction",
  "Semantic chunking",
  "Vector indexing",
  "Structuring brief",
];

interface DocumentScanVisualizerProps {
  documentId: string;
  filename: string;
  status: DocumentStatus;
  startedAt: number;
  variant?: "card" | "banner";
  layoutPrefix?: string;
}

export default function DocumentScanVisualizer({
  documentId,
  filename,
  status,
  startedAt,
  variant = "card",
  layoutPrefix = "document-card",
}: DocumentScanVisualizerProps) {
  const reduceMotion = useReducedMotion();
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [observedAt] = useState(() => Date.now());
  const activeStep = getActiveStep(status);
  const scanStartedAt = startedAt > 0 ? startedAt : observedAt;

  useEffect(() => {
    const updateElapsed = (): void => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - scanStartedAt) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [scanStartedAt]);

  const elapsedLabel = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(
    elapsedSeconds % 60,
  ).padStart(2, "0")}`;

  if (variant === "banner") {
    return (
      <motion.div
        layoutId={`scan-banner-${documentId}`}
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={reduceMotion ? { duration: 0 } : undefined}
        className="flex items-center gap-4 overflow-hidden rounded-2xl border border-cyan-100/15 bg-slate-950/65 px-4 py-3 backdrop-blur-xl"
        role="status"
        aria-live="polite"
      >
        <div className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-cyan-100/15 bg-cyan-100/[0.06] text-cyan-100">
          <FileText size={17} aria-hidden="true" />
          {!reduceMotion && (
            <motion.span
              aria-hidden="true"
              className="absolute left-0 right-0 h-px bg-cyan-100 shadow-[0_0_10px_2px_rgba(103,232,249,0.8)]"
              animate={{ y: [-14, 54] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-100">{filename}</p>
          <p className="mt-0.5 text-xs text-cyan-100/70">{getStatusLabel(status)} · {elapsedLabel}</p>
        </div>
        <span className="relative size-2 shrink-0 rounded-full bg-cyan-200">
          {!reduceMotion && (
            <motion.span
              className="absolute inset-0 rounded-full bg-cyan-200"
              animate={{ scale: [1, 2.4], opacity: [0.55, 0] }}
              transition={{ duration: 1.3, repeat: Infinity }}
            />
          )}
        </span>
      </motion.div>
    );
  }

  return (
    <motion.section
      layoutId={`${layoutPrefix}-${documentId}`}
      initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.985 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 260, damping: 28 }
      }
      className={`relative overflow-hidden rounded-2xl border p-4 shadow-[0_18px_70px_-38px_rgba(34,211,238,0.34)] backdrop-blur-2xl ${
        status === "failed"
          ? "border-rose-200/15 bg-rose-950/20"
          : "border-cyan-100/15 bg-slate-950/65"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-cyan-100/10 bg-cyan-100/[0.06] text-cyan-100">
            <FileText size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-100">{filename}</p>
            <p className={`mt-1 text-[11px] ${status === "failed" ? "text-rose-200/75" : "text-cyan-100/65"}`}>
              {getStatusLabel(status)}
            </p>
          </div>
        </div>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">{elapsedLabel}</span>
      </div>

      <div className="relative mt-4 h-28 overflow-hidden rounded-xl border border-white/[0.06] bg-[#080b14]/90 p-3">
        <div className="absolute inset-y-0 left-0 flex w-[31%] flex-col justify-center gap-2 border-r border-white/[0.06] px-3">
          <span className="h-1 w-3/4 rounded-full bg-white/10" />
          <span className="h-1 w-full rounded-full bg-white/[0.07]" />
          <span className="h-1 w-4/5 rounded-full bg-white/[0.07]" />
          <span className="h-1 w-2/3 rounded-full bg-white/[0.06]" />
        </div>
        <div className="absolute inset-y-0 right-0 flex w-[69%] items-center px-3">
          <div className="grid w-full grid-cols-3 gap-px overflow-hidden rounded-md border border-cyan-100/[0.08] bg-cyan-100/[0.07]">
            {Array.from({ length: 9 }, (_, index) => (
              <span
                className={`h-5 bg-[#0b101b] ${index < 3 ? "bg-cyan-100/[0.045]" : ""}`}
                key={index}
              />
            ))}
          </div>
        </div>
        <span className="absolute inset-0 bg-[linear-gradient(0deg,transparent_50%,rgba(255,255,255,0.018)_50%)] bg-[length:100%_4px]" />
        {!reduceMotion && status !== "failed" && (
          <motion.span
            aria-hidden="true"
            className="absolute left-0 right-0 z-10 h-px bg-gradient-to-r from-transparent via-cyan-100 to-indigo-300 shadow-[0_0_12px_3px_rgba(103,232,249,0.52)]"
            animate={{ y: ["-10%", "110%"] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
          />
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((step, index) => {
          const complete = status === "ready" || (activeStep > index && status !== "failed");
          const current = activeStep === index && status !== "failed";
          return (
            <div className="flex min-w-0 items-center gap-2" key={step}>
              <span className="relative grid size-4 shrink-0 place-items-center">
                {complete ? (
                  <Check className="text-emerald-300" size={13} aria-hidden="true" />
                ) : (
                  <Circle className={current ? "text-cyan-200" : "text-slate-700"} size={9} aria-hidden="true" />
                )}
                {current && !reduceMotion && (
                  <motion.span
                    className="absolute inset-0 rounded-full border border-cyan-200"
                    animate={{ scale: [0.7, 1.8], opacity: [0.75, 0] }}
                    transition={{ duration: 1.2, repeat: Infinity }}
                  />
                )}
              </span>
              <span className={`truncate text-[10px] ${current ? "text-cyan-100" : complete ? "text-emerald-200/75" : "text-slate-600"}`}>
                {index + 1}. {step}
              </span>
            </div>
          );
        })}
      </div>
    </motion.section>
  );
}

function getActiveStep(status: DocumentStatus): number {
  switch (status) {
    case "uploading":
    case "parsing_tables":
      return 0;
    case "chunking":
      return 1;
    case "embedding":
      return 2;
    case "briefing":
      return 3;
    case "ready":
      return 4;
    case "failed":
      return -1;
  }
}

function getStatusLabel(status: DocumentStatus): string {
  switch (status) {
    case "uploading":
    case "parsing_tables":
      return "Extracting tables and text";
    case "chunking":
      return "Building semantic sections";
    case "embedding":
      return "Indexing document vectors";
    case "briefing":
      return "Structuring the document brief";
    case "ready":
      return "Document processing complete";
    case "failed":
      return "Processing stopped · check the document or server logs";
  }
}
