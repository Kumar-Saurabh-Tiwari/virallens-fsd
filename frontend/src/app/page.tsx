"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import {
  ArrowUpRight,
  FileDown,
  FileText,
  GitCompare,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Table,
} from "lucide-react";
import Link from "next/link";
import type { PointerEvent as ReactPointerEvent } from "react";
import FeatureMicroDemo from "../components/home/FeatureMicroDemo";
import LandingShowcase from "../components/home/LandingShowcase";
import LiveAIAssistant from "../components/home/LiveAIAssistant";
import RagPipeline from "../components/home/RagPipeline";
import HelpSupport from "../components/HelpSupport";
import ThemeSwitcher from "../components/ThemeSwitcher";

const features = [
  {
    icon: ShieldCheck,
    label: "Verified citations",
    detail: "Trace every answer to the exact passage and page that supports it.",
    tone: "terracotta",
  },
  {
    icon: LockKeyhole,
    label: "Private tenant isolation",
    detail: "Your documents and conversations stay scoped to your account.",
    tone: "amber",
  },
  {
    icon: GitCompare,
    label: "Version diffing",
    detail: "See what changed between revisions without losing the source context.",
    tone: "violet",
  },
  {
    icon: Table,
    label: "Table-aware parsing",
    detail: "Keep relationships between headers, rows, dates, and figures intact.",
    tone: "emerald",
  },
  {
    icon: FileDown,
    label: "Refined PDF export",
    detail: "Turn grounded findings into a clean, shareable intelligence brief.",
    tone: "terracotta",
  },
];

const containerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 150, damping: 25 },
  },
};

const headlineVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08, delayChildren: 0.12 },
  },
};

const headlineLineVariants = {
  hidden: { opacity: 0, y: "105%" },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 125, damping: 25 },
  },
};

