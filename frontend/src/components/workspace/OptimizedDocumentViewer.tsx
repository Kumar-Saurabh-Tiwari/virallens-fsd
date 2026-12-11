"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeftRight,
  BookOpen,
  LoaderCircle,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatCitation,
  ComparedSection,
  ReaderSection,
  VersionComparison,
  VersionMetadata,
  WorkspaceDocument,
} from "./types";
import DownloadRefinedPdfButton from "./DownloadRefinedPdfButton";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
const emptyReaderSections: ReaderSection[] = [];

interface OptimizedDocumentViewerProps {
  document: WorkspaceDocument;
  citation?: ChatCitation;
  openDiffOnLoad?: boolean;
  onClose: () => void;
  onDelete: () => void;
}

interface ReaderResult {
  versionId: string;
  sections: ReaderSection[];
  error: string | null;
  loading: boolean;
}

export default function OptimizedDocumentViewer({
  document,
  citation,
  openDiffOnLoad = false,
  onClose,
  onDelete,
}: OptimizedDocumentViewerProps) {
  const [selectedVersionId, setSelectedVersionId] = useState(document.documentId);
  const [readerResult, setReaderResult] = useState<ReaderResult>({
    versionId: "",
    sections: [],
    error: null,
    loading: true,
  });
  const [mode, setMode] = useState<"reader" | "pdf">("reader");
  const [comparison, setComparison] = useState<VersionComparison | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [diffOpen, setDiffOpen] = useState(openDiffOnLoad);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const sectionElements = useRef(new Map<string, HTMLElement>());
  const autoComparisonStarted = useRef(false);
  const reduceMotion = useReducedMotion();
  const isActiveVersion = selectedVersionId === document.documentId;
  const selectedVersionNumber = isActiveVersion
    ? document.versionNumber
    : comparison?.previousVersion?.versionNumber ?? document.versionNumber - 1;
  const selectedMetadata = isActiveVersion ? comparison?.activeVersion : comparison?.previousVersion;
  const selectedFilename = selectedMetadata?.filename ?? document.filename;
  const selectedPageCount = selectedMetadata?.pageCount ?? document.pageCount;
  const pdfPage = citation?.documentId === selectedVersionId ? citation.pageNumber : 1;
  const sections = readerResult.versionId === selectedVersionId ? readerResult.sections : emptyReaderSections;
  const readerLoading = readerResult.versionId !== selectedVersionId || readerResult.loading;
  const readerError = readerResult.versionId === selectedVersionId ? readerResult.error : null;

  useEffect(() => {
    let active = true;

    async function loadSections(): Promise<void> {
      try {
        const response = await fetch(`${apiBaseUrl}/api/documents/${selectedVersionId}/sections`, {
          credentials: "include",
        });
        if (!response.ok) {
          throw new Error(await readResponseError(response));
        }
        const payload: unknown = await response.json();
        const parsedSections = readSections(payload);
        if (parsedSections === undefined) {
          throw new Error("The document reader received an invalid sections response.");
        }
        if (active) {
          setReaderResult({
            versionId: selectedVersionId,
            sections: parsedSections,
            error: null,
            loading: false,
          });
        }
      } catch (cause: unknown) {
        if (active) {
          setReaderResult({
            versionId: selectedVersionId,
            sections: [],
            error: cause instanceof Error ? cause.message : "Could not load document sections.",
            loading: false,
          });
        }
      }
    }

    void loadSections();
    return () => {
      active = false;
    };
  }, [selectedVersionId]);

  const loadComparison = useCallback(async (): Promise<VersionComparison | null> => {
    if (comparison !== null) {
      return comparison;
    }
    if (document.groupId.length === 0) {
      setComparisonError("Document group information is not available yet.");
      return null;
    }
    setComparisonLoading(true);
    setComparisonError(null);
    try {
      const response = await fetch(
        `${apiBaseUrl}/api/documents/groups/${document.groupId}/compare`,
        { credentials: "include" },
      );
      if (!response.ok) {
        throw new Error(await readResponseError(response));
      }
      const payload: unknown = await response.json();
      const parsed = readComparison(payload);
      if (parsed === undefined) {
        throw new Error("The version comparison response was invalid.");
      }
      setComparison(parsed);
      return parsed;
    } catch (cause: unknown) {
      setComparisonError(cause instanceof Error ? cause.message : "Could not compare document versions.");
      return null;
    } finally {
      setComparisonLoading(false);
    }
  }, [comparison, document.groupId]);

  useEffect(() => {
    if (openDiffOnLoad && !autoComparisonStarted.current) {
      autoComparisonStarted.current = true;
      const timer = setTimeout(() => void loadComparison(), 0);
      return () => clearTimeout(timer);
    }
  }, [loadComparison, openDiffOnLoad]);

  useEffect(() => {
    if (citation?.documentId !== selectedVersionId || sections.length === 0) {
      return;
    }
    const target = sectionElements.current.get(citation.chunkId);
    if (target === undefined) {
      return;
    }
    setHighlightedSectionId(citation.chunkId);
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
    });
    const timer = setTimeout(() => setHighlightedSectionId(null), 1500);
    return () => clearTimeout(timer);
  }, [citation, reduceMotion, sections, selectedVersionId]);

  async function selectVersion(value: string): Promise<void> {
    if (value === "active") {
      setSelectedVersionId(document.documentId);
      setMode("reader");
      return;
    }
    const details = await loadComparison();
    if (details?.previousVersion === null || details?.previousVersion === undefined) {
      setComparisonError("The immediately preceding version is unavailable.");
      return;
    }
    setSelectedVersionId(details.previousVersion.documentId);
    setMode("reader");
  }

  async function showDiff(): Promise<void> {
    setDiffOpen((current) => !current);
    if (comparison === null) {
      await loadComparison();
    }
  }

  return (
      <motion.div
        className="fixed inset-0 z-[70] flex justify-end bg-black/50 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        <motion.aside
          aria-label={`Document viewer: ${selectedFilename}`}
          role="dialog"
          aria-modal="true"
          initial={reduceMotion ? false : { x: "100%" }}
          animate={{ x: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { x: "100%" }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 32 }}
          className="flex h-full w-full max-w-[min(100vw,960px)] flex-col border-l border-white/10 bg-[#090b12]/98 shadow-2xl"
        >
          <header className="shrink-0 border-b border-white/[0.07] bg-[#090b12]/95">
            <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-cyan-100/10 bg-cyan-100/[0.05] text-cyan-100">
                  <BookOpen size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-slate-100">{selectedFilename}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                    <ShieldCheck size={11} className="text-emerald-200/80" aria-hidden="true" />
                    {isActiveVersion ? "Active version · included in AI retrieval" : "Archived version · excluded from AI retrieval"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={`Delete ${document.filename} and all ${document.versionCount} versions`}
                  title="Delete document and all versions"
                  onClick={onDelete}
                  className="document-delete-button grid size-9 place-items-center rounded-xl border transition"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Close document viewer"
                  onClick={onClose}
                  className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.08] text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                {document.versionNumber > 1 && (
                  <label className="sr-only" htmlFor="document-version-select">Document version</label>
                )}
                {document.versionNumber > 1 ? (
                  <select
                    id="document-version-select"
                    value={isActiveVersion ? "active" : "previous"}
                    onChange={(event) => void selectVersion(event.target.value)}
                    className="max-w-[230px] rounded-lg border border-white/10 bg-[#10131d] px-3 py-2 text-xs text-slate-300 outline-none focus:border-cyan-100/30"
                  >
                    <option value="active">v{document.versionNumber} · Active</option>
                    <option value="previous">
                      v{document.versionNumber - 1} · Archived — Excluded from AI
                    </option>
                  </select>
                ) : (
                  <span className="rounded-lg border border-violet-200/15 bg-violet-200/[0.05] px-3 py-2 text-xs text-violet-100">
                    v{selectedVersionNumber} · Active
                  </span>
                )}
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-black/20 p-1">
                  <button
                    type="button"
                    aria-pressed={mode === "reader"}
                    onClick={() => setMode("reader")}
                    className={`rounded-md px-3 py-1.5 text-[11px] transition ${
                      mode === "reader" ? "bg-white/[0.09] text-white" : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    Structured reader
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "pdf"}
                    onClick={() => setMode("pdf")}
                    className={`rounded-md px-3 py-1.5 text-[11px] transition ${
                      mode === "pdf" ? "bg-white/[0.09] text-white" : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    Original file
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DownloadRefinedPdfButton
                  documentId={selectedVersionId}
                  filename={selectedFilename}
                  versionNumber={selectedVersionNumber}
                />
                {document.versionNumber > 1 && (
                  <button
                    type="button"
                    onClick={() => void showDiff()}
                    disabled={comparisonLoading}
                    className="cream-button-secondary inline-flex items-center gap-2 rounded-lg border border-cyan-100/15 bg-cyan-100/[0.045] px-3 py-2 text-xs font-medium text-cyan-100 transition hover:border-cyan-100/30 hover:bg-cyan-100/[0.08] disabled:opacity-50"
                  >
                    {comparisonLoading ? (
                      <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <ArrowLeftRight size={13} aria-hidden="true" />
                    )}
                    What changed in v{document.versionNumber}?
                  </button>
                )}
              </div>
            </div>
          </header>

          <AnimatePresence initial={false}>
            {diffOpen && (
              <motion.section
                initial={reduceMotion ? false : { opacity: 0, scaleY: 0.98, y: -6 }}
                animate={{ opacity: 1, scaleY: 1, y: 0 }}
                exit={{ opacity: 0, scaleY: 0.98, y: -6 }}
                style={{ transformOrigin: "top" }}
                className="origin-top shrink-0 overflow-hidden border-b border-white/[0.07] bg-white/[0.015]"
                aria-label="Version changes"
              >
                <div className="max-h-64 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
                  {comparisonError !== null && <InlineError message={comparisonError} />}
                  {comparisonLoading && (
                    <p className="flex items-center gap-2 text-xs text-slate-400" role="status">
                      <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      Comparing extracted sections…
                    </p>
                  )}
                  {comparison !== null && (
                    <>
                      <p className="text-xs leading-5 text-slate-300">{comparison.changeSummary}</p>
                      <div className="grid gap-3 md:grid-cols-2">
                        <DiffSections
                          title="Added"
                          sections={comparison.addedSections}
                          tone="emerald"
                          omitted={comparison.omittedSections.added}
                        />
                        <DiffSections
                          title="Removed"
                          sections={comparison.removedSections}
                          tone="rose"
                          omitted={comparison.omittedSections.removed}
                        />
                      </div>
                    </>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          <div className="min-h-0 flex-1">
            {mode === "reader" ? (
              <div className="h-full overflow-y-auto px-4 py-5 sm:px-8 sm:py-7">
                {readerError !== null && <InlineError message={readerError} />}
                {readerLoading ? (
                  <p className="flex items-center justify-center gap-2 py-20 text-sm text-slate-400" role="status">
                    <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Loading extracted sections…
                  </p>
                ) : sections.length === 0 && readerError === null ? (
                  <p className="py-20 text-center text-sm text-slate-500">No extracted sections are available.</p>
                ) : (
                  <div className="mx-auto max-w-3xl space-y-3">
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-100/70">
                          Structured reader
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {sections.length} sections · {selectedPageCount} pages
                        </p>
                      </div>
                      {citation?.documentId === selectedVersionId && (
                        <span className="rounded-full border border-cyan-100/15 bg-cyan-100/[0.04] px-2.5 py-1 text-[10px] text-cyan-100">
                          Jumped to cited evidence · page {citation.pageNumber}
                        </span>
                      )}
                    </div>
                    {sections.map((section) => (
                      <motion.article
                        key={section.sectionId}
                        ref={(element: HTMLElement | null) => {
                          if (element === null) {
                            sectionElements.current.delete(section.sectionId);
                          } else {
                            sectionElements.current.set(section.sectionId, element);
                          }
                        }}
                        className="relative scroll-mt-5 rounded-2xl border bg-white/[0.02] px-4 py-4 sm:px-5"
                        aria-label={`Page ${section.pageNumber}${section.contentType === "table" ? ", table" : ""}`}
                      >
                        {highlightedSectionId === section.sectionId && (
                          <motion.span
                            aria-hidden="true"
                            initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
                            animate={reduceMotion ? { opacity: 0.45, scale: 1 } : { opacity: [0.65, 0], scale: [1, 1.02] }}
                            transition={{ duration: reduceMotion ? 0 : 1.5 }}
                            className="pointer-events-none absolute inset-0 rounded-2xl border border-cyan-300/50"
                          />
                        )}
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <h3 className="truncate text-xs font-medium text-slate-300">
                            {section.sectionHeading ?? (section.contentType === "table" ? "Extracted table" : `Section ${section.chunkIndex + 1}`)}
                          </h3>
                          <span className="shrink-0 rounded-full border border-white/[0.07] px-2 py-0.5 text-[9px] text-slate-500">
                            {section.contentType === "table" ? `Table${section.tableIndex === undefined ? "" : ` ${section.tableIndex + 1}`}` : "Text"} · p.{section.pageNumber}
                          </span>
                        </div>
                        {section.contentType === "table" ? (
                          <MarkdownTable content={section.content} />
                        ) : (
                          <p className="whitespace-pre-wrap text-xs leading-6 text-slate-300">{section.content}</p>
                        )}
                      </motion.article>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <iframe
                key={`${selectedVersionId}-${pdfPage}`}
                title={`Original file: ${selectedFilename}, version ${selectedVersionNumber}`}
                src={`${apiBaseUrl}/api/documents/${selectedVersionId}/file#page=${pdfPage}`}
                loading="lazy"
                className="size-full border-0 bg-white"
              />
            )}
          </div>
        </motion.aside>
      </motion.div>
  );
}

function MarkdownTable({ content }: { content: string }) {
  const rows = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes("|"))
    .map((line) => line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim()));
  const separatorIndex = rows.findIndex((row) => row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell)));
  const headers = separatorIndex > 0 ? rows[0] : [];
  const bodyRows = rows.filter((_, index) => index !== separatorIndex && !(headers.length > 0 && index === 0));

  if (rows.length === 0) {
    return <pre className="markdown-code overflow-x-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">{content}</pre>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
      <table className="markdown-table w-full border-collapse text-left text-xs">
        {headers.length > 0 && (
          <thead className="bg-white/[0.035] text-slate-200">
            <tr>{headers.map((cell, index) => <th className="border-b border-white/[0.07] px-3 py-2 font-medium" key={`${index}-${cell}`}>{cell}</th>)}</tr>
          </thead>
        )}
        <tbody>
          {bodyRows.map((row, rowIndex) => (
            <tr className="border-b border-white/[0.045] last:border-0" key={`${rowIndex}-${row.join("|")}`}>
              {row.map((cell, cellIndex) => <td className="px-3 py-2 leading-5 text-slate-300" key={`${cellIndex}-${cell}`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiffSections({
  title,
  sections,
  tone,
  omitted,
}: {
  title: string;
  sections: ComparedSection[];
  tone: "emerald" | "rose";
  omitted: number;
}) {
  const style = tone === "emerald"
    ? "border-emerald-200/10 bg-emerald-200/[0.035] text-emerald-100"
    : "border-rose-200/10 bg-rose-200/[0.035] text-rose-100";
  return (
    <section className={`rounded-xl border p-3 ${style}`}>
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em]">{title} · {sections.length}</h3>
      {sections.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {sections.map((section, index) => (
            <li className="rounded-lg bg-black/15 px-2.5 py-2" key={`${section.pageNumber}-${index}-${section.text.slice(0, 30)}`}>
              <p className="text-[10px] leading-5 text-slate-300">{section.text}</p>
              <span className="mt-1 block text-[9px] text-slate-500">
                {section.contentType === "table" ? "Table row" : "Paragraph"} · page {section.pageNumber}
                {section.sectionHeading ? ` · ${section.sectionHeading}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[10px] text-slate-500">No sections in this category.</p>
      )}
      {omitted > 0 && <p className="mt-2 text-[9px] text-slate-500">{omitted} more sections omitted.</p>}
    </section>
  );
}

function InlineError({ message }: { message: string }) {
  return <p className="rounded-xl border border-rose-200/15 bg-rose-200/[0.05] px-3 py-2 text-xs text-rose-100" role="alert">{message}</p>;
}

function readSections(value: unknown): ReaderSection[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.sections)) {
    return undefined;
  }
  const sections: ReaderSection[] = [];
  for (const section of value.sections) {
    if (
      !isRecord(section) ||
      typeof section.sectionId !== "string" ||
      typeof section.chunkIndex !== "number" ||
      typeof section.pageNumber !== "number" ||
      typeof section.content !== "string" ||
      (section.contentType !== "text" && section.contentType !== "table")
    ) {
      return undefined;
    }
    sections.push({
      sectionId: section.sectionId,
      chunkIndex: section.chunkIndex,
      pageNumber: section.pageNumber,
      content: section.content,
      contentType: section.contentType,
      ...(typeof section.sectionHeading === "string" ? { sectionHeading: section.sectionHeading } : {}),
      ...(typeof section.tableIndex === "number" ? { tableIndex: section.tableIndex } : {}),
    });
  }
  return sections;
}

function readComparison(value: unknown): VersionComparison | undefined {
  if (
    !isRecord(value) ||
    !isRecord(value.activeVersion) ||
    !Array.isArray(value.addedSections) ||
    !Array.isArray(value.removedSections) ||
    !isRecord(value.omittedSections) ||
    typeof value.omittedSections.added !== "number" ||
    typeof value.omittedSections.removed !== "number" ||
    typeof value.changeSummary !== "string"
  ) {
    return undefined;
  }
  const activeVersion = readVersionMetadata(value.activeVersion);
  const previousVersion = value.previousVersion === null ? null : readVersionMetadata(value.previousVersion);
  const addedSections = readComparedSections(value.addedSections);
  const removedSections = readComparedSections(value.removedSections);
  if (
    activeVersion === undefined ||
    previousVersion === undefined ||
    addedSections === undefined ||
    removedSections === undefined
  ) {
    return undefined;
  }
  return {
    activeVersion,
    previousVersion,
    addedSections,
    removedSections,
    omittedSections: { added: value.omittedSections.added, removed: value.omittedSections.removed },
    changeSummary: value.changeSummary,
  };
}

function readVersionMetadata(value: unknown): VersionMetadata | undefined {
  if (
    !isRecord(value) ||
    typeof value.documentId !== "string" ||
    typeof value.versionNumber !== "number" ||
    typeof value.filename !== "string" ||
    typeof value.createdAt !== "string" ||
    typeof value.pageCount !== "number"
  ) {
    return undefined;
  }
  return {
    documentId: value.documentId,
    versionNumber: value.versionNumber,
    filename: value.filename,
    createdAt: value.createdAt,
    pageCount: value.pageCount,
  };
}

function readComparedSections(value: unknown): ComparedSection[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const sections: ComparedSection[] = [];
  for (const section of value) {
    if (
      !isRecord(section) ||
      typeof section.pageNumber !== "number" ||
      typeof section.text !== "string" ||
      (section.contentType !== "text" && section.contentType !== "table")
    ) {
      return undefined;
    }
    sections.push({
      pageNumber: section.pageNumber,
      contentType: section.contentType,
      text: section.text,
      ...(typeof section.sectionHeading === "string" ? { sectionHeading: section.sectionHeading } : {}),
    });
  }
  return sections;
}

async function readResponseError(response: Response): Promise<string> {
  const raw = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    payload = null;
  }
  if (isRecord(payload) && typeof payload.error === "string") {
    return payload.error;
  }
  return `Request failed (${response.status}). Please try again.`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
