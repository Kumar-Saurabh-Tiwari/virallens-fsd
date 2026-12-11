"use client";

import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, Check, FileText, ScanLine, Search, Sparkles } from "lucide-react";

const stages = [
  { title: "Drop Messy PDF", detail: "Upload the files you need to understand.", icon: FileText },
  { title: "Laser Table Scan", detail: "Read layouts, tables, and page structure.", icon: ScanLine },
  { title: "Hybrid Vector + Keyword", detail: "Retrieve the most relevant passages.", icon: Search },
  { title: "Verified Answer & PDF Export", detail: "Review citations, then export a brief.", icon: Sparkles },
];

export default function RagPipeline() {
  const sectionRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const [activeStage, setActiveStage] = useState(-1);
  const activeStageRef = useRef(-1);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  const horizontalProgress = useTransform(scrollYProgress, [0.12, 0.86], [0, 1]);
  const verticalProgress = useTransform(scrollYProgress, [0.12, 0.86], [0, 1]);

  useMotionValueEvent(scrollYProgress, "change", (progress) => {
    const next = progress < 0.12 ? -1 : Math.min(stages.length - 1, Math.floor(((progress - 0.12) / 0.74) * stages.length));
    if (next === activeStageRef.current) return;
    activeStageRef.current = next;
    setActiveStage(next);
  });

  return (
    <section
      ref={sectionRef}
      aria-labelledby="pipeline-heading"
      className="surface-glass relative mb-16 overflow-hidden rounded-[1.75rem] px-5 py-7 sm:px-8 sm:py-9"
    >
      <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-accent/5 blur-3xl" />
      <div className="relative z-10 mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.17em] text-accent">FROM UPLOAD TO EVIDENCE</p>
          <h2 id="pipeline-heading" className="mt-2 text-xl font-medium tracking-tight text-foreground sm:text-2xl">
            How DocuLens Works
          </h2>
        </div>
        <span className="flex items-center gap-1.5 text-[10px] text-muted">
          Scroll to follow the evidence
          <ArrowDown size={12} aria-hidden="true" />
        </span>
      </div>

      <div className="relative">
        <div aria-hidden="true" className="pipeline-beam-horizontal absolute left-[12.5%] right-[12.5%] top-[15px] h-px bg-border">
          <motion.span
            className="block h-full origin-left bg-gradient-to-r from-accent via-accent-secondary to-accent shadow-[0_0_12px_var(--accent)]"
            style={reduceMotion ? undefined : { scaleX: horizontalProgress }}
          />
        </div>
        <div aria-hidden="true" className="pipeline-beam-vertical absolute bottom-8 left-[15px] top-8 w-px bg-border">
          <motion.span
            className="block h-full origin-top bg-gradient-to-b from-accent via-accent-secondary to-accent shadow-[0_0_12px_var(--accent)]"
            style={reduceMotion ? undefined : { scaleY: verticalProgress }}
          />
        </div>

        <ol className="relative grid gap-5 md:grid-cols-4 md:gap-3">
          {stages.map(({ title, detail, icon: Icon }, index) => {
            const isActive = index <= activeStage;
            return (
              <li key={title} className="relative flex min-h-20 items-start gap-3 md:block md:min-h-0 md:px-2">
                <motion.span
                  animate={reduceMotion ? undefined : { scale: isActive ? 1.06 : 1 }}
                  transition={{ type: "spring", stiffness: 330, damping: 22 }}
                  className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border transition-colors duration-300 md:mb-4 ${
                    isActive
                      ? "border-accent bg-accent text-white shadow-[0_0_20px_color-mix(in_srgb,var(--accent)_38%,transparent)]"
                      : "border-border bg-surface-raised text-muted"
                  }`}
                >
                  {isActive ? <Check size={14} aria-hidden="true" /> : <span className="text-[10px] font-semibold">{index + 1}</span>}
                </motion.span>
                <div className="pt-0.5 md:pt-0">
                  <div className="flex items-center gap-2">
                    <Icon size={13} aria-hidden="true" className={isActive ? "text-accent" : "text-muted"} />
                    <h3 className="text-xs font-semibold text-foreground">{title}</h3>
                  </div>
                  <p className="mt-2 max-w-[220px] text-[10px] leading-4 text-muted md:min-h-8">{detail}</p>
                  {isActive && (
                    <motion.span
                      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-2 inline-flex items-center gap-1 rounded-full border border-accent/20 bg-accent/5 px-2 py-1 text-[8px] font-medium text-accent"
                    >
                      <span className="size-1 rounded-full bg-accent" />
                      Live stage
                    </motion.span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
