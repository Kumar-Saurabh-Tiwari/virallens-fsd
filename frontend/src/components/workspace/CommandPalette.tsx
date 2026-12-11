"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeftRight,
  Command,
  Download,
  FileText,
  LifeBuoy,
  MessageSquarePlus,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  UserRound,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { WorkspaceDocument } from "./types";
import type { Theme } from "../ThemeProvider";

interface CommandPaletteProps {
  documents: WorkspaceDocument[];
  inspectorOpen: boolean;
  onSelectDocument: (documentId: string) => void;
  onOpenDiff: (document: WorkspaceDocument) => void;
  onToggleInspector: () => void;
  onStartNewChat: () => void;
  onDownloadPdf: (document: WorkspaceDocument) => void;
  onClearDocumentFilter: () => void;
  hasDocumentFilter: boolean;
  onToggleTheme: () => void;
  theme: Theme;
  onOpenProfile: () => void;
  onOpenHelp: () => void;
}

interface PaletteItem {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: LucideIcon;
  action: () => void;
}

export default function CommandPalette({
  documents,
  inspectorOpen,
  onSelectDocument,
  onOpenDiff,
  onToggleInspector,
  onStartNewChat,
  onDownloadPdf,
  onClearDocumentFilter,
  hasDocumentFilter,
  onToggleTheme,
  theme,
  onOpenProfile,
  onOpenHelp,
}: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    function closePalette(): void {
      setOpen(false);
      setQuery("");
      setActiveIndex(0);
    }

    function handleShortcut(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        if (open) {
          closePalette();
        } else {
          setOpen(true);
        }
      } else if (event.key === "Escape" && open) {
        closePalette();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [open]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const commands: PaletteItem[] = [
      {
        id: "new-chat",
        title: "Start a new chat",
        description: "Create a fresh persisted session and clear the current message stream",
        category: "Chat",
        icon: MessageSquarePlus,
        action: onStartNewChat,
      },
      {
        id: "pipeline-inspector",
        title: `${inspectorOpen ? "Hide" : "Show"} Live RAG Pipeline Inspector`,
        description: "Inspect retrieval and answer-generation activity",
        category: "Workspace",
        icon: Workflow,
        action: onToggleInspector,
      },
      ...(hasDocumentFilter
        ? [{
            id: "clear-document-filter",
            title: "Clear Document Filter",
            description: "Search across all active document versions",
            category: "Workspace",
            icon: SlidersHorizontal,
            action: onClearDocumentFilter,
          }]
        : []),
      {
        id: "toggle-theme",
        title: `Switch to ${theme === "cream" ? "Obsidian Dark" : "Gradient Cream"}`,
        description: "Change the workspace appearance",
        category: "Appearance",
        icon: theme === "cream" ? Moon : Sun,
        action: onToggleTheme,
      },
      {
        id: "open-profile",
        title: "Open User Profile",
        description: "Edit your profile details and default theme",
        category: "Account",
        icon: UserRound,
        action: onOpenProfile,
      },
      {
        id: "open-help",
        title: "Help & Support",
        description: "Open quick start, FAQs, and contact details",
        category: "Support",
        icon: LifeBuoy,
        action: onOpenHelp,
      },
      ...documents
        .filter((document) => document.status === "ready")
        .map((document) => ({
          id: `document-${document.documentId}`,
          title: `Open ${document.filename}`,
          description: `View brief · version ${document.versionNumber}`,
          category: "Document",
          icon: FileText,
          action: () => onSelectDocument(document.documentId),
        })),
      ...documents
        .filter((document) => document.status === "ready" && document.versionNumber > 1)
        .map((document) => ({
          id: `diff-${document.documentId}`,
          title: `Show version diff for ${document.filename}`,
          description: `Compare v${document.versionNumber} with v${document.versionNumber - 1}`,
          category: "Version diff",
          icon: ArrowLeftRight,
          action: () => onOpenDiff(document),
        })),
      ...documents
        .filter((document) => document.status === "ready")
        .map((document) => ({
          id: `download-pdf-${document.documentId}`,
          title: `Download Refined PDF — ${document.filename}`,
          description: `Export version ${document.versionNumber} as a structured PDF`,
          category: "Document export",
          icon: Download,
          action: () => onDownloadPdf(document),
        })),
    ];
    return commands;
  }, [
    documents,
    hasDocumentFilter,
    inspectorOpen,
    onClearDocumentFilter,
    onDownloadPdf,
    onOpenDiff,
    onOpenHelp,
    onOpenProfile,
    onSelectDocument,
    onStartNewChat,
    onToggleInspector,
    onToggleTheme,
    theme,
  ]);

  const matches = items.filter((item) =>
    `${item.title} ${item.description} ${item.category}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  function runItem(item: PaletteItem | undefined): void {
    if (item === undefined) {
      return;
    }
    item.action();
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="cream-button-glass inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-[11px] text-slate-400 transition hover:border-cyan-100/20 hover:text-white"
        aria-label="Open command palette with Command+K or Control+K"
      >
        <Search size={13} aria-hidden="true" />
        <span className="hidden sm:inline">Quick actions</span>
        <kbd className="ml-1 rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-slate-500">⌘K / Ctrl+K</kbd>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
              if (event.target === event.currentTarget) {
                setOpen(false);
                setQuery("");
                setActiveIndex(0);
              }
            }}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
              initial={reduceMotion ? false : { opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.99 }}
              className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e16]/95 shadow-[0_35px_120px_-30px_rgba(0,0,0,0.9)]"
            >
              <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
                <Search size={16} className="shrink-0 text-cyan-100/70" aria-hidden="true" />
                <input
                  ref={inputRef}
                  aria-label="Search documents and actions"
                  aria-controls="command-palette-results"
                  aria-activedescendant={matches[activeIndex] ? `palette-${matches[activeIndex].id}` : undefined}
                  autoComplete="off"
                  className="h-14 min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-600"
                  placeholder="Search documents, actions, versions…"
                  role="combobox"
                  aria-expanded="true"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setActiveIndex((current) => Math.min(matches.length - 1, current + 1));
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setActiveIndex((current) => Math.max(0, current - 1));
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      runItem(matches[activeIndex]);
                    }
                  }}
                />
                <kbd className="rounded border border-white/10 px-1.5 py-1 text-[9px] text-slate-600">ESC</kbd>
              </div>
              <ul id="command-palette-results" className="max-h-[55vh] overflow-y-auto p-2" role="listbox">
                {matches.length === 0 ? (
                  <li className="px-4 py-8 text-center text-xs text-slate-500">No matching actions or documents.</li>
                ) : (
                  matches.map((item, index) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id} role="presentation">
                        <button
                          id={`palette-${item.id}`}
                          type="button"
                          role="option"
                          aria-selected={index === activeIndex}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => runItem(item)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${
                            index === activeIndex ? "bg-cyan-100/[0.07] text-white" : "text-slate-300 hover:bg-white/[0.035]"
                          }`}
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.025] text-cyan-100/80">
                            <Icon size={15} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium">{item.title}</span>
                            <span className="mt-1 block truncate text-[10px] text-slate-500">{item.description}</span>
                          </span>
                          <span className="text-[9px] text-slate-600">{item.category}</span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
              <footer className="flex items-center justify-between border-t border-white/[0.07] px-4 py-2.5 text-[9px] text-slate-600">
                <span className="inline-flex items-center gap-1"><Command size={11} aria-hidden="true" /> Navigate with ↑ ↓</span>
                <span>Enter to select</span>
              </footer>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
