"use client";

import { useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { Check, FileText, Moon, ScanLine, Sun, Trash2 } from "lucide-react";

export default function FeatureMicroDemo({ index }: { index: number }) {
  const reduceMotion = useReducedMotion();
  const demoRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(demoRef, { amount: 0.4 });
  const shouldAnimate = !reduceMotion && isInView;
  const [purged, setPurged] = useState(false);
  const [darkPreview, setDarkPreview] = useState(false);

  if (index === 0) {
    return (
      <div ref={demoRef} className="mt-4 flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-raised px-2.5">
        <span className="text-[8px] font-mono text-muted">p. 12</span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-border">
          <motion.span
            aria-hidden="true"
            className="absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-accent to-transparent"
            animate={shouldAnimate ? { x: ["-100%", "360%"] } : { x: "-100%" }}
            transition={shouldAnimate ? { duration: 2.8, repeat: Infinity, ease: "linear" } : { duration: 0.2 }}
          />
        </div>
        <span className="inline-flex items-center gap-1 text-[8px] font-medium text-accent">
          <ScanLine size={10} aria-hidden="true" />
          Matched
        </span>
      </div>
    );
  }

  if (index === 1) {
    return (
      <div ref={demoRef} className="mt-4 flex h-9 items-center justify-between rounded-lg border border-border bg-surface-raised px-2.5">
        <span className="inline-flex items-center gap-1.5 text-[9px] text-muted">
          <FileText size={11} aria-hidden="true" />
          <motion.span
            key={purged ? "purged" : "indexed"}
            initial={reduceMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            aria-live="polite"
          >
            {purged ? "0 chunks remaining" : "24 chunks indexed"}
          </motion.span>
        </span>
        <button
          type="button"
          onClick={() => setPurged((value) => !value)}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[8px] font-medium text-muted transition hover:border-rose-500/30 hover:text-rose-600"
        >
          {purged ? <Check size={10} aria-hidden="true" /> : <Trash2 size={10} aria-hidden="true" />}
          {purged ? "Purged" : "Purge document"}
        </button>
      </div>
    );
  }

  if (index === 2) {
    return (
      <div ref={demoRef} className="mt-4 flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-2.5 text-[8px]">
        <span className="text-muted line-through">v1</span>
        <span aria-hidden="true" className="text-muted">→</span>
        <motion.span
          animate={shouldAnimate ? { x: [0, 1.5, 0] } : { x: 0 }}
          transition={shouldAnimate ? { duration: 2.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
          className="font-semibold text-accent"
        >
          v2
        </motion.span>
        <span className="ml-auto inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
          <Check size={10} aria-hidden="true" />
          3 changes
        </span>
      </div>
    );
  }

  if (index === 3) {
    return (
      <div ref={demoRef} className="mt-4 flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-raised px-2.5">
        <span className="flex gap-0.5" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <motion.span
              key={row}
              className="block h-3 w-1 rounded-sm bg-emerald-500/60"
              animate={shouldAnimate ? { opacity: [0.4, 1, 0.4] } : { opacity: 0.65 }}
              transition={shouldAnimate ? { duration: 1.8, repeat: Infinity, delay: row * 0.16 } : { duration: 0.2 }}
            />
          ))}
        </span>
        <span className="text-[8px] text-muted">Headers + rows preserved</span>
        <Check size={10} aria-hidden="true" className="ml-auto text-emerald-700 dark:text-emerald-300" />
      </div>
    );
  }

  return (
    <div ref={demoRef} className="mt-4">
      <button
        type="button"
        aria-pressed={darkPreview}
        onClick={() => setDarkPreview((value) => !value)}
        className={`flex h-9 w-full items-center gap-2 rounded-lg border px-2.5 text-left text-[8px] transition ${
          darkPreview ? "border-indigo-300/30 bg-[#121521] text-slate-200" : "border-border bg-surface-raised text-muted"
        }`}
      >
        {darkPreview ? <Moon size={11} aria-hidden="true" /> : <Sun size={11} aria-hidden="true" />}
        <span>{darkPreview ? "Obsidian Dark brief" : "Gradient Cream brief"}</span>
        <span className="ml-auto rounded-full bg-accent/10 px-2 py-0.5 text-accent">PDF preview</span>
      </button>
    </div>
  );
}
