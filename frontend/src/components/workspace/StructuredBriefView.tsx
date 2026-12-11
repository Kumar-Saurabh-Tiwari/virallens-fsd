"use client";

import { motion, useReducedMotion } from "framer-motion";
import { BookOpen, CheckCircle2, FileText, ShieldAlert, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { WorkspaceDocument } from "./types";
import DownloadRefinedPdfButton from "./DownloadRefinedPdfButton";
import InfoPopover from "./InfoPopover";

interface StructuredBriefViewProps {
  document: WorkspaceDocument;
  onAsk: (question: string) => void;
  onInspect: () => void;
  onDelete: () => void;
}

export default function StructuredBriefView({
  document,
  onAsk,
  onInspect,
  onDelete,
}: StructuredBriefViewProps) {
  const reduceMotion = useReducedMotion();
  const brief = document.brief;
  const flagged = document.securityFlags.length > 0;

  return (
    <motion.section
      key={document.documentId}
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 190, damping: 24 }}
      className="structured-brief overflow-hidden rounded-3xl border border-white/[0.09] bg-slate-950/40 backdrop-blur-2xl"
      aria-labelledby="brief-heading"
    >
      <header className="flex flex-col justify-between gap-4 border-b border-white/[0.07] p-5 sm:flex-row sm:items-center sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="shrink-0 text-cyan-100/80" aria-hidden="true" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-100/70">
              Structured intelligence
            </p>
          </div>
          <h2 id="brief-heading" className="mt-2 truncate text-lg font-semibold text-slate-100">
            {document.filename}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {brief !== null && <Badge tone="cyan">{brief.documentType}</Badge>}
        <span className="inline-flex items-center gap-1">
          <Badge tone="violet">v{document.versionNumber} · Active</Badge>
          <InfoPopover
            title="Active version"
            description="Only the latest active version is included in AI retrieval. Earlier versions stay available for comparison but are excluded from new answers."
            tip="Use Compare Versions to review what changed before asking questions about the latest copy."
          />
        </span>
          {document.pageCount > 0 && <Badge>{document.pageCount} pages</Badge>}
          <Badge>{document.tableCount} tables</Badge>
        <span className="inline-flex items-center gap-1">
          <Badge tone={flagged ? "amber" : "emerald"}>
            {flagged ? (
              <ShieldAlert size={12} aria-hidden="true" />
            ) : (
              <ShieldCheck size={12} aria-hidden="true" />
            )}
            {flagged ? "Injection Pattern Sanitized" : "Verified Clean"}
          </Badge>
          <InfoPopover
            title="Document security"
            description="DocuLens scans source text for known prompt-injection indicators and XML-escapes retrieved passages inside source tags, treating document content as untrusted evidence."
            tip="A security flag calls out suspicious patterns; it does not mean the file was modified."
          />
        </span>
        {document.status === "ready" && (
          <DownloadRefinedPdfButton
            documentId={document.documentId}
            filename={document.filename}
            versionNumber={document.versionNumber}
          />
        )}
        <button
          type="button"
          aria-label={`Delete ${document.filename} and all ${document.versionCount} versions`}
          title="Delete document and all versions"
          onClick={onDelete}
          className="document-delete-button inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition"
        >
          <Trash2 size={13} aria-hidden="true" />
          <span className="hidden sm:inline">Delete</span>
        </button>
          <button
            type="button"
            onClick={onInspect}
            className="cream-button-glass inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-xs font-medium text-cyan-100 transition hover:border-cyan-100/25 hover:bg-cyan-100/[0.05]"
          >
            <BookOpen size={13} aria-hidden="true" />
            Inspect document
          </button>
        </div>
      </header>

      {brief === null ? (
        <div className="p-6 text-sm text-slate-400" role={document.status === "failed" ? "alert" : "status"}>
          {document.status === "failed"
            ? "Document processing failed. Check the service logs and upload the file again."
            : "The structured brief will appear here when the scan is complete."}
        </div>
      ) : (
        <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-5">
            <section className="rounded-2xl border border-cyan-100/10 bg-gradient-to-br from-cyan-100/[0.055] to-indigo-300/[0.025] p-5">
              <div className="flex items-center gap-2">
                <FileText size={14} className="text-cyan-100/70" aria-hidden="true" />
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-100/70">
                  Executive TL;DR
                </h3>
              </div>
              <p className="mt-3 text-sm leading-7 text-slate-200">{brief.tldr}</p>
            </section>

            {brief.keyMetrics.length > 0 && (
              <section>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Key metrics
                </h3>
                <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                  {brief.keyMetrics.map((metric) => (
                    <div
                      className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3"
                      key={`${metric.label}-${metric.value}`}
                    >
                      <dt className="text-[10px] text-slate-500">{metric.label}</dt>
                      <dd className="mt-1 text-sm font-medium text-slate-200">{metric.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>

          <div className="space-y-5">
            {brief.keyEntities.length > 0 && (
              <section>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Key entities
                </h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {brief.keyEntities.map((entity) => (
                    <li
                      className="rounded-full border border-white/[0.08] bg-white/[0.035] px-3 py-1.5 text-xs text-slate-300"
                      key={entity}
                    >
                      {entity}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {brief.suggestedQuestions.length > 0 && (
              <section>
                <div className="flex items-center gap-2">
                  <Sparkles size={12} className="text-cyan-100/70" aria-hidden="true" />
                  <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Instant deep-dive prompts
                  </h3>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {brief.suggestedQuestions.slice(0, 3).map((question) => (
                    <button
                      className="cream-button-glass group flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-left text-xs leading-5 text-slate-300 transition hover:border-cyan-100/20 hover:bg-cyan-100/[0.035] hover:text-cyan-50"
                      key={question}
                      onClick={() => onAsk(question)}
                      type="button"
                    >
                      <span className="mt-0.5 shrink-0 text-cyan-100/60">↗</span>
                      {question}
                    </button>
                  ))}
                </div>
              </section>
            )}

            <p className="flex items-center gap-2 text-[10px] text-slate-600">
              <CheckCircle2 size={12} aria-hidden="true" />
              {document.chunkCount} extracted sections available in the reader
            </p>
          </div>
        </div>
      )}
    </motion.section>
  );
}

function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: "slate" | "cyan" | "violet" | "emerald" | "amber";
}) {
  const tones = {
    slate: "border-white/[0.07] bg-white/[0.025] text-slate-400",
    cyan: "border-cyan-100/15 bg-cyan-100/[0.05] text-cyan-100",
    violet: "border-violet-200/15 bg-violet-200/[0.05] text-violet-100",
    emerald: "border-emerald-200/15 bg-emerald-200/[0.05] text-emerald-100",
    amber: "border-amber-200/15 bg-amber-200/[0.05] text-amber-100",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] ${tones[tone]}`}>
      {children}
    </span>
  );
}
