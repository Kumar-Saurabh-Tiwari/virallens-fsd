"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, FileText, Search, ShieldCheck, Sparkles, Upload } from "lucide-react";
import Link from "next/link";

const features = [
  { icon: Search, label: "Grounded answers", detail: "Responses linked to your sources" },
  { icon: ShieldCheck, label: "Private by design", detail: "Your documents stay yours" },
  { icon: FileText, label: "Source citations", detail: "Find the page behind every answer" },
];

export default function Home() {
  const reduceMotion = useReducedMotion();

  return (
    <main className="relative min-h-screen overflow-hidden px-6 py-8 text-white sm:px-10 lg:px-16">
      <div aria-hidden="true" className="aurora pointer-events-none fixed inset-0 -z-10" />
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl flex-col">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3" aria-label="DocuLens home">
            <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/[0.06] text-cyan-200">
              <Sparkles size={19} aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight">DocuLens</span>
          </Link>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300">
            Private document intelligence
          </span>
        </header>

        <section className="grid flex-1 items-center gap-14 py-20 lg:grid-cols-[1.05fr_0.95fr]">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.6 }}
          >
            <p className="mb-5 text-sm font-medium tracking-wide text-cyan-200">YOUR KNOWLEDGE, IN FOCUS</p>
            <h1 className="max-w-2xl text-5xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-6xl">
              Get to the answer.
              <span className="block bg-gradient-to-r from-cyan-200 to-violet-300 bg-clip-text text-transparent">
                Keep the source.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
              A clear, citation-first workspace for asking questions across your documents.
            </p>
            <Link
              href="/workspace"
              className="mt-9 inline-flex items-center gap-3 rounded-xl border border-white/15 bg-white/[0.08] px-5 py-3.5 text-sm font-medium shadow-[0_12px_60px_-24px_rgba(34,211,238,0.5)] transition hover:border-cyan-200/40 hover:bg-white/[0.12]"
            >
              <Upload size={17} aria-hidden="true" />
              Start with your documents
              <ArrowUpRight size={16} aria-hidden="true" className="text-slate-400" />
            </Link>
            <p className="mt-3 text-xs text-slate-500">PDF, DOCX, TXT, and Markdown · Your files remain private</p>
          </motion.div>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.65, delay: reduceMotion ? 0 : 0.12 }}
            className="rounded-3xl border border-white/10 bg-slate-950/50 p-5 shadow-2xl shadow-cyan-950/20 backdrop-blur-2xl sm:p-7"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-5">
              <div>
                <p className="text-sm font-medium text-slate-100">A more grounded way to explore</p>
                <p className="mt-1 text-xs text-slate-500">Built around your source material</p>
              </div>
              <span className="rounded-lg border border-cyan-100/10 bg-cyan-100/[0.06] p-2 text-cyan-200">
                <FileText size={17} aria-hidden="true" />
              </span>
            </div>
            <div className="space-y-3 pt-5">
              {features.map(({ icon: Icon, label, detail }, index) => (
                <div
                  className="flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4"
                  key={label}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-cyan-100">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-100">{label}</p>
                    <p className="mt-1 text-xs text-slate-400">{detail}</p>
                  </div>
                  <span className="text-xs tabular-nums text-slate-600">0{index + 1}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </section>

        <footer className="flex items-center justify-between border-t border-white/[0.08] py-5 text-xs text-slate-500">
          <span>Thoughtful answers, with evidence.</span>
          <span>DocuLens · 2026</span>
        </footer>
      </div>
    </main>
  );
}
