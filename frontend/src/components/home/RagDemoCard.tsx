"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { ArrowRight, Check, FileText, Search, Sparkles } from "lucide-react";

const demos = [
  {
    question: "What is the SLA uptime penalty?",
    answer: "If monthly uptime falls below 99.9%, service credits apply: 5% for 99.0–99.89% and 10% below 99.0%.",
    source: "Service Level Agreement",
    detail: "Section 8.2 · Service credits",
    excerpt: "For monthly availability below 99.9%, Customer shall receive a service credit of 5% of the monthly fee. Availability below 99.0% qualifies for a 10% credit.",
    page: "p. 12",
  },
  {
    question: "Compare Q3 vs Q4 revenue",
    answer: "Revenue grew from $2.4M in Q3 to $2.9M in Q4, an increase of $500K (20.8%).",
    source: "FY 2025 Financial Report",
    detail: "Table 4 · Quarterly revenue",
    excerpt: "Q3 revenue: $2.4 million. Q4 revenue: $2.9 million. Full-year revenue increased 11.6% year over year.",
    page: "p. 8",
  },
  {
    question: "What changed in v2?",
    answer: "Version 2 adds an audit log, extends retention from 30 to 90 days, and removes the legacy export clause.",
    source: "Product Agreement v2",
    detail: "Revision notes · Changes",
    excerpt: "Added audit event history. Retention period updated from 30 days to 90 days. Legacy export language removed in this revision.",
    page: "p. 2",
  },
];

type DemoPhase = "typing" | "searching" | "answering" | "source";

const miniatureDocuments = [
  { title: "Service Agreement.pdf", page: "18 pages", kind: "CONTRACT" },
  { title: "Quarterly Results.pdf", page: "24 pages", kind: "REPORT" },
  { title: "Product Terms v2.pdf", page: "11 pages", kind: "REVISION" },
];

