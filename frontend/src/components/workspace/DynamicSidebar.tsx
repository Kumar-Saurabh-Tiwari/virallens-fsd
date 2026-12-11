"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlignLeft,
  AlertTriangle,
  ChevronLeft,
  FileText,
  Filter,
  LoaderCircle,
  Plus,
  Search,
  X,
} from "lucide-react";
import DocumentCard from "./DocumentCard";
import DocumentScanVisualizer from "./DocumentScanVisualizer";
import UploadScanProgress, { type UploadProgressActivity } from "./UploadScanProgress";
import HelpSupport from "../HelpSupport";
import UserProfileButton from "./UserProfileButton";
import type { UploadJob, UserProfile, WorkspaceDocument } from "./types";

type DocumentFilter = "All" | "Tables" | "Multi-Version" | "Flagged";

interface DynamicSidebarProps {
  documents: WorkspaceDocument[];
  uploadJob: UploadJob | null;
  uploadStartedAt: number | null;
  uploadActivity: UploadProgressActivity | null;
  user: UserProfile;
  activeDocumentId: string | null;
  selectedDocumentIds: string[];
  mobileOpen: boolean;
  onMobileClose: () => void;
  onSelectDocument: (documentId: string) => void;
  onToggleSelection: (documentId: string) => void;
  onDeleteDocument: (document: WorkspaceDocument) => void;
  onUploadClick: () => void;
  onDropFile: (file: File) => void;
  onOpenProfile: () => void;
}

export default function DynamicSidebar({
  documents,
  uploadJob,
  uploadStartedAt,
  uploadActivity,
  user,
  activeDocumentId,
  selectedDocumentIds,
  mobileOpen,
  onMobileClose,
  onSelectDocument,
  onToggleSelection,
  onDeleteDocument,
  onUploadClick,
  onDropFile,
  onOpenProfile,
}: DynamicSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const reduceMotion = useReducedMotion();
  const resizeStart = useRef<{ clientX: number; width: number } | null>(null);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent): void {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "[" && !typing) {
        event.preventDefault();
        setCollapsed((current) => !current);
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const selectedIds = useMemo(() => new Set(selectedDocumentIds), [selectedDocumentIds]);
  const activeDocument = documents.find((document) => document.documentId === activeDocumentId);
  const sidebarContent = (
    <SidebarPanel
      collapsed={collapsed}
      layoutPrefix="desktop-document-card"
      documents={documents}
      uploadJob={uploadJob}
      uploadStartedAt={uploadStartedAt}
      uploadActivity={uploadActivity}
      user={user}
      activeDocumentId={activeDocumentId}
      selectedIds={selectedIds}
      onToggleCollapsed={() => setCollapsed((current) => !current)}
      onSelectDocument={(documentId) => {
        onSelectDocument(documentId);
        onMobileClose();
      }}
      onToggleSelection={onToggleSelection}
      onDeleteDocument={onDeleteDocument}
      onUploadClick={onUploadClick}
      onDropFile={onDropFile}
      onOpenProfile={onOpenProfile}
    />
  );

  return (
    <>
      <motion.aside
        layout
        aria-label="Document workspace sidebar"
        className="relative hidden h-screen shrink-0 flex-col border-r border-white/[0.07] bg-[#090b12]/90 backdrop-blur-2xl lg:sticky lg:top-0 lg:flex"
        style={{ width: collapsed ? 68 : sidebarWidth }}
        transition={
          reduceMotion
            ? { layout: { duration: 0 } }
            : { layout: { type: "spring", stiffness: 280, damping: 32 } }
        }
      >
        {sidebarContent}
        {!collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={280}
            aria-valuemax={400}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            className="group absolute inset-y-0 -right-1 z-20 flex w-2 touch-none cursor-col-resize select-none items-center justify-center"
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                setSidebarWidth((current) =>
                  Math.min(400, Math.max(280, current + (event.key === "ArrowRight" ? 16 : -16))),
                );
              }
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              resizeStart.current = { clientX: event.clientX, width: sidebarWidth };
            }}
            onPointerMove={(event) => {
              if (resizeStart.current === null) {
                return;
              }
              const nextWidth = resizeStart.current.width + event.clientX - resizeStart.current.clientX;
              setSidebarWidth(Math.min(400, Math.max(280, nextWidth)));
            }}
            onPointerUp={() => {
              resizeStart.current = null;
            }}
          >
            <span className="h-14 w-px rounded-full bg-white/10 transition group-hover:bg-cyan-200/70" />
          </div>
        )}
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label="Close document sidebar"
              className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-sm"
              onClick={onMobileClose}
            />
            <motion.aside
              aria-label="Document workspace sidebar"
              className="relative z-10 flex h-full w-[min(88vw,360px)] flex-col border-r border-white/10 bg-[#090b12]/95 shadow-2xl backdrop-blur-2xl"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 300, damping: 32 }
              }
            >
              <button
                type="button"
                aria-label="Close sidebar"
                className="absolute right-3 top-3 z-20 grid size-8 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
                onClick={onMobileClose}
              >
                <X size={15} aria-hidden="true" />
              </button>
              <SidebarPanel
                collapsed={false}
                layoutPrefix="mobile-document-card"
                documents={documents}
                uploadJob={uploadJob}
                uploadStartedAt={uploadStartedAt}
                uploadActivity={uploadActivity}
                user={user}
                activeDocumentId={activeDocumentId}
                selectedIds={selectedIds}
                onToggleCollapsed={() => undefined}
                onSelectDocument={(documentId) => {
                  onSelectDocument(documentId);
                  onMobileClose();
                }}
                onToggleSelection={onToggleSelection}
                onDeleteDocument={(document) => {
                  onMobileClose();
                  onDeleteDocument(document);
                }}
                onUploadClick={() => {
                  onMobileClose();
                  onUploadClick();
                }}
                onDropFile={(file) => {
                  onMobileClose();
                  onDropFile(file);
                }}
                onOpenProfile={onOpenProfile}
              />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      {activeDocument !== undefined && (
        <span className="sr-only" aria-live="polite">
          Active document: {activeDocument.filename}
        </span>
      )}
    </>
  );
}