export default function Home() {
  const reduceMotion = useReducedMotion();

  return (
    <main className="relative min-h-screen overflow-hidden bg-transparent px-5 py-6 text-foreground sm:px-8 sm:py-8 lg:px-14">
      <div aria-hidden="true" className="aurora pointer-events-none fixed inset-0 -z-10" />
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3" aria-label="DocuLens home">
            <span className="icon-frame grid size-10 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent shadow-sm">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-foreground">DocuLens</span>
          </Link>
          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-[11px] text-muted sm:inline-flex">
              <span className="size-1.5 rounded-full bg-accent shadow-[0_0_10px_rgba(194,89,52,0.35)]" />
              Private document intelligence
            </span>
            <HelpSupport />
            <ThemeSwitcher />
          </nav>
        </header>

        <section className="grid items-center gap-12 pb-16 pt-16 sm:pt-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14 lg:pb-20 lg:pt-24">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 170, damping: 23, delay: 0.05 }}
          >
            <p className="mb-5 inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.19em] text-cyan-100/80">
              <span className="h-px w-6 bg-cyan-100/60" />
              YOUR KNOWLEDGE, IN FOCUS
            </p>
            <motion.h1
              aria-label="Find the answer. Keep the source."
              variants={headlineVariants}
              initial={reduceMotion ? false : "hidden"}
              animate={reduceMotion ? undefined : "visible"}
              className="max-w-xl text-[2.8rem] font-semibold leading-[1.06] tracking-[-0.055em] sm:text-6xl xl:text-[4.25rem]"
            >
              <motion.span variants={headlineLineVariants} className="block overflow-hidden pb-1">
                <span className="block">Find the answer.</span>
              </motion.span>
              <motion.span variants={headlineLineVariants} className="mt-1 block overflow-hidden pb-1">
                <span
                  data-shimmer="Keep the source."
                  className="accent-shimmer block bg-gradient-to-r from-accent via-accent-secondary to-accent bg-clip-text text-transparent"
                >
                  Keep the source.
                </span>
              </motion.span>
            </motion.h1>
            <p className="mt-6 max-w-lg text-sm leading-[1.68] text-slate-400 sm:text-base">
              Explore contracts, reports, and manuals with clear answers connected to the exact evidence behind them.
            </p>
            <div className="mt-8">
              <MagneticCta reduceMotion={Boolean(reduceMotion)} />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] text-slate-600 sm:text-[11px]">
              <span>PDF, DOCX, TXT, Markdown</span>
              <span aria-hidden="true" className="size-1 rounded-full bg-slate-700" />
              <span>Private by design</span>
            </div>
          </motion.div>

          <LandingShowcase />
        </section>

        <RagPipeline />

        <motion.section
          variants={containerVariants}
          initial={reduceMotion ? false : "hidden"}
          whileInView={reduceMotion ? undefined : "visible"}
          viewport={{ once: true, amount: 0.22 }}
          aria-labelledby="features-heading"
          className="pb-16"
        >
          <motion.div variants={itemVariants} className="mb-5 flex items-end justify-between gap-5">
            <div>
              <p className="text-[10px] font-medium tracking-[0.17em] text-muted">A CLEARER WAY TO WORK</p>
              <h2 id="features-heading" className="mt-2 text-xl font-medium tracking-tight text-foreground sm:text-2xl">
                Built around the documents that matter.
              </h2>
            </div>
            <span className="hidden text-xs text-muted sm:block">Explore with confidence</span>
          </motion.div>
          <div className="grid gap-3 md:grid-cols-6">
            {features.map(({ icon: Icon, label, detail, tone }, index) => (
              <motion.article
                key={label}
                variants={itemVariants}
                whileHover={reduceMotion ? undefined : { y: -3, scale: 1.005 }}
                transition={{ type: "spring", stiffness: 220, damping: 26 }}
                className={`surface-glass group relative overflow-hidden rounded-2xl p-5 transition-shadow hover:shadow-[0_18px_48px_-32px_rgba(194,89,52,0.3)] sm:p-6 ${
                  index < 2 ? "md:col-span-3" : "md:col-span-2"
                }`}
              >
                <span
                  className={`icon-frame grid size-11 place-items-center rounded-xl border shadow-sm ${
                    tone === "violet"
                      ? "border-violet-300/30 bg-violet-400/10 text-violet-800 dark:text-violet-200"
                      : tone === "emerald"
                        ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-800 dark:text-emerald-200"
                        : tone === "amber"
                          ? "border-amber-400/30 bg-amber-400/10 text-amber-800 dark:text-amber-200"
                          : "border-accent/25 bg-accent/10 text-accent"
                  }`}
                >
                  <Icon size={17} aria-hidden="true" />
                </span>
                <p className="mt-5 text-sm font-medium text-foreground">{label}</p>
                <p className="mt-2 max-w-sm text-xs leading-5 text-muted">{detail}</p>
                <FeatureMicroDemo index={index} />
                <span className="absolute right-5 top-6 font-mono text-[10px] text-muted/70">0{index + 1}</span>
              </motion.article>
            ))}
          </div>
        </motion.section>

        <footer className="flex flex-col gap-3 border-t border-border py-5 text-[10px] text-muted sm:flex-row sm:items-center sm:justify-between sm:text-xs">
          <span>Thoughtful answers, with evidence.</span>
          <span>DocuLens · Your source, always in view.</span>
          <HelpSupport />
        </footer>
      </div>
      <LiveAIAssistant />
    </main>
  );
}

function MagneticCta({ reduceMotion }: { reduceMotion: boolean }) {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 200, damping: 25, mass: 0.45 });
  const y = useSpring(rawY, { stiffness: 200, damping: 25, mass: 0.45 });

  return (
    <motion.div
      style={reduceMotion ? undefined : { x, y }}
      onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
        if (reduceMotion) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        rawX.set((event.clientX - (bounds.left + bounds.width / 2)) * 0.11);
        rawY.set((event.clientY - (bounds.top + bounds.height / 2)) * 0.13);
      }}
      onPointerLeave={() => {
        rawX.set(0);
        rawY.set(0);
      }}
      className="inline-flex"
    >
      <Link
        href="/workspace"
        className="cream-button-primary group inline-flex items-center gap-3 rounded-xl border border-accent/25 bg-accent px-5 py-3.5 text-sm font-semibold text-white shadow-[0_12px_60px_-28px_rgba(194,89,52,0.45)] transition-colors hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <motion.span
          className="cream-cta-icon icon-frame grid size-9 place-items-center rounded-xl border border-white/20 bg-white/10"
          animate={reduceMotion ? undefined : { y: [0, -1.5, 0], rotate: [0, 2, 0] }}
          transition={reduceMotion ? undefined : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          whileHover={reduceMotion ? undefined : { scale: 1.08, rotate: -4 }}
        >
          <FileText size={15} aria-hidden="true" />
        </motion.span>
        Open your workspace
        <ArrowUpRight className="text-cyan-100/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" size={15} aria-hidden="true" />
      </Link>
    </motion.div>
  );
}