export default function RagDemoCard({
  onActiveQueryChange,
}: {
  onActiveQueryChange?: (index: number) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [demoRun, setDemoRun] = useState(0);
  const [phase, setPhase] = useState<DemoPhase>("typing");
  const [typedQuestion, setTypedQuestion] = useState("");
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 180, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rawRotateY, { stiffness: 180, damping: 24, mass: 0.6 });
  const rawSpotlightX = useMotionValue(0);
  const rawSpotlightY = useMotionValue(0);
  const spotlightX = useSpring(rawSpotlightX, { stiffness: 180, damping: 28 });
  const spotlightY = useSpring(rawSpotlightY, { stiffness: 180, damping: 28 });
  const demo = demos[activeIndex];

  useEffect(() => {
    onActiveQueryChange?.(activeIndex);
  }, [activeIndex, onActiveQueryChange]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const wait = (milliseconds: number): Promise<void> =>
      new Promise((resolve) => {
        timer = window.setTimeout(resolve, milliseconds);
      });

    async function animateDemo(): Promise<void> {
      setTypedQuestion("");
      setStreamedAnswer("");
      setPhase("typing");

      if (reduceMotion) {
        setTypedQuestion(demo.question);
        setStreamedAnswer(demo.answer);
        setPhase("source");
        return;
      }

      for (let index = 1; index <= demo.question.length; index += 1) {
        if (cancelled) return;
        setTypedQuestion(demo.question.slice(0, index));
        await wait(24);
      }
      if (cancelled) return;
      await wait(250);
      if (cancelled) return;
      setPhase("searching");
      await wait(1500);
      if (cancelled) return;
      setPhase("answering");
      for (let index = 1; index <= demo.answer.length; index += 1) {
        if (cancelled) return;
        setStreamedAnswer(demo.answer.slice(0, index));
        await wait(16);
      }
      if (!cancelled) {
        setPhase("source");
      }
    }

    void animateDemo();
    return () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [activeIndex, demoRun, demo.answer, demo.question, reduceMotion]);

  useEffect(() => {
    if (phase !== "source" || reduceMotion) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((current) => (current + 1) % demos.length);
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [phase, reduceMotion]);

  function selectDemo(index: number): void {
    setActiveIndex(index);
    setDemoRun((current) => current + 1);
    setPhase("typing");
  }

  function trackPointer(event: ReactPointerEvent<HTMLElement>): void {
    if (reduceMotion || event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    rawRotateX.set(((bounds.height / 2 - y) / (bounds.height / 2)) * 4);
    rawRotateY.set(((x - bounds.width / 2) / (bounds.width / 2)) * 4);
    rawSpotlightX.set(x);
    rawSpotlightY.set(y);
  }

  function resetPointer(): void {
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ type: "spring", stiffness: 180, damping: 24, delay: 0.08 }}
      aria-label="Interactive live retrieval demo"
      onPointerMove={trackPointer}
      onPointerLeave={resetPointer}
      style={
        reduceMotion
          ? undefined
          : {
              rotateX,
              rotateY,
              transformPerspective: 1100,
              transformStyle: "preserve-3d",
            }
      }
      className="rag-demo-card relative overflow-hidden rounded-[1.75rem] border border-white/[0.11] bg-[#0b0e18]/80 shadow-[0_30px_120px_-55px_rgba(34,211,238,0.22)] backdrop-blur-2xl"
    >
      {!reduceMotion && (
        <motion.span
          aria-hidden="true"
          className="hero-spotlight pointer-events-none absolute z-20 size-48 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/20 opacity-0 shadow-[0_0_26px_color-mix(in_srgb,var(--accent)_18%,transparent)] transition-opacity duration-300"
          style={{
            x: spotlightX,
            y: spotlightY,
            background: "radial-gradient(circle, color-mix(in srgb, var(--accent-secondary) 18%, transparent), transparent 68%)",
          }}
        />
      )}
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-cyan-100/10 bg-cyan-100/[0.06] text-cyan-100">
            <Sparkles size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-medium text-slate-100">Live RAG walkthrough</p>
            <p className="mt-0.5 text-[11px] text-slate-500">A question, grounded in your files</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200/10 bg-emerald-200/[0.04] px-2.5 py-1 text-[10px] font-medium text-emerald-100/80">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-300 motion-reduce:animate-none" />
          LIVE PREVIEW
        </span>
      </div>

      <div className="grid min-h-[310px] lg:grid-cols-[1.15fr_0.85fr]">
        <div className="min-w-0 p-4 sm:p-6">
          <div className="flex min-h-11 items-center gap-3 rounded-xl border border-white/[0.08] bg-black/20 px-3.5">
            <Search className="shrink-0 text-cyan-100/70" size={15} aria-hidden="true" />
            <p className="min-h-5 flex-1 text-xs leading-5 text-slate-200 sm:text-sm">
              {typedQuestion}
              {phase === "typing" && !reduceMotion && (
                <motion.span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-4 w-px translate-y-0.5 bg-cyan-200"
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 0.8, repeat: Infinity }}
                />
              )}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Source documents">
            {miniatureDocuments.map((document, index) => {
              const isSearching = phase === "searching";
              const isMatched = index === activeIndex;
              return (
                <motion.div
                  key={document.title}
                  animate={
                    reduceMotion || !isSearching
                      ? { opacity: 1, scale: 1 }
                      : {
                          opacity: isMatched ? [0.65, 1, 0.65] : [0.5, 0.8, 0.5],
                          scale: isMatched ? [1, 1.035, 1] : 1,
                        }
                  }
                  transition={
                    isSearching && !reduceMotion
                      ? { duration: 1.1, repeat: Infinity, delay: index * 0.22 }
                      : { duration: 0.25 }
                  }
                  className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5 sm:p-3"
                >
                  {isSearching && !reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-y-0 -left-1/2 w-1/3 skew-x-12 bg-gradient-to-r from-transparent via-cyan-100/[0.08] to-transparent"
                      animate={{ x: ["0%", "480%"] }}
                      transition={{ duration: 1.2, repeat: Infinity, delay: index * 0.18, ease: "linear" }}
                    />
                  )}
                  {isSearching && isMatched && !reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-px bg-cyan-100 shadow-[0_0_10px_rgba(103,232,249,0.9)]"
                      animate={{ y: [0, 76], opacity: [0, 1, 0] }}
                      transition={{ duration: 1.15, repeat: Infinity, ease: "linear" }}
                    />
                  )}
                  <FileText className="relative text-slate-500" size={15} aria-hidden="true" />
                  <p className="relative mt-2 truncate text-[10px] font-medium text-slate-300">
                    {document.title}
                  </p>
                  <p className="relative mt-1 flex items-center justify-between gap-1 text-[8px] tracking-wide text-slate-600">
                    <span>{document.kind}</span>
                    <span>{document.page}</span>
                  </p>
                </motion.div>
              );
            })}
          </div>

          <div className="mt-4 min-h-[82px] rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
            <div className="flex items-center gap-2">
              <span className="grid size-5 place-items-center rounded-md bg-violet-200/[0.08] text-violet-200">
                {phase === "answering" || phase === "source" ? (
                  <Sparkles size={11} aria-hidden="true" />
                ) : (
                  <Search size={11} aria-hidden="true" />
                )}
              </span>
              <p className="text-[10px] font-medium uppercase tracking-[0.11em] text-slate-500">
                {phase === "typing" ? "Waiting for query" : phase === "searching" ? "Searching vectors" : "Grounded answer"}
              </p>
              {phase === "searching" && (
                <span className="ml-auto flex gap-1" aria-label="Searching">
                  {[0, 1, 2].map((dot) => (
                    <motion.span
                      key={dot}
                      className="size-1 rounded-full bg-cyan-200"
                      animate={reduceMotion ? {} : { opacity: [0.25, 1, 0.25], scale: [0.8, 1.2, 0.8] }}
                      transition={{ duration: 0.9, repeat: Infinity, delay: dot * 0.16 }}
                    />
                  ))}
                </span>
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-300">
              {streamedAnswer}
              {(phase === "answering" || phase === "source") && streamedAnswer.length > 0 && (
                <button
                  type="button"
                  aria-label="Show source citation"
                  onClick={() => setPhase("source")}
                  className="rag-demo-citation ml-1 inline-flex h-[18px] -translate-y-px items-center justify-center rounded-full border border-cyan-100/25 bg-cyan-100/[0.09] px-1 align-middle text-[9px] font-semibold text-cyan-100 transition hover:bg-cyan-100/20"
                >
                  [1]
                </button>
              )}
              {phase === "answering" && !reduceMotion && (
                <motion.span
                  aria-hidden="true"
                  className="ml-1 inline-block h-3 w-px translate-y-0.5 bg-cyan-200/80"
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 0.7, repeat: Infinity }}
                />
              )}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {demos.map((item, index) => (
              <button
                key={item.question}
                type="button"
                aria-pressed={index === activeIndex}
                onClick={() => selectDemo(index)}
                className={`cream-pill-button rounded-full border px-2.5 py-1.5 text-[10px] transition ${
                  index === activeIndex
                    ? "border-cyan-100/20 bg-cyan-100/[0.08] text-cyan-100"
                    : "border-white/[0.07] text-slate-500 hover:border-white/15 hover:text-slate-300"
                }`}
              >
                {item.question}
              </button>
            ))}
          </div>
        </div>

        <div className="relative min-h-48 border-t border-white/[0.07] bg-white/[0.015] p-4 sm:p-6 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">Source evidence</p>
            <span className="font-mono text-[10px] text-slate-600">{demo.page}</span>
          </div>
          <AnimateSource phase={phase} demo={demo} reduceMotion={Boolean(reduceMotion)} />
        </div>
      </div>
    </motion.section>
  );
}

