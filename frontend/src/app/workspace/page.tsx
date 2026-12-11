"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import {
  ArrowLeft,
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  LoaderCircle,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import DynamicSidebar from "../../components/workspace/DynamicSidebar";
import ChatPanel, { type ChatPanelHandle } from "../../components/workspace/ChatPanel";
import CommandPalette from "../../components/workspace/CommandPalette";
import OptimizedDocumentViewer from "../../components/workspace/OptimizedDocumentViewer";
import PipelineInspector from "../../components/workspace/PipelineInspector";
import StructuredBriefView from "../../components/workspace/StructuredBriefView";
import UploadScanProgress, { type UploadProgressActivity } from "../../components/workspace/UploadScanProgress";
import UserProfileButton from "../../components/workspace/UserProfileButton";
import UserProfileModal from "../../components/workspace/UserProfileModal";
import DeleteDocumentModal from "../../components/workspace/DeleteDocumentModal";
import InfoPopover from "../../components/workspace/InfoPopover";
import { downloadRefinedPdf } from "../../components/workspace/refinedPdf";
import { estimateUploadSeconds, getProgressRange } from "../../components/workspace/uploadProgress";
import { useTheme } from "../../components/ThemeProvider";
import ThemeSwitcher from "../../components/ThemeSwitcher";
import HelpSupport from "../../components/HelpSupport";
import type {
  BriefMetric,
  ChatCitation,
  DocumentBrief,
  DocumentStatus,
  PipelineActivity,
  PreferredTheme,
  RetrievalUnderstanding,
  UploadJob,
  UserProfile,
  WorkspaceDocument,
} from "../../components/workspace/types";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

type AuthMode = "login" | "register";

interface DeleteReceipt {
  success: true;
  deletedDocumentIds: string[];
  purgedChunksCount: number;
  remainingChunks: number;
  filesRemoved: number;
}

