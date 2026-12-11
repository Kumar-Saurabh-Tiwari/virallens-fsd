"use client";

import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, BookOpen, CheckCircle2, FileText, LoaderCircle, MoreHorizontal, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { WorkspaceDocument } from "./types";
import DownloadRefinedPdfButton from "./DownloadRefinedPdfButton";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

interface DocumentCardProps {
  document: WorkspaceDocument;
  active?: boolean;
  selected?: boolean;
  completionPulse?: boolean;
  layoutPrefix?: string;
  onSelect?: (documentId: string) => void;
  onToggleSelection?: (documentId: string) => void;
  onDelete?: (document: WorkspaceDocument) => void;
  collapsed?: boolean;
}

export default function DocumentCard({
  document,
  active = false,
  selected = false,
  completionPulse = false,
  layoutPrefix = "document-card",
  onSelect,
  onToggleSelection,
  onDelete,
  collapsed = false,
}: DocumentCardProps) {
  const reduceMotion = useReducedMotion();
  if (collapsed) {
    return (
      <motion.div
        layout
        layoutId={`${layoutPrefix}-${document.documentId}`}
        className="group relative mx-auto size-11"
      >
        <button
          type="button"
          title={`${document.filename}${document.versionCount > 1 ? ` · v${document.versionNumber}` : ""}`}
          aria-label={`Open ${document.filename}`}
          aria-current={active ? "page" : undefined}
          onClick={() => onSelect?.(document.documentId)}
          className={`grid size-11 place-items-center rounded-xl border transition ${
            active
              ? "border-cyan-200/40 bg-cyan-100/10 text-cyan-100"
              : "border-transparent text-slate-400 hover:border-white/10 hover:bg-white/[0.05] hover:text-white"
          }`}
        >
          <FileText size={17} aria-hidden="true" />
          {document.versionCount > 1 && (
            <span className="absolute -right-1 -top-1 rounded-full border border-slate-950 bg-violet-300 px-1 text-[9px] font-bold leading-4 text-slate-950">
              v{document.versionNumber}
            </span>
          )}
          {selected && <span className="absolute bottom-1 right-1 size-1.5 rounded-full bg-cyan-200" />}
        </button>
        <button
          type="button"
          aria-label={`Delete ${document.filename} and all ${document.versionCount} versions`}
          title="Delete document and all versions"
          onClick={() => onDelete?.(document)}
          className="document-delete-button absolute -right-2 -top-2 z-10 grid size-7 place-items-center rounded-lg border opacity-100 transition focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
        >
          <Trash2 size={13} aria-hidden="true" />
        </button>
      </motion.div>
    );
  }

  return (
    <motion.article
      layout
      layoutId={`${layoutPrefix}-${document.documentId}`}
      initial={completionPulse && !reduceMotion ? { opacity: 0, scale: 0.98 } : false}
      animate={{
        opacity: 1,
        scale: 1,
        boxShadow: completionPulse && !reduceMotion
          ? ["0 0 0 0 rgba(52,211,153,0)", "0 0 28px 1px rgba(52,211,153,0.2)", "0 0 0 0 rgba(52,211,153,0)"]
          : "0 0 0 0 rgba(52,211,153,0)",
      }}
      transition={{
        layout: { type: "spring", stiffness: 280, damping: 30 },
        boxShadow: { duration: reduceMotion ? 0 : 1.4 },
      }}
      className={`workspace-document-card group rounded-2xl border p-3.5 transition-colors ${
        active
          ? "border-cyan-100/20 bg-cyan-100/[0.045]"
          : "border-white/[0.07] bg-white/[0.025] hover:border-cyan-100/20 hover:bg-white/[0.045]"
      }`}
    >
      <div className="flex items-start gap-2.5">
        {onToggleSelection !== undefined && document.status === "ready" && (
          <input
            aria-label={`Use ${document.filename} as chat context`}
            checked={selected}
            className="mt-1 size-4 shrink-0 accent-cyan-200"
            onChange={() => onToggleSelection(document.documentId)}
            type="checkbox"
          />
        )}
        <button
          type="button"
          onClick={() => onSelect?.(document.documentId)}
          className="min-w-0 flex-1 text-left"
          aria-current={active ? "page" : undefined}
        >
          <span className="flex items-center gap-2">
            {document.status === "ready" ? (
              <CheckCircle2 className="shrink-0 text-emerald-300" size={15} aria-hidden="true" />
            ) : document.status === "failed" ? (
              <AlertTriangle className="shrink-0 text-rose-300" size={15} aria-hidden="true" />
            ) : (
              <LoaderCircle className="shrink-0 animate-spin text-cyan-200 motion-reduce:animate-none" size={15} aria-hidden="true" />
            )}
            <span className="truncate text-sm font-medium text-slate-100">{document.filename}</span>
          </span>
          <span className="mt-1 block truncate pl-[23px] text-[11px] text-slate-500">
            {document.brief?.documentType ?? document.groupTitle}
          </span>
        </button>
        {document.versionCount > 1 && (
          <span className="shrink-0 rounded-md border border-violet-200/15 bg-violet-200/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-violet-100">
            v{document.versionNumber}
          </span>
        )}
        <button
          type="button"
          aria-label={`Delete ${document.filename} and all ${document.versionCount} versions`}
          title="Delete document and all versions"
          onClick={() => onDelete?.(document)}
          className="document-delete-button ml-auto grid size-8 shrink-0 place-items-center rounded-lg border opacity-100 transition focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>

      <p className="mt-3 line-clamp-2 text-xs leading-5 text-slate-400">
        {document.brief?.tldr ?? getStatusLabel(document.status)}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {document.pageCount > 0 && <MetaPill>{document.pageCount} pages</MetaPill>}
        {document.tableCount > 0 && <MetaPill>{document.tableCount} tables</MetaPill>}
        {document.chunkCount > 0 && <MetaPill>{document.chunkCount} chunks</MetaPill>}
        {document.securityFlags.length > 0 && (
          <MetaPill tone="amber">
            <AlertTriangle size={11} aria-hidden="true" />
            {document.securityFlags.length} flag{document.securityFlags.length === 1 ? "" : "s"}
          </MetaPill>
        )}
      </div>

      {document.status === "ready" && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            className="inline-flex items-center text-xs font-medium text-cyan-200 transition hover:text-cyan-100"
            onClick={() => onSelect?.(document.documentId)}
          >
            <BookOpen className="mr-1.5" size={13} aria-hidden="true" />
            Brief
          </button>
          <a
            className="inline-flex text-xs font-medium text-slate-400 underline-offset-4 transition hover:text-cyan-100 hover:underline"
            href={`${apiBaseUrl}/api/documents/${document.documentId}/file`}
            rel="noopener noreferrer"
            target="_blank"
            onClick={(event) => event.stopPropagation()}
          >
            <FileText className="mr-1.5" size={13} aria-hidden="true" />
            Open original
          </a>
          <details className="relative" onClick={(event) => event.stopPropagation()}>
            <summary
              aria-label={`More actions for ${document.filename}`}
              className="grid size-7 cursor-pointer list-none place-items-center rounded-lg border border-white/[0.07] text-slate-400 transition hover:bg-white/[0.06] hover:text-white [&::-webkit-details-marker]:hidden"
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </summary>
            <div className="absolute right-0 top-full z-30 mt-1 min-w-48 rounded-xl border border-white/10 bg-[#0b0e16]/95 p-1 shadow-xl">
              <DownloadRefinedPdfButton
                documentId={document.documentId}
                filename={document.filename}
                versionNumber={document.versionNumber}
                variant="menu"
              />
            </div>
          </details>
        </div>
      )}
    </motion.article>
  );
}

function MetaPill({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "slate" | "amber";
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
        tone === "amber"
          ? "border-amber-200/15 bg-amber-200/[0.05] text-amber-100"
          : "border-white/[0.06] bg-white/[0.03] text-slate-400"
      }`}
    >
      {children}
    </span>
  );
}

function getStatusLabel(status: WorkspaceDocument["status"]): string {
  switch (status) {
    case "uploading":
      return "Upload accepted · preparing your document";
    case "parsing_tables":
      return "Reading text and tables";
    case "chunking":
      return "Preparing document sections";
    case "embedding":
      return "Creating local search embeddings";
    case "briefing":
      return "Generating the structured document brief";
    case "ready":
      return "Document is ready";
    case "failed":
      return "Processing failed";
  }
}