function AnimateSource({
  phase,
  demo,
  reduceMotion,
}: {
  phase: DemoPhase;
  demo: (typeof demos)[number];
  reduceMotion: boolean;
}) {
  if (phase !== "source") {
    return (
      <div className="mt-4 flex h-[155px] flex-col justify-center rounded-xl border border-dashed border-white/[0.07] px-4">
        <div className="flex items-center gap-2 text-slate-600">
          <span className="grid size-7 place-items-center rounded-lg border border-white/[0.06] bg-white/[0.025]">
            <FileText size={13} aria-hidden="true" />
          </span>
          <span className="text-xs">Citation opens the matching passage</span>
        </div>
        <div className="mt-4 space-y-2">
          <span className="block h-1 w-full rounded-full bg-white/[0.04]" />
          <span className="block h-1 w-4/5 rounded-full bg-white/[0.04]" />
          <span className="block h-1 w-3/5 rounded-full bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  return (
    <motion.article
      initial={reduceMotion ? false : { opacity: 0, x: 18, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 220, damping: 23 }}
      className="rag-demo-source-card mt-4 rounded-xl border border-cyan-100/15 bg-cyan-100/[0.035] p-4 shadow-[0_16px_50px_-34px_rgba(34,211,238,0.45)]"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-cyan-100/10 bg-cyan-100/[0.07] text-cyan-100">
          <FileText size={14} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-200">{demo.source}</p>
          <p className="mt-1 text-[10px] text-slate-500">{demo.detail}</p>
        </div>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200/10 bg-emerald-200/[0.05] px-2 py-1 text-[9px] text-emerald-100/80">
          <Check size={10} aria-hidden="true" />
          Matched
        </span>
      </div>
      <p className="mt-4 rounded-lg border-l-2 border-cyan-200/70 bg-black/15 px-3 py-2.5 text-[11px] leading-5 text-slate-300">
        “{demo.excerpt}”
      </p>
      <p className="mt-3 inline-flex items-center gap-1.5 text-[10px] text-slate-500">
        Source excerpt · {demo.page}
        <ArrowRight size={11} aria-hidden="true" />
      </p>
    </motion.article>
  );
}