export default function WorkspacePage() {
  const { theme, toggleTheme, setTheme } = useTheme();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadJob, setUploadJob] = useState<UploadJob | null>(null);
  const [uploadActivity, setUploadActivity] = useState<UploadProgressActivity | null>(null);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadStartedAt, setUploadStartedAt] = useState<number | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [canvasDragging, setCanvasDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadInProgress = useRef(false);
  const chatPanel = useRef<ChatPanelHandle>(null);
  const [viewer, setViewer] = useState<{
    document: WorkspaceDocument;
    citation?: ChatCitation;
    openDiff?: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceDocument | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [deletedDocumentIds, setDeletedDocumentIds] = useState<string[]>([]);
  const [pipelineInspectorOpen, setPipelineInspectorOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pipelineActivity, setPipelineActivity] = useState<PipelineActivity>({
    state: "idle",
    detail: "Waiting for a question.",
  });

  function showToast(message: string, isError = false): void {
    setToast({ message, error: isError });
    if (toastTimer.current !== null) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }

  useEffect(
    () => () => {
      if (toastTimer.current !== null) {
        clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;

    async function loadSession(): Promise<void> {
      try {
        const response = await fetch(`${apiBaseUrl}/api/auth/me`, { credentials: "include" });
        if (response.status === 401) {
          return;
        }
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(getApiError(payload, response.status));
        }
        const currentUser = readUser(payload);
        if (currentUser === undefined) {
          throw new Error("The server returned an invalid account response.");
        }
        if (active) {
          setUser(currentUser);
          setTheme(currentUser.preferredTheme);
        }
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not connect to the DocuLens API.");
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    void loadSession();
    return () => {
      active = false;
    };
  }, [setTheme]);

  useEffect(() => {
    if (user === null) {
      return;
    }

    let active = true;
    void fetchDocuments()
      .then((loadedDocuments) => {
        if (active) {
          setDocuments(loadedDocuments);
          setActiveDocumentId((current) => current ?? loadedDocuments[0]?.documentId ?? null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load your documents.");
        }
      })
      .finally(() => {
        if (active) {
          setDocumentsLoaded(true);
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    const activeJob = uploadJob;
    if (user === null || activeJob === null) {
      return;
    }
    if (activeJob.status === "ready" || activeJob.status === "failed") {
      return;
    }
    const documentId = activeJob.documentId;

    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    async function checkStatus(): Promise<void> {
      try {
        const response = await fetch(
          `${apiBaseUrl}/api/documents/${documentId}/status`,
          { credentials: "include" },
        );
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(getApiError(payload, response.status));
        }
        const status = readDocumentStatus(payload);
        if (status === undefined) {
          throw new Error("The server returned an invalid document status.");
        }
        const terminalDocuments =
          status === "ready" || status === "failed" ? await fetchDocuments() : undefined;
        if (active) {
          setUploadJob((current) => {
            if (current === null || current.status === status) {
              return current;
            }
            return { ...current, status };
          });
          setUploadActivity((current) =>
            current?.documentId === documentId
              ? {
                  ...current,
                  status,
                  progress: Math.max(current.progress, getProgressRange(status)[0]),
                  stageStartedAt: current.status === status ? current.stageStartedAt : Date.now(),
                }
              : current,
          );
          if (terminalDocuments !== undefined) {
            setDocuments(terminalDocuments);
          } else {
            setDocuments((current) =>
              current.map((document) =>
                document.documentId === documentId ? { ...document, status } : document,
              ),
            );
          }
          if (status !== "ready" && status !== "failed") {
            timer = setTimeout(() => void checkStatus(), 1800);
          }
        }
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not check document processing status.");
        }
      }
    }

    timer = setTimeout(() => void checkStatus(), 1200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user, uploadJob]);

  useEffect(() => {
    if (uploadActivity === null || (uploadActivity.status !== "ready" && uploadActivity.status !== "failed")) {
      return;
    }
    const finishedActivity = uploadActivity;
    const timer = setTimeout(() => {
      setUploadActivity((current) => (current === finishedActivity ? null : current));
    }, uploadActivity.status === "ready" ? 2600 : 4200);
    return () => clearTimeout(timer);
  }, [uploadActivity]);

  async function submitAuth(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const requestBody =
        authMode === "register"
          ? { name, email, password }
          : { email, password };
      const response = await fetch(`${apiBaseUrl}/api/auth/${authMode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(requestBody),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(getApiError(payload, response.status));
      }
      const authenticatedUser = readUser(payload);
      if (authenticatedUser === undefined) {
        throw new Error("The server returned an invalid account response.");
      }
      setUser(authenticatedUser);
      setTheme(authenticatedUser.preferredTheme);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(file: File): Promise<void> {
    if (uploadInProgress.current) {
      setError("Wait for the current document upload to finish.");
      return;
    }
    const supportedExtension = /\.(pdf|docx|txt|md|markdown)$/i.test(file.name);
    if (!supportedExtension) {
      setError("Choose a PDF, DOCX, TXT, or Markdown document.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("The maximum document size is 25 MB.");
      return;
    }

    uploadInProgress.current = true;
    setBusy(true);
    setError(null);
    const startedAt = Date.now();
    setUploadStartedAt(startedAt);
    setUploadActivity({
      documentId: null,
      filename: file.name,
      status: "uploading",
      progress: 0,
      stageStartedAt: startedAt,
      startedAt,
      estimatedSeconds: estimateUploadSeconds(file.size),
    });
    const formData = new FormData();
    formData.append("file", file);
    try {
      const uploadResponse = await uploadFileWithProgress(formData, (ratio) => {
        setUploadActivity((current) =>
          current === null
            ? current
            : { ...current, progress: Math.max(current.progress, Math.min(25, ratio * 25)) },
        );
      });
      let payload: unknown;
      try {
        payload = JSON.parse(uploadResponse.responseText) as unknown;
      } catch {
        throw new Error("The server returned an invalid upload response.");
      }
      if (uploadResponse.status < 200 || uploadResponse.status >= 300) {
        throw new Error(getApiError(payload, uploadResponse.status));
      }
      const documentId = readDocumentId(payload);
      if (documentId === undefined) {
        throw new Error("The server accepted the upload but returned no document ID.");
      }
      const versionNumber = readVersionNumber(payload) ?? 1;
      setUploadActivity((current) =>
        current === null
          ? current
          : {
              ...current,
              documentId,
              status: "uploading",
              progress: Math.max(current.progress, 25),
              stageStartedAt: Date.now(),
            },
      );
      setUploadJob({ documentId, filename: file.name, status: "uploading" });
      setActiveDocumentId(documentId);
      setDocuments((current) => [
        {
          documentId,
          groupId: readGroupId(payload) ?? "",
          groupTitle: file.name,
          filename: file.name,
          versionNumber,
          versionCount: versionNumber,
          status: "uploading",
          brief: null,
          securityFlags: [],
          pageCount: 0,
          tableCount: 0,
          chunkCount: 0,
        },
        ...current.filter((document) => document.filename !== file.name),
      ]);
      setSelectedFile(null);
      if (fileInput.current !== null) {
        fileInput.current.value = "";
      }
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : "The document could not be uploaded.";
      setError(message);
      setUploadActivity((current) =>
        current === null ? current : { ...current, status: "failed", error: message },
      );
    } finally {
      uploadInProgress.current = false;
      setBusy(false);
    }
  }

  async function submitUpload(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedFile === null) {
      setError("Choose a document before uploading.");
      return;
    }

    await uploadDocument(selectedFile);
  }

  async function signOut(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        const payload: unknown = await response.json();
        throw new Error(getApiError(payload, response.status));
      }
      setUser(null);
      setUploadJob(null);
      setUploadActivity(null);
      setUploadStartedAt(null);
      setDocuments([]);
      setDocumentsLoaded(false);
      setSelectedFile(null);
      setActiveDocumentId(null);
      setSelectedDocumentIds([]);
      setMobileSidebarOpen(false);
      setViewer(null);
      setPipelineInspectorOpen(false);
      setProfileOpen(false);
      setHelpOpen(false);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  function toggleDocumentSelection(documentId: string): void {
    setSelectedDocumentIds((current) =>
      current.includes(documentId)
        ? current.filter((id) => id !== documentId)
        : [...current, documentId],
    );
  }

  async function deleteDocumentGroup(document: WorkspaceDocument): Promise<void> {
    setDeletingGroupId(document.groupId);
    try {
      const response = await fetch(`${apiBaseUrl}/api/documents/groups/${document.groupId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const payload: unknown = await readResponsePayload(response);
      if (!response.ok) {
        throw new Error(getApiError(payload, response.status));
      }
      const receipt = readDeleteReceipt(payload);
      if (receipt === undefined || receipt.remainingChunks !== 0) {
        throw new Error("The server did not confirm that all document vectors were purged.");
      }
      if (!receipt.deletedDocumentIds.includes(document.documentId)) {
        throw new Error("The server's deletion receipt did not include the selected document.");
      }

      const deletedIds = new Set(receipt.deletedDocumentIds);
      const deletedUpload = uploadJob !== null && deletedIds.has(uploadJob.documentId);
      const remainingDocuments = documents.filter((item) => item.groupId !== document.groupId);
      setDocuments(remainingDocuments);
      setSelectedDocumentIds((current) => current.filter((id) => !deletedIds.has(id)));
      setDeletedDocumentIds((current) => [...new Set([...current, ...receipt.deletedDocumentIds])]);
      setActiveDocumentId((current) =>
        current !== null && deletedIds.has(current)
          ? remainingDocuments[0]?.documentId ?? null
          : current,
      );
      setViewer((current) =>
        current !== null && current.document.groupId === document.groupId ? null : current,
      );
      setUploadJob((current) =>
        current !== null && deletedIds.has(current.documentId) ? null : current,
      );
      setUploadActivity((current) =>
        current !== null &&
        current.documentId !== null &&
        deletedIds.has(current.documentId)
          ? null
          : current,
      );
      setUploadStartedAt((current) =>
        deletedUpload ? null : current,
      );
      setDeleteTarget(null);
      showToast(
        `Deleted "${document.filename}" — Purged ${receipt.purgedChunksCount} vector chunks & ${receipt.filesRemoved} file${receipt.filesRemoved === 1 ? "" : "s"} (${receipt.remainingChunks} remaining)`,
      );
    } catch (cause: unknown) {
      showToast(
        cause instanceof Error ? cause.message : "The document could not be permanently deleted.",
        true,
      );
    } finally {
      setDeletingGroupId(null);
    }
  }

  function handleCanvasDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setCanvasDragging(false);
    const file = event.dataTransfer.files[0];
    if (file !== undefined) {
      void uploadDocument(file);
    }
  }

  const activeDocument = documents.find((document) => document.documentId === activeDocumentId);
  const selectedDocuments = documents.filter(
    (document) => document.status === "ready" && selectedDocumentIds.includes(document.documentId),
  );
  const selectedReadyDocumentIds = selectedDocuments.map((document) => document.documentId);

  return (
    <main className="relative min-h-screen overflow-hidden bg-transparent text-foreground">
      <div aria-hidden="true" className="aurora pointer-events-none fixed inset-0 -z-10" />
      <div className="relative flex min-h-screen">
        {!checkingSession && user !== null && (
          <DynamicSidebar
            documents={documents}
            uploadJob={uploadJob}
            uploadStartedAt={uploadStartedAt}
            uploadActivity={uploadActivity}
            user={user}
            activeDocumentId={activeDocumentId}
            selectedDocumentIds={selectedReadyDocumentIds}
            mobileOpen={mobileSidebarOpen}
            onMobileClose={() => setMobileSidebarOpen(false)}
            onSelectDocument={setActiveDocumentId}
            onToggleSelection={toggleDocumentSelection}
            onDeleteDocument={setDeleteTarget}
            onUploadClick={() => {
              fileInput.current?.click();
            }}
            onDropFile={(file) => void uploadDocument(file)}
            onOpenProfile={() => setProfileOpen(true)}
          />
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-surface px-4 backdrop-blur-2xl sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              {user !== null && (
                <button
                  type="button"
                  aria-label="Open document sidebar"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="grid size-9 place-items-center rounded-lg border border-border bg-surface-raised text-muted transition hover:bg-surface lg:hidden"
                >
                  <Menu size={17} aria-hidden="true" />
                </button>
              )}
              <Link href="/" className="flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
                <ArrowLeft size={15} aria-hidden="true" />
                <span>DocuLens</span>
              </Link>
              {user !== null && <span className="hidden text-muted sm:inline">/</span>}
              {user !== null && <span className="hidden text-sm text-muted sm:inline">Workspace</span>}
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              {user !== null && (
                <div className="flex items-center gap-3">
                  <CommandPalette
                    documents={documents}
                    inspectorOpen={pipelineInspectorOpen}
                    onSelectDocument={setActiveDocumentId}
                    onOpenDiff={(document) => {
                      setActiveDocumentId(document.documentId);
                      setViewer({ document, openDiff: true });
                    }}
                    onToggleInspector={() => setPipelineInspectorOpen((current) => !current)}
                    onStartNewChat={() => chatPanel.current?.startNewChat()}
                    onDownloadPdf={(document) => {
                      void downloadRefinedPdf(
                        document.documentId,
                        document.filename,
                        document.versionNumber,
                      )
                        .then((downloadName) => showToast(`${downloadName} downloaded`))
                        .catch((cause: unknown) =>
                          showToast(
                            cause instanceof Error ? cause.message : "Could not prepare the Refined PDF.",
                            true,
                          ),
                        );
                    }}
                    onClearDocumentFilter={() => setSelectedDocumentIds([])}
                    hasDocumentFilter={selectedReadyDocumentIds.length > 0}
                    onToggleTheme={toggleTheme}
                    theme={theme}
                    onOpenProfile={() => setProfileOpen(true)}
                    onOpenHelp={() => setHelpOpen(true)}
                  />
                  <UserProfileButton user={user} onClick={() => setProfileOpen(true)} compact />
                  <button
                    className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted transition hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
                    type="button"
                    disabled={busy}
                    onClick={() => void signOut()}
                  >
                    <LogOut size={14} aria-hidden="true" />
                    <span className="hidden sm:inline">Sign out</span>
                  </button>
                </div>
              )}
              <ThemeSwitcher />
            </div>
          </header>

          <section className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[1500px] flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
            {checkingSession ? (
              <div className="flex flex-1 items-center justify-center gap-3 text-slate-300" role="status">
                <LoaderCircle className="animate-spin motion-reduce:animate-none" size={20} aria-hidden="true" />
                Checking your session…
              </div>
            ) : user === null ? (
              <div className="flex flex-1 items-center justify-center py-10">
                <div className="cream-auth-card w-full max-w-md rounded-3xl border border-white/10 bg-slate-950/70 p-7 shadow-2xl backdrop-blur-xl sm:p-9">
                  <p className="text-sm font-medium text-cyan-200">YOUR DOCUMENT WORKSPACE</p>
                  <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                    {authMode === "register" ? "Create your account" : "Welcome back"}
                  </h1>
                  <p className="mt-2 text-sm leading-6 text-slate-400">
                    {authMode === "register"
                      ? "Sign up to upload documents and get source-grounded answers."
                      : "Sign in to continue to your documents."}
                  </p>

                  {error !== null && <ErrorBanner message={error} />}

                  <form className="mt-7 space-y-4" onSubmit={(event) => void submitAuth(event)}>
                    {authMode === "register" && (
                      <label className="block space-y-2 text-sm text-slate-300">
                        Name
                        <input
                          autoComplete="name"
                          className="cream-input w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
                          maxLength={100}
                          required
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                        />
                      </label>
                    )}
                    <label className="block space-y-2 text-sm text-slate-300">
                      Email
                      <input
                        autoComplete="email"
                        className="cream-input w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
                        maxLength={254}
                        required
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </label>
                    <label className="block space-y-2 text-sm text-slate-300">
                      Password
                      <input
                        autoComplete={authMode === "register" ? "new-password" : "current-password"}
                        className="cream-input w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
                        minLength={authMode === "register" ? 8 : 1}
                        maxLength={72}
                        required
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                      {authMode === "register" && (
                        <span className="block text-xs text-slate-500">Use at least 8 characters.</span>
                      )}
                    </label>
                    <button
                      className="cream-button-primary flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-200 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={busy}
                      type="submit"
                    >
                      {busy && <LoaderCircle className="animate-spin motion-reduce:animate-none" size={17} aria-hidden="true" />}
                      {authMode === "register" ? "Create account" : "Sign in"}
                    </button>
                  </form>

                  <p className="mt-6 text-center text-sm text-slate-400">
                    {authMode === "register" ? "Already have an account?" : "New to DocuLens?"}{" "}
                    <button
                      className="font-medium text-cyan-200 hover:text-cyan-100"
                      type="button"
                      onClick={() => {
                        setAuthMode(authMode === "register" ? "login" : "register");
                        setError(null);
                      }}
                    >
                      {authMode === "register" ? "Sign in" : "Create an account"}
                    </button>
                  </p>
                </div>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="flex-1"
              >
                {error !== null && <ErrorBanner message={error} />}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.17em] text-cyan-100/70">YOUR PRIVATE LIBRARY</p>
                    <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">
                      Good to see you, {user.name.split(" ")[0]}.
                    </h1>
                    <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
                      Drop in a document, then explore its details with the source close at hand.
                    </p>
                  </div>
                  <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-[11px] text-slate-400">
                    <ShieldCheck size={14} className="text-emerald-200/80" aria-hidden="true" />
                    {documents.length} {documents.length === 1 ? "document" : "documents"} in your vault
                  </div>
                </div>

                <div className="mt-7 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
                  <form
                    className="cream-upload-panel rounded-3xl border border-white/[0.09] bg-slate-950/45 p-4 shadow-[0_24px_70px_-52px_rgba(34,211,238,0.3)] backdrop-blur-2xl sm:p-5"
                    onSubmit={(event) => void submitUpload(event)}
                  >
                    <input
                      ref={fileInput}
                      accept=".pdf,.docx,.txt,.md,.markdown"
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        if (file !== null) {
                          setSelectedFile(file);
                          void uploadDocument(file);
                        }
                        event.currentTarget.value = "";
                      }}
                      type="file"
                    />
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-100">Add to your vault</h2>
                        <p className="mt-1 text-xs text-slate-500">A structured brief is generated as your file is indexed.</p>
                      </div>
                      <span className="hidden rounded-lg border border-cyan-100/10 bg-cyan-100/[0.04] p-2 text-cyan-100 sm:block">
                        <Upload size={15} aria-hidden="true" />
                      </span>
                    </div>
                    <div
                      onDragEnter={(event) => {
                        event.preventDefault();
                        setCanvasDragging(true);
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setCanvasDragging(false);
                        }
                      }}
                      onDrop={handleCanvasDrop}
                      className={`rounded-2xl border border-dashed px-5 py-7 text-center transition-colors sm:py-9 ${
                        canvasDragging
                          ? "border-cyan-100/60 bg-cyan-100/[0.08]"
                          : "border-white/[0.11] bg-white/[0.015] hover:border-cyan-100/30"
                      }`}
                      aria-label="Document upload drop zone"
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          fileInput.current?.click();
                        }}
                        className="mx-auto flex w-full flex-col items-center gap-3 disabled:opacity-60"
                      >
                        <span className="grid size-12 place-items-center rounded-2xl border border-cyan-100/10 bg-cyan-100/[0.06] text-cyan-100 shadow-[0_10px_40px_-22px_rgba(34,211,238,0.7)]">
                          {selectedFile === null ? <Plus size={20} aria-hidden="true" /> : <FileText size={20} aria-hidden="true" />}
                        </span>
                        <span className="max-w-full break-all text-sm font-medium text-slate-100">
                          {canvasDragging
                            ? "Release to scan your document"
                            : selectedFile?.name ?? "Drop a file here or browse"}
                        </span>
                        <span className="text-xs text-slate-500">
                          PDF, DOCX, TXT, or Markdown · up to 25 MB
                        </span>
                      </button>
                    </div>
                    <button
                      className="cream-button-primary mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-200 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-45"
                      disabled={busy || selectedFile === null}
                      type="submit"
                    >
                      {busy ? (
                        <LoaderCircle className="animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />
                      ) : (
                        <Upload size={15} aria-hidden="true" />
                      )}
                      {busy ? "Uploading…" : "Upload document"}
                    </button>
                  </form>

                  <section className="rounded-3xl border border-white/[0.09] bg-slate-950/40 p-5 backdrop-blur-2xl" aria-labelledby="context-heading">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Retrieval scope</p>
                        <h2 id="context-heading" className="mt-2 text-base font-semibold text-slate-100">
                          Chat context
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <InfoPopover
                          title="Document scope filter"
                          description="Selecting ready documents restricts AI retrieval strictly to those files. When no files are selected, the assistant searches across all active document versions."
                          tip="Archived versions are never included in retrieval, even when their document group is selected."
                        />
                        {selectedDocuments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedDocumentIds([])}
                            className="cream-button-glass rounded-lg border border-border px-2.5 py-1.5 text-[10px] font-medium text-muted transition hover:bg-surface-raised hover:text-foreground"
                          >
                            Clear filter
                          </button>
                        )}
                        <span className="rounded-lg border border-cyan-100/10 bg-cyan-100/[0.05] px-2.5 py-1.5 text-xs tabular-nums text-cyan-100">
                          {selectedDocuments.length} selected
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      Selected ready documents scope chat retrieval. With none selected, chat searches all active versions.
                    </p>
                    {selectedDocuments.length === 0 ? (
                      <div className="mt-5 flex min-h-20 items-center gap-3 rounded-xl border border-dashed border-white/[0.07] px-3.5">
                        <FileText className="shrink-0 text-slate-600" size={16} aria-hidden="true" />
                        <p className="text-xs leading-5 text-slate-500">No filter is active. All ready active document versions are searchable.</p>
                      </div>
                    ) : (
                      <ul className="mt-4 space-y-2">
                        {selectedDocuments.map((document) => (
                          <li
                            key={document.documentId}
                            className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                          >
                            <CheckCircle2 className="shrink-0 text-cyan-100/70" size={14} aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate text-xs text-slate-300">{document.filename}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${document.filename} from chat context`}
                              onClick={() => toggleDocumentSelection(document.documentId)}
                              className="grid size-6 shrink-0 place-items-center rounded-md text-slate-500 transition hover:bg-white/[0.07] hover:text-white"
                            >
                              <X size={12} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                {activeDocument !== undefined && (
                  <div className="mt-5">
                    <StructuredBriefView
                      document={activeDocument}
                      onAsk={(question) => chatPanel.current?.sendQuestion(question)}
                      onInspect={() => setViewer({ document: activeDocument })}
                      onDelete={() => setDeleteTarget(activeDocument)}
                    />
                  </div>
                )}
                {activeDocument === undefined && (
                  <div className="mt-5 flex min-h-56 flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.08] bg-white/[0.015] px-6 text-center">
                    <span className="grid size-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-500">
                      <FileText size={19} aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 text-sm font-medium text-slate-300">Your document space is ready</h2>
                    <p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">
                      Upload a file or choose a document from your vault to view its brief and extracted details.
                    </p>
                  </div>
                )}

                <div className="mt-4">
                  <ChatPanel
                    ref={chatPanel}
                    documentIds={selectedReadyDocumentIds}
                    availableDocumentIds={documents.map((document) => document.documentId)}
                    deletedDocumentIds={deletedDocumentIds}
                    documentsLoaded={documentsLoaded}
                    onOpenCitation={(citation) => {
                      const citedDocument = documents.find(
                        (document) => document.documentId === citation.documentId,
                      );
                      if (citedDocument !== undefined) {
                        setActiveDocumentId(citedDocument.documentId);
                        setViewer({ document: citedDocument, citation });
                      }
                    }}
                    onInspectTrace={(trace: RetrievalUnderstanding) => {
                      setPipelineActivity({
                        state: "complete",
                        detail: "Inspecting the saved retrieval trace for this answer.",
                        queryUnderstanding: trace,
                      });
                      setPipelineInspectorOpen(true);
                    }}
                    onPipelineActivityChange={setPipelineActivity}
                  />
                </div>

                <AnimatePresence>
                  {pipelineInspectorOpen && (
                    <div className="mt-4">
                      <PipelineInspector
                        activity={pipelineActivity}
                        selectedDocumentCount={selectedReadyDocumentIds.length}
                        totalDocumentCount={documents.filter((document) => document.status === "ready").length}
                      />
                    </div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </section>
        </div>
      </div>
      <AnimatePresence>
        {user !== null && viewer !== null && (
          <OptimizedDocumentViewer
            key={viewer.document.documentId}
            document={viewer.document}
            {...(viewer.citation === undefined ? {} : { citation: viewer.citation })}
            openDiffOnLoad={viewer.openDiff ?? false}
            onClose={() => setViewer(null)}
            onDelete={() => setDeleteTarget(viewer.document)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {user !== null && deleteTarget !== null && (
          <DeleteDocumentModal
            document={deleteTarget}
            deleting={deletingGroupId === deleteTarget.groupId}
            onCancel={() => {
              if (deletingGroupId === null) {
                setDeleteTarget(null);
              }
            }}
            onConfirm={() => void deleteDocumentGroup(deleteTarget)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {uploadActivity !== null && (
          <UploadScanProgress
            key={`floating-upload-${uploadActivity.filename}-${uploadActivity.startedAt}`}
            activity={uploadActivity}
            variant="floating"
          />
        )}
      </AnimatePresence>
      {user !== null && (
        <HelpSupport open={helpOpen} onOpenChange={setHelpOpen} showTrigger={false} />
      )}
      {user !== null && profileOpen && (
        <UserProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onSave={(updatedUser) => {
            setUser(updatedUser);
            setTheme(updatedUser.preferredTheme);
            setProfileOpen(false);
            showToast("Profile saved.");
          }}
        />
      )}
      <AnimatePresence>
        {toast !== null && (
          <motion.div
            role={toast.error ? "alert" : "status"}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className={`fixed bottom-4 left-1/2 z-[115] flex max-w-[min(90vw,520px)] -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-3 text-xs shadow-2xl ${
              toast.error
                ? "border-rose-300/20 bg-rose-950/95 text-rose-100"
                : "border-emerald-200/20 bg-[#101b1a]/95 text-emerald-100"
            }`}
          >
            {toast.error ? (
              <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
            ) : (
              <Check size={14} className="shrink-0" aria-hidden="true" />
            )}
            <span className="break-words">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

async function fetchDocuments(): Promise<WorkspaceDocument[]> {
  const response = await fetch(`${apiBaseUrl}/api/documents`, { credentials: "include" });
  const payload: unknown = await response.json();
  if (!response.ok) {
    throw new Error(getApiError(payload, response.status));
  }
  const documents = readDocuments(payload);
  if (documents === undefined) {
    throw new Error("The server returned an invalid document list.");
  }
  return documents;
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <p className="mt-5 rounded-xl border border-rose-300/20 bg-rose-300/[0.08] px-4 py-3 text-sm text-rose-100" role="alert">
      {message}
    </p>
  );
}

function readUser(value: unknown): UserProfile | undefined {
  if (!isRecord(value) || !isRecord(value.user)) {
    return undefined;
  }
  const { id, email, name } = value.user;
  if (typeof id !== "string" || typeof email !== "string" || typeof name !== "string") {
    return undefined;
  }
  const role = typeof value.user.role === "string" ? value.user.role : "Product Builder";
  const organization = typeof value.user.organization === "string" ? value.user.organization : "";
  const bio = typeof value.user.bio === "string" ? value.user.bio : "";
  const preferredTheme: PreferredTheme =
    value.user.preferredTheme === "dark" ? "dark" : "cream";
  return { id, email, name, role, organization, bio, preferredTheme };
}

function readDocumentId(value: unknown): string | undefined {
  if (!isRecord(value) || typeof value.documentId !== "string") {
    return undefined;
  }
  return value.documentId;
}

function readGroupId(value: unknown): string | undefined {
  if (!isRecord(value) || typeof value.groupId !== "string") {
    return undefined;
  }
  return value.groupId;
}

function readVersionNumber(value: unknown): number | undefined {
  if (
    !isRecord(value) ||
    typeof value.versionNumber !== "number" ||
    !Number.isInteger(value.versionNumber)
  ) {
    return undefined;
  }
  return value.versionNumber;
}

function readDocuments(value: unknown): WorkspaceDocument[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.documents)) {
    return undefined;
  }

  const documents: WorkspaceDocument[] = [];
  for (const entry of value.documents) {
    if (!isRecord(entry)) {
      return undefined;
    }
    const status = readDocumentStatus(entry);
    const brief = entry.brief === null ? null : readDocumentBrief(entry.brief);
    const securityFlags = readStringArray(entry.securityFlags);
    if (
      typeof entry.documentId !== "string" ||
      typeof entry.groupId !== "string" ||
      typeof entry.groupTitle !== "string" ||
      typeof entry.filename !== "string" ||
      typeof entry.versionNumber !== "number" ||
      !Number.isInteger(entry.versionNumber) ||
      typeof entry.versionCount !== "number" ||
      !Number.isInteger(entry.versionCount) ||
      status === undefined ||
      brief === undefined ||
      securityFlags === undefined ||
      typeof entry.pageCount !== "number" ||
      typeof entry.tableCount !== "number" ||
      typeof entry.chunkCount !== "number"
    ) {
      return undefined;
    }
    documents.push({
      documentId: entry.documentId,
      groupId: entry.groupId,
      groupTitle: entry.groupTitle,
      filename: entry.filename,
      versionNumber: entry.versionNumber,
      versionCount: entry.versionCount,
      status,
      brief,
      securityFlags,
      pageCount: entry.pageCount,
      tableCount: entry.tableCount,
      chunkCount: entry.chunkCount,
      totalChunkCount:
        typeof entry.totalChunkCount === "number" && Number.isInteger(entry.totalChunkCount)
          ? entry.totalChunkCount
          : entry.chunkCount,
    });
  }
  return documents;
}

function readDeleteReceipt(value: unknown): DeleteReceipt | undefined {
  if (
    !isRecord(value) ||
    value.success !== true ||
    !Array.isArray(value.deletedDocumentIds) ||
    !value.deletedDocumentIds.every((id) => typeof id === "string") ||
    typeof value.purgedChunksCount !== "number" ||
    !Number.isInteger(value.purgedChunksCount) ||
    typeof value.remainingChunks !== "number" ||
    !Number.isInteger(value.remainingChunks) ||
    typeof value.filesRemoved !== "number" ||
    !Number.isInteger(value.filesRemoved)
  ) {
    return undefined;
  }
  return {
    success: true,
    deletedDocumentIds: value.deletedDocumentIds,
    purgedChunksCount: value.purgedChunksCount,
    remainingChunks: value.remainingChunks,
    filesRemoved: value.filesRemoved,
  };
}

async function readResponsePayload(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    return undefined;
  }
}

function readDocumentBrief(value: unknown): DocumentBrief | undefined {
  if (
    !isRecord(value) ||
    typeof value.tldr !== "string" ||
    typeof value.documentType !== "string" ||
    !Array.isArray(value.keyMetrics)
  ) {
    return undefined;
  }
  const keyMetrics: BriefMetric[] = [];
  for (const entry of value.keyMetrics) {
    if (
      !isRecord(entry) ||
      typeof entry.label !== "string" ||
      typeof entry.value !== "string"
    ) {
      return undefined;
    }
    keyMetrics.push({ label: entry.label, value: entry.value });
  }
  const keyEntities = readStringArray(value.keyEntities);
  const suggestedQuestions = readStringArray(value.suggestedQuestions);
  if (keyEntities === undefined || suggestedQuestions === undefined) {
    return undefined;
  }
  return {
    tldr: value.tldr,
    documentType: value.documentType,
    keyMetrics,
    keyEntities,
    suggestedQuestions,
  };
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    return undefined;
  }
  return value;
}

function readDocumentStatus(value: unknown): DocumentStatus | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const status = value.status;
  if (
    status === "uploading" ||
    status === "parsing_tables" ||
    status === "chunking" ||
    status === "embedding" ||
    status === "briefing" ||
    status === "ready" ||
    status === "failed"
  ) {
    return status;
  }
  return undefined;
}

function getApiError(value: unknown, status: number): string {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return `Request failed (${status}). Please try again.`;
}

function uploadFileWithProgress(
  formData: FormData,
  onProgress: (ratio: number) => void,
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${apiBaseUrl}/api/documents/upload`, true);
    request.withCredentials = true;
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total);
      }
    });
    request.addEventListener("load", () => {
      resolve({ status: request.status, responseText: request.responseText });
    });
    request.addEventListener("error", () => reject(new Error("Network error while uploading document.")));
    request.addEventListener("abort", () => reject(new Error("The document upload was cancelled.")));
    request.send(formData);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