function isProcessingStatus(status: WorkspaceDocument["status"]): boolean {
  return (
    status === "uploading" ||
    status === "parsing_tables" ||
    status === "chunking" ||
    status === "embedding" ||
    status === "briefing"
  );
}

function SidebarPanel({
  collapsed,
  layoutPrefix,
  documents,
  uploadJob,
  uploadStartedAt,
  uploadActivity,
  user,
  activeDocumentId,
  selectedIds,
  onToggleCollapsed,
  onSelectDocument,
  onToggleSelection,
  onDeleteDocument,
  onUploadClick,
  onDropFile,
  onOpenProfile,
}: {
  collapsed: boolean;
  layoutPrefix: string;
  documents: WorkspaceDocument[];
  uploadJob: UploadJob | null;
  uploadStartedAt: number | null;
  uploadActivity: UploadProgressActivity | null;
  user: UserProfile;
  activeDocumentId: string | null;
  selectedIds: Set<string>;
  onToggleCollapsed: () => void;
  onSelectDocument: (documentId: string) => void;
  onToggleSelection: (documentId: string) => void;
  onDeleteDocument: (document: WorkspaceDocument) => void;
  onUploadClick: () => void;
  onDropFile: (file: File) => void;
  onOpenProfile: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<DocumentFilter>("All");
  const [dragging, setDragging] = useState(false);
  const filterOptions: DocumentFilter[] = ["All", "Tables", "Multi-Version", "Flagged"];
  const effectiveDocuments = documents.map((document) =>
    document.documentId === uploadJob?.documentId && isProcessingStatus(uploadJob.status)
      ? { ...document, status: uploadJob.status }
      : document,
  );
  const activeScans = effectiveDocuments.filter((document) => isProcessingStatus(document.status));
  const activeScanIds = new Set(activeScans.map((document) => document.documentId));
  const featuredDocumentId =
    uploadJob !== null && (uploadJob.status === "ready" || uploadJob.status === "failed")
      ? uploadJob.documentId
      : null;
  const uploadedDocument = effectiveDocuments.find((document) => document.documentId === uploadJob?.documentId);
  const libraryDocuments = effectiveDocuments.filter(
    (document) =>
      !activeScanIds.has(document.documentId) &&
      document.documentId !== featuredDocumentId,
  );
  const matches = libraryDocuments.filter((document) => {
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch =
      query.length === 0 ||
      document.filename.toLocaleLowerCase().includes(query) ||
      document.groupTitle.toLocaleLowerCase().includes(query);
    const matchesFilter =
      filter === "All" ||
      (filter === "Tables" && document.tableCount > 0) ||
      (filter === "Multi-Version" && document.versionCount > 1) ||
      (filter === "Flagged" && document.securityFlags.length > 0);
    return matchesSearch && matchesFilter;
  });
  const scanStartedAt = uploadStartedAt ?? 0;

  if (collapsed) {
    return (
      <>
        <div className="flex h-16 shrink-0 items-center justify-center border-b border-white/[0.07]">
          <button
            type="button"
            title="Expand sidebar ["
            aria-label="Expand document sidebar"
            onClick={onToggleCollapsed}
            className="grid size-10 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.035] text-cyan-100 transition hover:border-cyan-100/25 hover:bg-cyan-100/[0.07]"
          >
            <AlignLeft size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto py-4">
          <button
            type="button"
            title="Upload document"
            aria-label="Upload document"
            onClick={onUploadClick}
            className="cream-button-primary grid size-10 place-items-center rounded-xl bg-cyan-200 text-slate-950 transition hover:bg-cyan-100"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
          <div className="my-1 h-px w-8 bg-white/10" />
          {uploadActivity !== null && <UploadScanProgress activity={uploadActivity} variant="compact" />}
          {activeScans
            .filter((document) => document.documentId !== uploadActivity?.documentId)
            .map((document) => (
            <button
              key={document.documentId}
              type="button"
              title={`${document.filename} · ${document.status}`}
              aria-label={`Processing ${document.filename}`}
              onClick={() => onSelectDocument(document.documentId)}
              className="grid size-11 place-items-center rounded-xl border border-cyan-100/20 bg-cyan-100/[0.05] text-cyan-100"
            >
              <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            </button>
          ))}
          {uploadJob?.status === "failed" && (
            <button
              type="button"
              title={`${uploadJob.filename} · processing failed`}
              aria-label={`Processing failed for ${uploadJob.filename}`}
              onClick={() => onSelectDocument(uploadJob.documentId)}
              className="grid size-11 place-items-center rounded-xl border border-rose-200/20 bg-rose-200/[0.05] text-rose-200"
            >
              <AlertTriangle size={15} aria-hidden="true" />
            </button>
          )}
          {uploadJob?.status === "ready" && uploadedDocument !== undefined && (
            <DocumentCard
              document={uploadedDocument}
              active={uploadedDocument.documentId === activeDocumentId}
              selected={selectedIds.has(uploadedDocument.documentId)}
              collapsed
              layoutPrefix={layoutPrefix}
              onSelect={onSelectDocument}
              onDelete={onDeleteDocument}
            />
          )}
          {libraryDocuments.map((document) => (
            <DocumentCard
              key={document.documentId}
              document={document}
              active={document.documentId === activeDocumentId}
              selected={selectedIds.has(document.documentId)}
              collapsed
              layoutPrefix={layoutPrefix}
              onSelect={onSelectDocument}
              onDelete={onDeleteDocument}
            />
          ))}
          {documents.length === 0 && (
            <span className="grid size-10 place-items-center rounded-xl border border-dashed border-white/10 text-slate-700" title="No documents yet">
              <FileText size={16} aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="mt-auto flex shrink-0 flex-col items-center gap-2 border-t border-border p-2">
          <HelpSupport compact />
          <UserProfileButton user={user} onClick={onOpenProfile} compact />
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.07] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-cyan-100/10 bg-cyan-100/[0.05] text-cyan-100">
            <FileText size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-100">Document Vault</p>
            <p className="text-[10px] text-slate-500">{documents.length} documents</p>
          </div>
        </div>
        <button
          type="button"
          title="Collapse sidebar ["
          aria-label="Collapse document sidebar"
          onClick={onToggleCollapsed}
          className="hidden size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-white lg:grid"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
        {uploadActivity !== null && (
          <motion.section layout aria-label={`Live upload progress: ${uploadActivity.filename}`}>
            <UploadScanProgress activity={uploadActivity} />
          </motion.section>
        )}
        <AnimatePresence mode="popLayout" initial={false}>
          {activeScans
            .filter((document) => document.documentId !== uploadActivity?.documentId)
            .map((document) => (
          <motion.section
            key={`active-scan-${document.documentId}`}
            layout
            aria-label={`Active document scan: ${document.filename}`}
          >
            <div className="mb-2 flex items-center gap-2 px-1">
              <span className="size-1.5 animate-pulse rounded-full bg-cyan-200 motion-reduce:animate-none" />
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-100/75">
                Active scan
              </p>
            </div>
            <DocumentScanVisualizer
              documentId={document.documentId}
              filename={document.filename}
              status={document.status}
              startedAt={document.documentId === uploadJob?.documentId ? scanStartedAt : 0}
              layoutPrefix={layoutPrefix}
            />
          </motion.section>
          ))}

          {uploadJob?.status === "failed" && (
            <motion.section
              key={`failed-scan-${uploadJob.documentId}`}
              layout
              aria-label="Failed document scan"
            >
              <div className="mb-2 flex items-center gap-2 px-1">
                <span className="size-1.5 rounded-full bg-rose-300" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-100/75">
                  Scan needs attention
                </p>
              </div>
              <DocumentScanVisualizer
                documentId={uploadJob.documentId}
                filename={uploadJob.filename}
                status="failed"
                startedAt={scanStartedAt}
                layoutPrefix={layoutPrefix}
              />
            </motion.section>
          )}

        {uploadJob?.status === "ready" && uploadedDocument !== undefined && (
          <motion.section
            key={`completed-scan-${uploadJob.documentId}`}
            layout
            aria-label="Completed document scan"
          >
            <div className="mb-2 flex items-center gap-2 px-1">
              <span className="size-1.5 rounded-full bg-emerald-300" />
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100/75">
                Ready to explore
              </p>
            </div>
            <DocumentCard
              document={uploadedDocument}
              active={uploadedDocument.documentId === activeDocumentId}
              selected={selectedIds.has(uploadedDocument.documentId)}
              completionPulse
              layoutPrefix={layoutPrefix}
              onSelect={onSelectDocument}
              onToggleSelection={onToggleSelection}
              onDelete={onDeleteDocument}
            />
          </motion.section>
        )}
        </AnimatePresence>

        <button
          type="button"
          onClick={onUploadClick}
          onDragEnter={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file !== undefined) {
              onDropFile(file);
            }
          }}
          className={`cream-button-glass group flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-4 text-center transition ${
            dragging
              ? "border-cyan-100/60 bg-cyan-100/[0.09]"
              : "border-white/10 bg-white/[0.02] hover:border-cyan-100/30 hover:bg-cyan-100/[0.035]"
          }`}
        >
          <span className="grid size-8 place-items-center rounded-lg bg-white/[0.05] text-cyan-100 transition group-hover:bg-cyan-100/10">
            <Plus size={16} aria-hidden="true" />
          </span>
          <span className="text-xs font-medium text-slate-200">Add a document</span>
          <span className="text-[10px] text-slate-600">Drop a file or browse</span>
        </button>

        <div className="space-y-3">
          <label className="relative block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              size={14}
              aria-hidden="true"
            />
            <input
              aria-label="Search documents"
              className="h-9 w-full rounded-xl border border-white/[0.07] bg-white/[0.025] pl-9 pr-3 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-100/30"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find a document…"
              type="search"
              value={search}
            />
          </label>
          <div className="flex flex-wrap gap-1.5" aria-label="Filter documents">
            {filterOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
                className={`cream-pill-button rounded-full border px-2.5 py-1 text-[10px] transition ${
                  filter === option
                    ? "border-cyan-100/20 bg-cyan-100/[0.08] text-cyan-100"
                    : "border-white/[0.07] text-slate-500 hover:border-white/15 hover:text-slate-300"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Your library
          </span>
          <span className="text-[10px] tabular-nums text-slate-600">{matches.length}</span>
        </div>

        <div className="space-y-2">
          {matches.map((document) => (
            <DocumentCard
              key={document.documentId}
              document={document}
              active={document.documentId === activeDocumentId}
              selected={selectedIds.has(document.documentId)}
              layoutPrefix={layoutPrefix}
              onSelect={onSelectDocument}
              onToggleSelection={onToggleSelection}
              onDelete={onDeleteDocument}
            />
          ))}
          {matches.length === 0 && (
            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-7 text-center">
              <Filter className="mx-auto text-slate-600" size={17} aria-hidden="true" />
              <p className="mt-2 text-xs text-slate-500">
                {libraryDocuments.length === 0
                  ? "Your library is ready for its first document."
                  : "No documents match this view."}
              </p>
            </div>
          )}
        </div>

        {selectedIds.size > 0 && (
          <div className="sticky bottom-0 mt-auto rounded-xl border border-cyan-100/10 bg-[#0b111c]/95 p-3 backdrop-blur-xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-100/70">
              Chat context · {selectedIds.size}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              Selected documents are ready to scope your next grounded question.
            </p>
          </div>
        )}
      </div>
      <div className="shrink-0 space-y-2 border-t border-border p-3">
        <UserProfileButton user={user} onClick={onOpenProfile} />
        <HelpSupport />
      </div>
    </>
  );
}
