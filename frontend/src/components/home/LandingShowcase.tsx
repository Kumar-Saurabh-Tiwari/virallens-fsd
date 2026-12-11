"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Check, FileText, ShieldCheck, Sparkles } from "lucide-react";
import RagDemoCard from "./RagDemoCard";

const queryLabels = [
  "What is the SLA uptime penalty?",
  "Compare Q3 vs Q4 revenue",
  "What changed in v2?",
];

export default function LandingShowcase() {
  const reduceMotion = useReducedMotion();
  const [activeQuery, setActiveQuery] = useState(0);

  return (
    <div className="landing-showcase relative mx-auto w-full max-w-3xl pb-8 pt-5 sm:pt-8 lg:py-12">
      <ConnectorBeams reduceMotion={Boolean(reduceMotion)} />
      <div className="relative z-10">
        <RagDemoCard onActiveQueryChange={setActiveQuery} />
      </div>

      <TelemetryPopup
        className="showcase-popup showcase-popup-citation"
        delay={0.12}
        reduceMotion={Boolean(reduceMotion)}
      >
        <div className="flex items-start gap-2.5">
          <motion.span
            animate={reduceMotion ? undefined : { opacity: [0.55, 1, 0.55], scale: [0.85, 1.05, 0.85] }}
            transition={reduceMotion ? undefined : { duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.65)] dark:bg-cyan-300 dark:shadow-[0_0_12px_rgba(103,232,249,0.7)]"
          />
          <div className="min-w-0">
            <p className="mb-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-muted">
              Live citation match
            </p>
            <p className="text-[11px] font-semibold tracking-tight text-foreground">
              Hybrid RRF Match <span className="text-accent">• 98.4%</span>
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={activeQuery}
                initial={reduceMotion ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                className="mt-1 max-w-[190px] truncate text-[9px] text-muted"
              >
                {queryLabels[activeQuery]}
              </motion.p>
            </AnimatePresence>
            <span className="mt-2 inline-flex rounded-md border border-accent/15 bg-accent/5 px-2 py-1 text-[9px] font-medium text-accent">
              Table 4.2 • Page 3
            </span>
          </div>
        </div>
      </TelemetryPopup>

      <TelemetryPopup
        className="showcase-popup showcase-popup-version"
        delay={0.25}
        reduceMotion={Boolean(reduceMotion)}
      >
        <p className="mb-2 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted">
          <FileText size={11} aria-hidden="true" />
          Smart version guard
        </p>
        <div className="flex items-center gap-2 text-[10px]">
          <span className="text-muted line-through decoration-rose-500/60">Contract_v1.pdf</span>
          <span aria-hidden="true" className="text-muted">→</span>
          <motion.span
            initial={reduceMotion ? false : { opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 22, delay: 0.65 }}
            className="font-semibold text-foreground"
          >
            Contract_v2.pdf
          </motion.span>
          <motion.span
            initial={reduceMotion ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 440, damping: 16, delay: 0.82 }}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[8px] font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <Check size={9} aria-hidden="true" />
            Active
          </motion.span>
        </div>
      </TelemetryPopup>

      <TelemetryPopup
        className="showcase-popup showcase-popup-shield"
        delay={0.38}
        reduceMotion={Boolean(reduceMotion)}
      >
        <div className="flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-accent/15 bg-accent/5 text-accent">
            <ShieldCheck size={15} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold text-foreground">Abstention Gate Active</p>
            <p className="mt-1 max-w-[180px] text-[9px] leading-4 text-muted">
              Out-of-scope query blocked • 0 fabricated claims
            </p>
          </div>
        </div>
      </TelemetryPopup>
    </div>
  );
}

function TelemetryPopup({
  children,
  className,
  delay,
  reduceMotion,
}: {
  children: React.ReactNode;
  className: string;
  delay: number;
  reduceMotion: boolean;
}) {
  const popupRef = useRef<HTMLElement>(null);
  const isInView = useInView(popupRef, { amount: 0.25 });
  const shouldFloat = !reduceMotion && isInView;

  return (
    <motion.aside
      ref={popupRef}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.85, y: 16 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true, amount: 0.4 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 250, damping: 22, delay }
      }
      className={`surface-glass relative z-20 rounded-xl p-3 shadow-[0_12px_36px_-18px_rgba(20,17,15,0.32)] ${className}`}
    >
      <motion.div
        animate={shouldFloat ? { y: [0, -4, 0] } : { y: 0 }}
        transition={shouldFloat ? { duration: 5.5, repeat: Infinity, ease: "easeInOut", delay } : { duration: 0.2 }}
      >
        {children}
      </motion.div>
    </motion.aside>
  );
}

function ConnectorBeams({ reduceMotion }: { reduceMotion: boolean }) {
  const beamRef = useRef<SVGSVGElement>(null);
  const isInView = useInView(beamRef, { amount: 0.1 });

  return (
    <svg
      ref={beamRef}
      aria-hidden="true"
      className="showcase-connectors pointer-events-none absolute inset-0 z-0 hidden h-full w-full overflow-visible lg:block"
      viewBox="0 0 900 540"
      preserveAspectRatio="none"
    >
      {[
        "M 160 65 C 210 86, 245 115, 294 145",
        "M 740 72 C 690 95, 657 119, 608 148",
        "M 745 456 C 688 433, 653 413, 609 389",
      ].map((path) => (
        <g key={path} fill="none" stroke="var(--accent)" strokeLinecap="round">
          <path d={path} pathLength="1" strokeOpacity="0.2" strokeWidth="1.25" />
          <motion.path
            d={path}
            pathLength="1"
            strokeDasharray="0.035 0.965"
            strokeOpacity="0.9"
            strokeWidth="2"
            style={{ filter: "drop-shadow(0 0 4px var(--accent))" }}
            initial={reduceMotion ? false : { strokeDashoffset: 1 }}
            animate={!reduceMotion && isInView ? { strokeDashoffset: [1, 0] } : { strokeDashoffset: 1 }}
            transition={
              !reduceMotion && isInView
                ? { duration: 2.8, repeat: Infinity, ease: "linear" }
                : { duration: 0.2 }
            }
          />
        </g>
      ))}
    </svg>
  );
}

export function HeroSparkle() {
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      animate={reduceMotion ? undefined : { rotate: [0, 12, -8, 0], scale: [1, 1.08, 1] }}
      transition={reduceMotion ? undefined : { duration: 3, repeat: Infinity, ease: "easeInOut" }}
      className="inline-flex text-accent"
    >
      <Sparkles size={14} />
    </motion.span>
  );
}
