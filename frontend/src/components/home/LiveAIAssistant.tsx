"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Check, ChevronDown, Sparkles, X } from "lucide-react";
import Link from "next/link";

const samples = [
  {
    prompt: "How does DocuLens prevent hallucinations?",
    answer:
      "DocuLens grounds answers in retrieved document passages, attaches citations to the evidence, and abstains when the source material cannot support a response.",
    source: "Grounded answers · Safety controls",
    excerpt: "When retrieved evidence is insufficient, the assistant should clearly say so rather than invent a response.",
  },
  {
    prompt: "What happens when I upload v2 of a file?",
    answer:
      "The new upload is grouped with its earlier version. You can compare revisions, inspect what changed, and keep each answer tied to the correct source.",
    source: "Document library · Version history",
    excerpt: "New versions remain connected to the same document group so revisions can be reviewed side by side.",
  },
  {
    prompt: "Show me table extraction + refined PDF export",
    answer:
      "DocuLens preserves table headers and row relationships, then lets you turn verified findings into a clean Refined PDF with source citations.",
    source: "Extraction · Refined PDF",
    excerpt: "Structured table data stays associated with its headers and source pages through export.",
  },
];

type DemoPhase = "idle" | "searching" | "answering" | "done";

export default function LiveAIAssistant() {
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [demoRun, setDemoRun] = useState(0);
  const [phase, setPhase] = useState<DemoPhase>("idle");
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);
  const activeSample = selected === null ? null : samples[selected];

  useEffect(() => {
    if (selected === null || !activeSample) return;
    let interval: number | undefined;
    let cancelled = false;

    const timeout = window.setTimeout(() => {
      if (cancelled) return;
      setPhase("answering");
      if (reduceMotion) {
        setStreamedAnswer(activeSample.answer);
        setPhase("done");
        return;
      }
      let position = 0;
      interval = window.setInterval(() => {
        if (cancelled) return;
        position = Math.min(position + 3, activeSample.answer.length);
        setStreamedAnswer(activeSample.answer.slice(0, position));
        if (position === activeSample.answer.length) {
          window.clearInterval(interval);
          setPhase("done");
        }
      }, 18);
    }, reduceMotion ? 0 : 650);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [activeSample, demoRun, reduceMotion, selected]);

  function chooseSample(index: number): void {
    setSelected(index);
    setDemoRun((current) => current + 1);
    setPhase("searching");
    setSourceOpen(false);
    setStreamedAnswer("");
  }

  return (
    <div className="fixed bottom-5 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-7 sm:right-7">
      <AnimatePresence>
        {open && (
          <motion.section
            key="ai-mini-popup"
            role="dialog"
            aria-label="Try the DocuLens AI demo"
            initial={reduceMotion ? false : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 10, scale: 0.98 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 25 }}
            className="surface-glass w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl shadow-[0_24px_80px_-28px_rgba(20,17,15,0.42)]"
          >
            <header className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-xl bg-accent/10 text-accent">
                  <Sparkles size={15} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-foreground">Ask DocuLens AI</p>
                  <p className="mt-0.5 text-[9px] text-muted">A live, local product preview</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close AI demo"
                onClick={() => setOpen(false)}
                className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-accent/10 hover:text-foreground"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </header>

            <div className="space-y-3 p-4">
              <p className="text-[10px] font-medium text-muted">Choose a sample question</p>
              <div className="flex flex-col gap-1.5">
                {samples.map((sample, index) => (
                  <button
                    key={sample.prompt}
                    type="button"
                    aria-pressed={selected === index}
                    onClick={() => chooseSample(index)}
                    className={`rounded-lg border px-3 py-2 text-left text-[10px] leading-4 transition ${
                      selected === index
                        ? "border-accent/35 bg-accent/5 text-foreground"
                        : "border-border bg-surface-raised text-muted hover:border-accent/30 hover:text-foreground"
                    }`}
                  >
                    {sample.prompt}
                  </button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                {phase !== "idle" && (
                  <motion.div
                    key={`${selected}-${phase === "searching" ? "searching" : "answer"}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                    className="rounded-xl border border-border bg-surface-raised p-3"
                  >
                    {phase === "searching" ? (
                      <p role="status" className="flex items-center gap-2 text-[10px] font-medium text-accent">
                        <motion.span
                          className="size-1.5 rounded-full bg-accent"
                          animate={reduceMotion ? undefined : { opacity: [0.35, 1, 0.35], scale: [0.8, 1.15, 0.8] }}
                          transition={reduceMotion ? undefined : { duration: 0.9, repeat: Infinity }}
                        />
                        Searching 14 chunks...
                      </p>
                    ) : (
                      <>
                        <p className="text-[10px] leading-[1.65] text-foreground">
                          {streamedAnswer}
                          {phase === "answering" && !reduceMotion && (
                            <motion.span
                              aria-hidden="true"
                              className="ml-0.5 inline-block h-3 w-px bg-accent align-middle"
                              animate={{ opacity: [0.2, 1, 0.2] }}
                              transition={{ duration: 0.7, repeat: Infinity }}
                            />
                          )}
                          {phase === "done" && (
                            <button
                              type="button"
                              aria-expanded={sourceOpen}
                              onClick={() => setSourceOpen((value) => !value)}
                              className="ml-1 inline-flex -translate-y-px items-center gap-0.5 rounded-full border border-accent/25 bg-accent/10 px-1.5 py-0.5 align-middle text-[9px] font-semibold text-accent hover:bg-accent/15"
                            >
                              [1]
                              <ChevronDown size={9} aria-hidden="true" className={sourceOpen ? "rotate-180" : ""} />
                            </button>
                          )}
                        </p>
                        {sourceOpen && activeSample && (
                          <div className="mt-2 rounded-lg border-l-2 border-accent bg-accent/5 px-2.5 py-2">
                            <p className="text-[9px] font-semibold text-foreground">{activeSample.source}</p>
                            <p className="mt-1 text-[9px] leading-4 text-muted">“{activeSample.excerpt}”</p>
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <Link
                href="/workspace"
                className="cream-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-[10px] font-semibold text-white"
              >
                Open Full Workspace
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        whileHover={reduceMotion ? undefined : { y: -2 }}
        whileTap={reduceMotion ? undefined : { scale: 0.98 }}
        className="ai-launcher-ring relative isolate inline-flex items-center gap-2 rounded-full p-[1.5px] shadow-[0_12px_36px_-12px_rgba(184,80,43,0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <span className="relative inline-flex items-center gap-2.5 rounded-full bg-surface-raised px-4 py-3 text-xs font-semibold text-foreground backdrop-blur-xl">
          <motion.span
            aria-hidden="true"
            animate={reduceMotion ? undefined : { rotate: [0, 12, -8, 0], scale: [1, 1.12, 1] }}
            transition={reduceMotion ? undefined : { duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
            className="text-accent"
          >
            {open ? <Check size={15} /> : <Sparkles size={15} />}
          </motion.span>
          {open ? "Close AI Demo" : "Try Live AI Demo"}
        </span>
      </motion.button>
    </div>
  );
}
