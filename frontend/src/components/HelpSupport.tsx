"use client";

import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { createPortal } from "react-dom";
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  ClipboardCopy,
  FileText,
  LifeBuoy,
  LockKeyhole,
  Mail,
  MessageCircleQuestion,
  SearchCheck,
  X,
} from "lucide-react";

const faqs = [
  {
    question: "Which file formats can I upload?",
    answer: "DocuLens currently supports PDF, DOCX, TXT, and Markdown files up to 25 MB each.",
  },
  {
    question: "How does document version control work?",
    answer:
      "Uploading a newer copy creates a version in the same document group. Compare versions to review changed sections while keeping earlier copies available.",
  },
  {
    question: "Who can see my documents, and how do I delete them?",
    answer:
      "Documents are scoped to your account. Delete a document from your workspace library to remove its stored file and extracted content.",
  },
];

const quickStart = [
  { icon: FileText, title: "Upload a file", detail: "Add a PDF or DOCX to your private library." },
  { icon: SearchCheck, title: "Ask grounded questions", detail: "Get answers supported by passages in your files." },
  { icon: BookOpenCheck, title: "Inspect & export", detail: "Open citations, compare versions, or export a Refined PDF." },
];

interface HelpSupportProps {
  compact?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
}

export default function HelpSupport({
  compact = false,
  open: controlledOpen,
  onOpenChange,
  showTrigger = true,
}: HelpSupportProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (controlledOpen === undefined) {
        setInternalOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [controlledOpen, onOpenChange],
  );
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  async function copyEmail(): Promise<void> {
    try {
      await navigator.clipboard.writeText("hello@skumar.space");
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2200);
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      {showTrigger && (
        <button
          type="button"
          aria-label="Help & Support"
          title="Help & Support"
          onClick={() => setOpen(true)}
          className={`cream-button-glass inline-flex items-center gap-2 rounded-xl border border-border bg-surface text-xs font-medium text-foreground shadow-sm transition hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
            compact ? "size-10 justify-center" : "px-3 py-2"
          }`}
        >
          <LifeBuoy size={15} aria-hidden="true" />
          {!compact && <span>Help &amp; Support</span>}
        </button>
      )}

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-stone-950/45 p-4 backdrop-blur-sm sm:p-6"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-labelledby="help-support-title"
              initial={reduceMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.99 }}
              transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 26 }}
              className="surface-glass relative my-auto w-full max-w-3xl overflow-hidden rounded-[1.75rem] text-foreground"
            >
              <header className="flex items-start justify-between gap-5 border-b border-border px-5 py-5 sm:px-7">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-accent">
                    We&apos;re here to help
                  </p>
                  <h2 id="help-support-title" className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                    Help &amp; Support
                  </h2>
                  <p className="mt-1 text-sm text-muted">Everything you need to get more from your documents.</p>
                </div>
                <button
                  type="button"
                  aria-label="Close Help & Support"
                  onClick={() => setOpen(false)}
                  className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface-raised text-muted transition hover:text-foreground"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </header>

              <div className="grid max-h-[min(74vh,720px)] gap-6 overflow-y-auto p-5 sm:p-7 lg:grid-cols-[0.92fr_1.08fr]">
                <div className="space-y-6">
                  <section aria-labelledby="quick-start-title">
                    <h3 id="quick-start-title" className="flex items-center gap-2 text-sm font-semibold">
                      <span className="icon-frame grid size-8 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
                        <BookOpenCheck size={15} aria-hidden="true" />
                      </span>
                      Quick start
                    </h3>
                    <ol className="mt-4 space-y-3">
                      {quickStart.map(({ icon: Icon, title, detail }, index) => (
                        <li key={title} className="flex gap-3">
                          <span className="icon-frame grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface-raised text-accent-secondary">
                            <Icon size={16} aria-hidden="true" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold">{index + 1}. {title}</p>
                            <p className="mt-1 text-xs leading-5 text-muted">{detail}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>

                  <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="contact-title">
                    <h3 id="contact-title" className="flex items-center gap-2 text-sm font-semibold">
                      <span className="icon-frame grid size-8 place-items-center rounded-xl border border-accent-secondary/20 bg-accent-secondary/10 text-accent-secondary">
                        <Mail size={15} aria-hidden="true" />
                      </span>
                      Direct support
                    </h3>
                    <p className="mt-3 break-all text-sm font-medium">hello@skumar.space</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyEmail()}
                        className="cream-button-glass inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium transition hover:border-accent/40"
                      >
                        {copyState === "copied" ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />}
                        Copy Email
                      </button>
                      <a
                        href="mailto:hello@skumar.space"
                        className="cream-button-primary inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white transition hover:brightness-95"
                      >
                        <Mail size={14} aria-hidden="true" />
                        Email Support
                      </a>
                      <AnimatePresence mode="wait">
                        {copyState !== "idle" && (
                          <motion.span
                            key={copyState}
                            role="status"
                            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-accent-secondary"
                          >
                            {copyState === "copied" ? "Copied!" : "Copy failed"}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  </section>
                </div>

                <section aria-labelledby="faq-title">
                  <h3 id="faq-title" className="flex items-center gap-2 text-sm font-semibold">
                    <span className="icon-frame grid size-8 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
                      <MessageCircleQuestion size={15} aria-hidden="true" />
                    </span>
                    Frequently asked questions
                  </h3>
                  <div className="mt-4 space-y-2">
                    {faqs.map((faq, index) => {
                      const expanded = activeFaq === index;
                      const answerId = `faq-answer-${index}`;
                      return (
                        <div key={faq.question} className="overflow-hidden rounded-xl border border-border bg-surface-raised">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-controls={answerId}
                            onClick={() => setActiveFaq(expanded ? null : index)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-semibold"
                          >
                            <span>{faq.question}</span>
                            <ChevronDown
                              size={15}
                              aria-hidden="true"
                              className={`shrink-0 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
                            />
                          </button>
                          <AnimatePresence initial={false}>
                            {expanded && (
                              <motion.div
                                id={answerId}
                                initial={reduceMotion ? false : { opacity: 0, scaleY: 0.96, y: -4 }}
                                animate={{ opacity: 1, scaleY: 1, y: 0 }}
                                exit={{ opacity: 0, scaleY: 0.96, y: -4 }}
                                transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
                                style={{ transformOrigin: "top" }}
                                className="origin-top overflow-hidden"
                              >
                                <p className="border-t border-border px-4 py-3 text-xs leading-5 text-muted">
                                  {faq.answer}
                                </p>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-border bg-surface px-3.5 py-3 text-xs leading-5 text-muted">
                    <LockKeyhole className="mt-0.5 shrink-0 text-accent" size={14} aria-hidden="true" />
                    Your answers stay grounded in the documents you choose.
                  </div>
                </section>
              </div>
            </motion.section>
          </motion.div>
        )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
