"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileText, LoaderCircle, LogOut, Upload } from "lucide-react";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

type AuthMode = "login" | "register";
type DocumentStatus =
  | "uploading"
  | "parsing_tables"
  | "chunking"
  | "embedding"
  | "briefing"
  | "ready"
  | "failed";

interface User {
  id: string;
  email: string;
  name: string;
}

interface UploadJob {
  documentId: string;
  filename: string;
  status: DocumentStatus;
}

interface WorkspaceDocument {
  documentId: string;
  filename: string;
  versionNumber: number;
  status: DocumentStatus;
  summary: string;
  suggestedQuestions: string[];
  pageCount: number;
}

export default function WorkspacePage() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadJob, setUploadJob] = useState<UploadJob | null>(null);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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
  }, []);

  useEffect(() => {
    if (user === null) {
      return;
    }

    let active = true;
    void fetchDocuments()
      .then((loadedDocuments) => {
        if (active) {
          setDocuments(loadedDocuments);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load your documents.");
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
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function submitUpload(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedFile === null) {
      setError("Choose a document before uploading.");
      return;
    }

    setBusy(true);
    setError(null);
    const formData = new FormData();
    formData.append("file", selectedFile);
    try {
      const response = await fetch(`${apiBaseUrl}/api/documents/upload`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(getApiError(payload, response.status));
      }
      const documentId = readDocumentId(payload);
      if (documentId === undefined) {
        throw new Error("The server accepted the upload but returned no document ID.");
      }
      setUploadJob({ documentId, filename: selectedFile.name, status: "uploading" });
      setDocuments((current) => [
        {
          documentId,
          filename: selectedFile.name,
          versionNumber: readVersionNumber(payload) ?? 1,
          status: "uploading",
          summary: "",
          suggestedQuestions: [],
          pageCount: 0,
        },
        ...current.filter((document) => document.filename !== selectedFile.name),
      ]);
      setSelectedFile(null);
      if (fileInput.current !== null) {
        fileInput.current.value = "";
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "The document could not be uploaded.");
    } finally {
      setBusy(false);
    }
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
      setDocuments([]);
      setSelectedFile(null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden px-6 py-8 text-white sm:px-10 lg:px-16">
      <div aria-hidden="true" className="aurora pointer-events-none fixed inset-0 -z-10" />
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl flex-col">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm text-slate-300 transition hover:text-white">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to DocuLens
          </Link>
          {user !== null && (
            <button
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
              type="button"
              disabled={busy}
              onClick={() => void signOut()}
            >
              <LogOut size={15} aria-hidden="true" />
              Sign out
            </button>
          )}
        </header>

        <section className="flex flex-1 items-center justify-center py-12">
          {checkingSession ? (
            <div className="flex items-center gap-3 text-slate-300" role="status">
              <LoaderCircle className="animate-spin" size={20} aria-hidden="true" />
              Checking your session…
            </div>
          ) : user === null ? (
            <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-950/70 p-7 shadow-2xl backdrop-blur-xl sm:p-9">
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
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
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
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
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
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/50"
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
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-200 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={busy}
                  type="submit"
                >
                  {busy && <LoaderCircle className="animate-spin" size={17} aria-hidden="true" />}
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
          ) : (
            <div className="w-full max-w-2xl rounded-3xl border border-white/10 bg-slate-950/70 p-7 shadow-2xl backdrop-blur-xl sm:p-10">
              <p className="text-sm font-medium text-cyan-200">YOUR DOCUMENT WORKSPACE</p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                Welcome, {user.name}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Upload a PDF, DOCX, TXT, or Markdown file to get started.
              </p>

              {error !== null && <ErrorBanner message={error} />}

              <form className="mt-7" onSubmit={(event) => void submitUpload(event)}>
                <input
                  ref={fileInput}
                  accept=".pdf,.docx,.txt,.md,.markdown"
                  className="sr-only"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
                <button
                  className="flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-cyan-100/25 bg-cyan-100/[0.03] px-6 py-8 text-center transition hover:border-cyan-100/50 hover:bg-cyan-100/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200"
                  type="button"
                  onClick={() => fileInput.current?.click()}
                >
                  {selectedFile === null ? (
                    <>
                      <span className="grid size-12 place-items-center rounded-2xl bg-cyan-100/10 text-cyan-100">
                        <Upload size={21} aria-hidden="true" />
                      </span>
                      <span className="font-medium text-slate-100">Choose a document</span>
                      <span className="text-xs text-slate-500">Maximum file size: 25 MB</span>
                    </>
                  ) : (
                    <>
                      <FileText size={24} className="text-cyan-100" aria-hidden="true" />
                      <span className="max-w-full break-all font-medium text-slate-100">{selectedFile.name}</span>
                      <span className="text-xs text-slate-500">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to choose another file
                      </span>
                    </>
                  )}
                </button>
                <button
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-200 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={busy || selectedFile === null}
                  type="submit"
                >
                  {busy && <LoaderCircle className="animate-spin" size={17} aria-hidden="true" />}
                  Upload document
                </button>
              </form>

              <section className="mt-8 space-y-4" aria-labelledby="documents-heading">
                <h2 id="documents-heading" className="text-lg font-semibold text-slate-100">
                  Your documents
                </h2>
                {documents.length === 0 ? (
                  <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
                    Your uploaded documents will appear here.
                  </p>
                ) : (
                  documents.map((document) => (
                    <article
                      className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                      key={document.documentId}
                    >
                      <div className="flex items-start gap-3">
                        {document.status === "ready" ? (
                          <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-300" size={18} aria-hidden="true" />
                        ) : document.status === "failed" ? (
                          <span className="mt-0.5 shrink-0 text-rose-300" aria-hidden="true">!</span>
                        ) : (
                          <LoaderCircle className="mt-0.5 shrink-0 animate-spin text-cyan-200" size={18} aria-hidden="true" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-all text-sm font-medium text-slate-100">{document.filename}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            Version {document.versionNumber} · {getStatusLabel(document.status)}
                            {document.pageCount > 0 ? ` · ${document.pageCount} pages` : ""}
                          </p>
                          {document.status === "ready" && (
                            <>
                              <a
                                className="mt-3 inline-flex text-sm font-medium text-cyan-200 underline-offset-4 hover:underline"
                                href={`${apiBaseUrl}/api/documents/${document.documentId}/file`}
                                rel="noopener noreferrer"
                                target="_blank"
                              >
                                Open original document
                              </a>
                              {document.summary.length > 0 && (
                                <div className="mt-4 border-t border-white/10 pt-4">
                                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                                    Summary
                                  </h3>
                                  <p className="mt-2 text-sm leading-6 text-slate-300">{document.summary}</p>
                                </div>
                              )}
                              {document.suggestedQuestions.length > 0 && (
                                <div className="mt-4">
                                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                                    Suggested questions
                                  </h3>
                                  <ul className="mt-2 space-y-1 text-sm text-slate-400">
                                    {document.suggestedQuestions.map((question) => (
                                      <li key={question}>{question}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </section>
            </div>
          )}
        </section>
      </div>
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

function readUser(value: unknown): User | undefined {
  if (!isRecord(value) || !isRecord(value.user)) {
    return undefined;
  }
  const { id, email, name } = value.user;
  if (typeof id !== "string" || typeof email !== "string" || typeof name !== "string") {
    return undefined;
  }
  return { id, email, name };
}

function readDocumentId(value: unknown): string | undefined {
  if (!isRecord(value) || typeof value.documentId !== "string") {
    return undefined;
  }
  return value.documentId;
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
    if (
      typeof entry.documentId !== "string" ||
      typeof entry.filename !== "string" ||
      typeof entry.versionNumber !== "number" ||
      !Number.isInteger(entry.versionNumber) ||
      status === undefined ||
      typeof entry.summary !== "string" ||
      !Array.isArray(entry.suggestedQuestions) ||
      !entry.suggestedQuestions.every((question) => typeof question === "string") ||
      typeof entry.pageCount !== "number"
    ) {
      return undefined;
    }
    documents.push({
      documentId: entry.documentId,
      filename: entry.filename,
      versionNumber: entry.versionNumber,
      status,
      summary: entry.summary,
      suggestedQuestions: entry.suggestedQuestions,
      pageCount: entry.pageCount,
    });
  }
  return documents;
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

function getStatusLabel(status: DocumentStatus): string {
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
      return "Generating a summary and suggested questions";
    case "ready":
      return "Document is ready";
    case "failed":
      return "Processing failed. Check your API and database configuration, then try uploading again.";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
