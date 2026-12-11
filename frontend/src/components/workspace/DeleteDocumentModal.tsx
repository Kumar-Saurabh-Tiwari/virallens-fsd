"use client";

import { motion, useReducedMotion } from "framer-motion";
import { LoaderCircle, ShieldAlert, Trash2, X } from "lucide-react";
import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import type { WorkspaceDocument } from "./types";

interface DeleteDocumentModalProps {
  document: WorkspaceDocument;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteDocumentModal({
  document,
  deleting,
  onCancel,
  onConfirm,
}: DeleteDocumentModalProps) {
  const reduceMotion = useReducedMotion();
  const dialogRef = useRef<HTMLElement>(null);
  const totalChunkCount = document.totalChunkCount ?? document.chunkCount;

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <motion.div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
        if (event.target === event.currentTarget && !deleting) {
          onCancel();
        }
      }}
    >
      <motion.section
        role="alertdialog"
        tabIndex={-1}
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="delete-document-title"
        aria-describedby="delete-document-description"
        className="surface-glass w-full max-w-md overflow-hidden rounded-3xl border p-6 shadow-2xl"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 8 }}
        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 26 }}
      >
        <div className="flex items-start justify-between gap-4">
          <span className="delete-document-icon grid size-11 shrink-0 place-items-center rounded-2xl border border-red-500/20 bg-red-500/[0.08]">
            <ShieldAlert size={20} aria-hidden="true" />
          </span>
          <button
            type="button"
            aria-label="Close delete confirmation"
            disabled={deleting}
            onClick={onCancel}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <h2 id="delete-document-title" className="mt-4 text-lg font-semibold text-foreground">
          Permanently delete this document?
        </h2>
        <p className="mt-2 break-words text-sm font-medium text-foreground">{document.filename}</p>
        <p className="mt-2 text-xs text-muted">
          {document.versionCount} version{document.versionCount === 1 ? "" : "s"} ·{" "}
          {totalChunkCount} vector chunk{totalChunkCount === 1 ? "" : "s"}
        </p>
        <p id="delete-document-description" className="mt-4 text-sm leading-6 text-muted">
          This permanently deletes the uploaded file, extracted sections, and all vector embeddings. This action cannot be undone.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="cream-button-glass rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-raised disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="document-delete-confirm inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-70"
          >
            {deleting ? (
              <>
                <LoaderCircle size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Purging files &amp; vectors...
              </>
            ) : (
              <>
                <Trash2 size={15} aria-hidden="true" />
                Delete Permanently
              </>
            )}
          </button>
        </div>
      </motion.section>
    </motion.div>
  );
}
