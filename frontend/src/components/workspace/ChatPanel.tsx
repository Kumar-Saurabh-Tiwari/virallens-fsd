"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Copy, LoaderCircle, MessageSquareText, Plus, Send, Sparkles } from "lucide-react";
import InfoPopover from "./InfoPopover";
import type {
  ChatCitation,
  PipelineActivity,
  RetrievalCandidate,
  RetrievalUnderstanding,
} from "./types";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: ChatCitation[];
  retrievalTrace: RetrievalUnderstanding | null;
  retrievalTraceUnavailable: boolean;
  abstained: boolean;
}

interface ChatPanelProps {
  documentIds: string[];
  availableDocumentIds: string[];
  deletedDocumentIds: string[];
  documentsLoaded: boolean;
  onOpenCitation: (citation: ChatCitation) => void;
  onInspectTrace: (trace: RetrievalUnderstanding) => void;
  onPipelineActivityChange: (activity: PipelineActivity) => void;
}

export interface ChatPanelHandle {
  sendQuestion: (question: string) => void;
  startNewChat: () => void;
}

const ChatPanel = forwardRef<ChatPanelHandle, ChatPanelProps>(function ChatPanel(
  {
    documentIds,
    availableDocumentIds,
    deletedDocumentIds,
    documentsLoaded,
    onOpenCitation,
    onInspectTrace,
    onPipelineActivityChange,
  },
  ref,
) {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hydrating, setHydrating] = useState(true);
  const [creatingSession, setCreatingSession] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [hoveredCitationChunkId, setHoveredCitationChunkId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const endOfMessages = useRef<HTMLDivElement>(null);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const pendingQuestion = useRef<string | null>(null);
  const pendingNewChat = useRef(false);
  const busyRef = useRef(false);
  const hydratingRef = useRef(true);
  const creatingSessionRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncSessionUrl = useCallback(
    (activeSessionId: string): void => {
      const url = new URL(window.location.href);
      url.searchParams.set("session", activeSessionId);
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    },
    [router],
  );

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, reduceMotion]);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      if (toastTimer.current !== null) {
        clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;

    async function hydrateActiveSession(): Promise<void> {
      hydratingRef.current = true;
      setHydrating(true);
      setError(null);
      try {
        let requestedSessionId = new URLSearchParams(window.location.search).get("session");
        if (requestedSessionId === null) {
          const sessions = await fetchSessions();
          requestedSessionId = sessions[0]?.id ?? null;
        }
        if (requestedSessionId === null) {
          return;
        }
        const history = await fetchSessionMessages(requestedSessionId);
        if (!active) {
          return;
        }
        sessionIdRef.current = requestedSessionId;
        setSessionId(requestedSessionId);
        setMessages(history);
        syncSessionUrl(requestedSessionId);
        const latestTrace = [...history]
          .reverse()
          .find((message) => message.role === "assistant" && message.retrievalTrace !== null)
          ?.retrievalTrace;
        if (latestTrace !== undefined && latestTrace !== null) {
          onPipelineActivityChange({
            state: "complete",
            detail: "Loaded the latest saved retrieval trace.",
            queryUnderstanding: latestTrace,
          });
        }
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not restore this chat session.");
        }
      } finally {
        if (active) {
          hydratingRef.current = false;
          setHydrating(false);
        }
      }
    }

    void hydrateActiveSession();
    return () => {
      active = false;
    };
  }, [onPipelineActivityChange, syncSessionUrl]);

  const availableDocumentIdsKey = availableDocumentIds.join("|");
  const deletedDocumentIdsKey = deletedDocumentIds.join("|");
  useEffect(() => {
    if (!documentsLoaded) {
      return;
    }
    const availableIds = new Set(availableDocumentIdsKey.split("|").filter(Boolean));
    const deletedIds = new Set(deletedDocumentIdsKey.split("|").filter(Boolean));
    setMessages((current) =>
      current.map((message) => ({
        ...message,
        citations: message.citations.map((citation) => {
          const sourceDeleted = citation.sourceDeleted || deletedIds.has(citation.documentId);
          return {
            ...citation,
            sourceDeleted,
            sourceUnavailable: !sourceDeleted && !availableIds.has(citation.documentId),
          };
        }),
      })),
    );
  }, [availableDocumentIdsKey, deletedDocumentIdsKey, documentsLoaded]);

  const startNewChat = useCallback(() => {
    if (creatingSessionRef.current) {
      return;
    }
    if (busyRef.current || hydratingRef.current) {
      pendingNewChat.current = true;
      return;
    }
    setError(null);
    creatingSessionRef.current = true;
    setCreatingSession(true);
    void createSession()
      .then((newSessionId) => {
        sessionIdRef.current = newSessionId;
        setSessionId(newSessionId);
        setMessages([]);
        setInput("");
        setHoveredCitationChunkId(null);
        syncSessionUrl(newSessionId);
        onPipelineActivityChange({ state: "idle", detail: "Waiting for a question." });
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "Could not start a new chat.");
      })
      .finally(() => {
        creatingSessionRef.current = false;
        setCreatingSession(false);
      });
  }, [onPipelineActivityChange, syncSessionUrl]);

  useEffect(() => {
    if (!pendingNewChat.current || busy || hydrating || creatingSession) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (pendingNewChat.current && !busyRef.current && !creatingSessionRef.current) {
        pendingNewChat.current = false;
        startNewChat();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [busy, creatingSession, hydrating, startNewChat]);

  const sendMessage = useCallback(
    async (rawQuestion: string): Promise<void> => {
      const question = rawQuestion.trim();
      if (question.length === 0) {
        return;
      }
      if (hydratingRef.current || creatingSessionRef.current) {
        setError("Wait for the current chat session to finish loading.");
        return;
      }
      if (busyRef.current) {
        setError("Wait for the current answer to finish before sending another question.");
        return;
      }

      busyRef.current = true;
      setBusy(true);
      setError(null);
      setInput("");
      const controller = new AbortController();
      requestRef.current = controller;
      onPipelineActivityChange({
        state: "retrieving",
        detail: "Searching active document versions for relevant evidence.",
      });

      const userMessageId = createLocalId();
      const assistantMessageId = createLocalId();
      let queryUnderstanding: RetrievalUnderstanding | undefined;
      try {
        let currentSessionId = sessionIdRef.current;
        if (currentSessionId === null) {
          currentSessionId = await createSession(controller.signal);
          sessionIdRef.current = currentSessionId;
          setSessionId(currentSessionId);
          syncSessionUrl(currentSessionId);
        }

        setMessages((current) => [
          ...current,
          {
            id: userMessageId,
            role: "user",
            content: question,
            citations: [],
            retrievalTrace: null,
            retrievalTraceUnavailable: false,
            abstained: false,
          },
          {
            id: assistantMessageId,
            role: "assistant",
            content: "",
            citations: [],
            retrievalTrace: null,
            retrievalTraceUnavailable: false,
            abstained: false,
          },
        ]);
        const response = await fetch(
          `${apiBaseUrl}/api/chat/sessions/${currentSessionId}/messages`,
          {
            method: "POST",
            credentials: "include",
            signal: controller.signal,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              message: question,
              ...(documentIds.length > 0 ? { documentIds } : {}),
            }),
          },
        );
        if (!response.ok) {
          throw new Error(await readResponseError(response));
        }
        await consumeAnswerStream(response, {
          onRetrieval: (citations, abstained, understanding) => {
            queryUnderstanding = understanding;
            setMessages((current) =>
              updateMessage(current, assistantMessageId, (message) => ({
                ...message,
                citations,
                retrievalTrace: understanding ?? null,
                abstained,
              })),
            );
            onPipelineActivityChange(
              abstained
                ? {
                    state: "complete",
                    detail: "No sufficiently relevant active-version evidence was found.",
                    ...(understanding === undefined ? {} : { queryUnderstanding: understanding }),
                  }
                : {
                    state: "generating",
                    detail: `${understanding?.totalChunksAnalyzed ?? citations.length} candidate section${(understanding?.totalChunksAnalyzed ?? citations.length) === 1 ? "" : "s"} retrieved; grounding the answer.`,
                    ...(understanding === undefined ? {} : { queryUnderstanding: understanding }),
                  },
            );
          },
          onToken: (token) => {
            setMessages((current) =>
              updateMessage(current, assistantMessageId, (message) => ({
                ...message,
                content: message.content + token,
              })),
            );
          },
          onDone: (content, citations) => {
            setMessages((current) =>
              updateMessage(current, assistantMessageId, (message) => ({
                ...message,
                content,
                citations,
                abstained: citations.length === 0 && message.abstained,
              })),
            );
            onPipelineActivityChange({
              state: "complete",
              detail: `Answer complete with ${citations.length} source citation${citations.length === 1 ? "" : "s"}.`,
              ...(queryUnderstanding === undefined ? {} : { queryUnderstanding }),
            });
          },
        });
      } catch (cause: unknown) {
        if (!(cause instanceof DOMException && cause.name === "AbortError")) {
          const message = cause instanceof Error ? cause.message : "The answer could not be completed.";
          setError(message);
          setMessages((current) =>
            current.filter((entry) => entry.id !== assistantMessageId || entry.content.length > 0),
          );
          onPipelineActivityChange({ state: "error", detail: message });
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
        if (requestRef.current === controller) {
          requestRef.current = null;
        }
      }
    },
    [documentIds, onPipelineActivityChange, syncSessionUrl],
  );

  useEffect(() => {
    const queuedQuestion = pendingQuestion.current;
    if (queuedQuestion === null || pendingNewChat.current || busy || hydrating || creatingSession) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (
        pendingQuestion.current !== queuedQuestion ||
        busyRef.current ||
        hydratingRef.current ||
        creatingSessionRef.current
      ) {
        return;
      }
      pendingQuestion.current = null;
      questionInput.current?.focus();
      void sendMessage(queuedQuestion);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [busy, creatingSession, hydrating, sendMessage]);

  useImperativeHandle(
    ref,
    () => ({
      sendQuestion: (question) => {
        questionInput.current?.focus();
        if (busyRef.current || hydratingRef.current || creatingSessionRef.current) {
          if (pendingQuestion.current === null) {
            pendingQuestion.current = question;
            setInput(question);
          } else {
            setError("A suggested question is already waiting to be sent.");
          }
          return;
        }
        void sendMessage(question);
      },
      startNewChat,
    }),
    [sendMessage, startNewChat],
  );

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await sendMessage(input);
  }

  async function copyWithCitations(message: ChatMessage): Promise<void> {
    const sources = message.citations.map((citation) => {
      const kind = citation.contentType === "table" ? "Table" : "Text";
      return `[${citation.number}] ${citation.filename} v${citation.versionNumber} (Page ${citation.pageNumber}, ${kind})`;
    });
    const verifiedAnswer = sources.length > 0
      ? `${message.content}\n\nSources:\n${sources.join("\n")}`
      : message.content;
    try {
      await navigator.clipboard.writeText(verifiedAnswer);
      setCopiedMessageId(message.id);
      if (toastTimer.current !== null) {
        clearTimeout(toastTimer.current);
      }
      toastTimer.current = setTimeout(() => setCopiedMessageId(null), 2200);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? `Could not copy the answer: ${cause.message}` : "Could not copy the answer.");
    }
  }

  function openCitation(citation: ChatCitation): void {
    const deletedIds = new Set(deletedDocumentIdsKey.split("|").filter(Boolean));
    if (citation.sourceDeleted || deletedIds.has(citation.documentId) || !documentsLoaded) {
      return;
    }
    const availableIds = new Set(availableDocumentIdsKey.split("|").filter(Boolean));
    if (!availableIds.has(citation.documentId)) {
      setMessages((current) =>
        current.map((message) => ({
          ...message,
          citations: message.citations.map((item) =>
            item.chunkId === citation.chunkId ? { ...item, sourceUnavailable: true } : item,
          ),
        })),
      );
      return;
    }
    onOpenCitation(citation);
  }

  return (
    <section
      className="chat-panel flex min-h-[420px] flex-col overflow-hidden rounded-3xl border border-white/[0.09] bg-slate-950/45 backdrop-blur-2xl"
      aria-labelledby="chat-heading"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-cyan-100/10 bg-cyan-100/[0.05] text-cyan-100">
            <MessageSquareText size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 id="chat-heading" className="text-sm font-semibold text-slate-100">Grounded chat</h2>
              <InfoPopover
                title="Grounded answers"
                description="Answers cite retrieved passages from your active documents. When the evidence does not meet the confidence gate, DocuLens abstains instead of guessing."
                tip="Select the citation badges to inspect their source passage and page."
              />
            </div>
            <p className="mt-0.5 truncate text-[10px] text-slate-500">
              {documentIds.length > 0
                ? `Scoped to ${documentIds.length} selected active document${documentIds.length === 1 ? "" : "s"}`
                : "Searching all active document versions"}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || hydrating || creatingSession}
          onClick={startNewChat}
          className="cream-button-glass inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-2 text-[11px] text-slate-300 transition hover:border-cyan-100/20 hover:text-white disabled:opacity-40"
        >
          <Plus size={13} aria-hidden="true" />
          New chat
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" aria-live="polite">
        {hydrating ? (
          <div className="space-y-4 py-2" role="status" aria-label="Loading saved conversation">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className={`max-w-[82%] space-y-3 rounded-2xl border border-white/[0.06] p-4 ${
                  item === 1 ? "ml-auto" : ""
                }`}
              >
                <div className="h-2 w-16 animate-pulse rounded bg-white/[0.08]" />
                <div className="h-2 w-full animate-pulse rounded bg-white/[0.06]" />
                <div className="h-2 w-4/5 animate-pulse rounded bg-white/[0.06]" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-6 text-center">
            <span className="grid size-11 place-items-center rounded-2xl border border-cyan-100/10 bg-cyan-100/[0.04] text-cyan-100/80">
              <Sparkles size={17} aria-hidden="true" />
            </span>
            <p className="mt-4 text-sm font-medium text-slate-300">Ask your documents</p>
            <p className="mt-2 max-w-xs text-xs leading-5 text-slate-500">
              Answers are grounded in active document versions and include clickable page citations.
            </p>
          </div>
        ) : (
          messages.map((message) => (
            <article
              key={message.id}
              className={`max-w-[94%] rounded-2xl border px-4 py-3 ${
                message.role === "user"
                  ? "chat-user-bubble ml-auto border-cyan-100/10 bg-cyan-100/[0.05]"
                  : "chat-assistant-bubble mr-auto border-white/[0.07] bg-white/[0.025]"
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  {message.role === "user" ? "You" : "DocuLens"}
                </p>
                {message.role === "assistant" && (
                  <div className="flex items-center gap-1">
                    {message.retrievalTrace !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          const trace = message.retrievalTrace;
                          if (trace !== null) {
                            onInspectTrace(trace);
                          }
                        }}
                        className="rounded-md px-2 py-1 text-[10px] text-slate-500 transition hover:bg-white/[0.06] hover:text-cyan-100"
                      >
                        Inspect RAG
                      </button>
                    )}
                    {message.content.length > 0 && (
                      <button
                        type="button"
                        aria-label="Copy verified answer with citations"
                        onClick={() => void copyWithCitations(message)}
                        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] text-slate-500 transition hover:bg-white/[0.06] hover:text-cyan-100"
                      >
                        {copiedMessageId === message.id ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          <Copy size={12} aria-hidden="true" />
                        )}
                        {copiedMessageId === message.id ? "Copied" : "Copy with citations"}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {message.abstained && (
                <div className="mt-3 rounded-xl border border-amber-200/10 bg-amber-100/[0.035] px-3 py-2 text-[11px] leading-5 text-amber-100/70">
                  I couldn&apos;t find enough supporting evidence in the loaded documents to answer this.
                </div>
              )}
              {message.retrievalTraceUnavailable && (
                <p className="mt-2 text-[10px] text-slate-500">
                  Saved retrieval details are unavailable for this message.
                </p>
              )}
              {message.content.length > 0 ? (
                <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-300">
                  {message.role === "assistant"
                    ? renderCitationAwareContent(
                        message.content,
                        message.citations,
                        openCitation,
                        hoveredCitationChunkId,
                        setHoveredCitationChunkId,
                      )
                    : message.content}
                </p>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-xs text-slate-500" role="status">
                  <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Retrieving and drafting an evidence-based answer…
                </p>
              )}
              {message.citations.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
                  {message.citations.map((citation) =>
                    citation.sourceDeleted || citation.sourceUnavailable || !documentsLoaded ? (
                      <span
                        key={`${message.id}-${citation.number}-${citation.chunkId}`}
                        onMouseEnter={() => setHoveredCitationChunkId(citation.chunkId)}
                        onMouseLeave={() => setHoveredCitationChunkId(null)}
                        title={
                          citation.sourceDeleted
                            ? "This source document was deleted."
                            : citation.sourceUnavailable
                              ? "This source is not available in the active workspace."
                              : "Checking source availability…"
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-slate-500"
                      >
                        [{citation.number}] {citation.sourceDeleted
                          ? `${citation.filename} (Deleted)`
                          : documentsLoaded
                            ? "Source unavailable"
                            : "Checking source"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        key={`${message.id}-${citation.number}-${citation.chunkId}`}
                        onClick={() => openCitation(citation)}
                        onMouseEnter={() => setHoveredCitationChunkId(citation.chunkId)}
                        onMouseLeave={() => setHoveredCitationChunkId(null)}
                        onFocus={() => setHoveredCitationChunkId(citation.chunkId)}
                        onBlur={() => setHoveredCitationChunkId(null)}
                        title={`${citation.filename} · page ${citation.pageNumber}\n${citation.quote}`}
                        className={`citation-pill inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                          hoveredCitationChunkId === citation.chunkId
                            ? "border-cyan-100/45 bg-cyan-100/[0.14] text-cyan-50"
                            : "border-cyan-100/15 bg-cyan-100/[0.045] text-cyan-100 hover:border-cyan-100/35 hover:bg-cyan-100/[0.09]"
                        }`}
                      >
                        [{citation.number}] {citation.filename} · p.{citation.pageNumber}
                      </button>
                    ),
                  )}
                </div>
              )}
            </article>
          ))
        )}
        <div ref={endOfMessages} />
      </div>

      {error !== null && (
        <p className="mx-4 mb-3 rounded-xl border border-rose-200/15 bg-rose-200/[0.05] px-3 py-2 text-xs text-rose-100" role="alert">
          {error}
        </p>
      )}

      <form className="border-t border-white/[0.07] p-3 sm:p-4" onSubmit={(event) => void submit(event)}>
        <div className="cream-composer flex items-end gap-2 rounded-2xl border border-white/[0.09] bg-black/20 p-2 focus-within:border-cyan-100/25">
          <textarea
            ref={questionInput}
            aria-label="Ask a question about your documents"
            className="max-h-32 min-h-10 flex-1 resize-y bg-transparent px-2 py-2 text-xs leading-5 text-slate-100 outline-none placeholder:text-slate-600"
            disabled={busy || hydrating || creatingSession}
            maxLength={10_000}
            placeholder="Ask a question about your documents…"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage(input);
              }
            }}
          />
          <button
            type="submit"
            aria-label="Send question"
            disabled={busy || hydrating || creatingSession || input.trim().length === 0}
            className="cream-button-primary grid size-9 shrink-0 place-items-center rounded-xl bg-cyan-200 text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? (
              <LoaderCircle size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Send size={14} aria-hidden="true" />
            )}
          </button>
        </div>
        <p className="mt-2 px-1 text-[9px] text-slate-600">
          Enter to send · Shift+Enter for a new line · Archived versions are excluded from retrieval
        </p>
      </form>

      <AnimatePresence>
        {copiedMessageId !== null && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-none fixed bottom-5 right-5 z-[90] rounded-xl border border-emerald-200/20 bg-[#101b1a]/95 px-4 py-3 text-xs font-medium text-emerald-100 shadow-xl"
            role="status"
          >
            <span className="inline-flex items-center gap-2">
              <Check size={14} aria-hidden="true" />
              Copied with Citations
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      <span className="sr-only">Chat session {sessionId === null ? "not started" : "active"}</span>
    </section>
  );
});

ChatPanel.displayName = "ChatPanel";

interface StreamCallbacks {
  onRetrieval: (
    citations: ChatCitation[],
    abstained: boolean,
    understanding?: RetrievalUnderstanding,
  ) => void;
  onToken: (token: string) => void;
  onDone: (content: string, citations: ChatCitation[]) => void;
}

async function consumeAnswerStream(response: Response, callbacks: StreamCallbacks): Promise<void> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error("The server did not provide an answer stream.");
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  while (true) {
    const result = await reader.read();
    buffer += result.done ? decoder.decode() : decoder.decode(result.value, { stream: true });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary >= 0) {
      const delimiter = buffer.slice(boundary).match(/^\r?\n\r?\n/)?.[0] ?? "\n\n";
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + delimiter.length);
      completed = dispatchEventBlock(block, callbacks) || completed;
      boundary = buffer.search(/\r?\n\r?\n/);
    }
    if (result.done) {
      if (buffer.trim().length > 0) {
        completed = dispatchEventBlock(buffer, callbacks) || completed;
      }
      break;
    }
  }

  if (!completed) {
    throw new Error("The answer stream ended before the response was complete.");
  }
}

function dispatchEventBlock(block: string, callbacks: StreamCallbacks): boolean {
  let eventName = "";
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      data.push(line.slice(5).trimStart());
    }
  }
  if (eventName.length === 0 || data.length === 0) {
    return false;
  }

  const parsed: unknown = JSON.parse(data.join("\n"));
  if (!isRecord(parsed)) {
    throw new Error("The answer stream returned an invalid event.");
  }
  switch (eventName) {
    case "retrieval": {
      const citations = readCitations(parsed.citations);
      if (citations === undefined) {
        throw new Error("The answer stream returned invalid source citations.");
      }
      callbacks.onRetrieval(
        citations,
        parsed.abstained === true,
        readRetrievalUnderstanding(parsed.trace),
      );
      return false;
    }
    case "token":
      if (typeof parsed.token !== "string") {
        throw new Error("The answer stream returned an invalid token.");
      }
      callbacks.onToken(parsed.token);
      return false;
    case "done": {
      const citations = readCitations(parsed.citations);
      if (typeof parsed.content !== "string" || citations === undefined) {
        throw new Error("The answer stream returned an invalid final response.");
      }
      callbacks.onDone(parsed.content, citations);
      return true;
    }
    case "error":
      throw new Error(typeof parsed.error === "string" ? parsed.error : "The answer stream failed.");
    default:
      return false;
  }
}

function readCitations(value: unknown): ChatCitation[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const citations: ChatCitation[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      typeof entry.number !== "number" ||
      typeof entry.chunkId !== "string" ||
      typeof entry.documentId !== "string" ||
      typeof entry.filename !== "string" ||
      typeof entry.versionNumber !== "number" ||
      typeof entry.pageNumber !== "number" ||
      typeof entry.chunkIndex !== "number" ||
      (entry.contentType !== "text" && entry.contentType !== "table") ||
      typeof entry.quote !== "string" ||
      (entry.sourceDeleted !== undefined && typeof entry.sourceDeleted !== "boolean")
    ) {
      return undefined;
    }
    citations.push({
      number: entry.number,
      chunkId: entry.chunkId,
      documentId: entry.documentId,
      filename: entry.filename,
      versionNumber: entry.versionNumber,
      pageNumber: entry.pageNumber,
      chunkIndex: entry.chunkIndex,
      contentType: entry.contentType,
      quote: entry.quote,
      ...(entry.sourceDeleted === true ? { sourceDeleted: true } : {}),
    });
  }
  return citations;
}

function readRetrievalUnderstanding(value: unknown): RetrievalUnderstanding | undefined {
  if (
    !isRecord(value) ||
    (value.detectedIntent !== "overview_or_explain_doc" &&
      value.detectedIntent !== "follow_up_elaboration" &&
      value.detectedIntent !== "multi_part_analysis" &&
      value.detectedIntent !== "specific_lookup") ||
    typeof value.rewrittenQuery !== "string" ||
    typeof value.carriedForwardChunksCount !== "number" ||
    typeof value.totalChunksAnalyzed !== "number"
  ) {
    return undefined;
  }
  const candidates = readRetrievalCandidates(value.candidates);
  if (candidates === undefined) {
    return undefined;
  }
  return {
    detectedIntent: value.detectedIntent,
    rewrittenQuery: value.rewrittenQuery,
    carriedForwardChunksCount: value.carriedForwardChunksCount,
    totalChunksAnalyzed: value.totalChunksAnalyzed,
    candidates,
  };
}

function readRetrievalCandidates(value: unknown): RetrievalCandidate[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const candidates: RetrievalCandidate[] = [];
  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      typeof candidate.candidateNumber !== "number" ||
      typeof candidate.chunkId !== "string" ||
      typeof candidate.documentId !== "string" ||
      typeof candidate.filename !== "string" ||
      typeof candidate.versionNumber !== "number" ||
      typeof candidate.chunkIndex !== "number" ||
      typeof candidate.pageNumber !== "number" ||
      (candidate.contentType !== "text" && candidate.contentType !== "table") ||
      typeof candidate.content !== "string" ||
      typeof candidate.rrfScore !== "number" ||
      (candidate.vectorScore !== undefined && typeof candidate.vectorScore !== "number") ||
      (candidate.textScore !== undefined && typeof candidate.textScore !== "number")
    ) {
      return undefined;
    }
    candidates.push({
      candidateNumber: candidate.candidateNumber,
      chunkId: candidate.chunkId,
      documentId: candidate.documentId,
      filename: candidate.filename,
      versionNumber: candidate.versionNumber,
      chunkIndex: candidate.chunkIndex,
      pageNumber: candidate.pageNumber,
      contentType: candidate.contentType,
      content: candidate.content,
      ...(candidate.vectorScore === undefined ? {} : { vectorScore: candidate.vectorScore }),
      ...(candidate.textScore === undefined ? {} : { textScore: candidate.textScore }),
      rrfScore: candidate.rrfScore,
    });
  }
  return candidates;
}

function renderCitationAwareContent(
  content: string,
  citations: readonly ChatCitation[],
  onOpenCitation: (citation: ChatCitation) => void,
  hoveredCitationChunkId: string | null,
  onHoverCitation: (chunkId: string | null) => void,
): ReactNode[] {
  const citationsByNumber = new Map(citations.map((citation) => [citation.number, citation]));
  const parts: ReactNode[] = [];
  const markerPattern = /\[(\d+)\]/g;
  let cursor = 0;
  for (const match of content.matchAll(markerPattern)) {
    const markerIndex = match.index;
    const marker = match[0];
    const citationNumber = Number(match[1]);
    const citation = citationsByNumber.get(citationNumber);
    if (markerIndex === undefined) {
      continue;
    }
    if (markerIndex > cursor) {
      parts.push(content.slice(cursor, markerIndex));
    }
    if (citation === undefined) {
      parts.push(marker);
    } else {
      const highlighted = hoveredCitationChunkId === citation.chunkId;
      parts.push(
        <sup key={`${markerIndex}-${citation.chunkId}`} className="align-super">
          {citation.sourceDeleted || citation.sourceUnavailable ? (
            <span
              onMouseEnter={() => onHoverCitation(citation.chunkId)}
              onMouseLeave={() => onHoverCitation(null)}
              title={
                citation.sourceDeleted
                  ? `${citation.filename} was deleted.`
                  : "This source is not available in the active workspace."
              }
              className="mx-0.5 inline-flex rounded-md border border-white/[0.08] px-1.5 py-0.5 align-middle text-[9px] font-semibold leading-none text-slate-500"
            >
              [{citation.number}]
            </span>
          ) : (
            <button
              type="button"
              aria-label={`Open source ${citation.number}: ${citation.filename}, page ${citation.pageNumber}`}
              onClick={() => onOpenCitation(citation)}
              onMouseEnter={() => onHoverCitation(citation.chunkId)}
              onMouseLeave={() => onHoverCitation(null)}
              onFocus={() => onHoverCitation(citation.chunkId)}
              onBlur={() => onHoverCitation(null)}
              title={`${citation.filename} · page ${citation.pageNumber}\n${citation.quote}`}
              className={`citation-pill mx-0.5 inline-flex rounded-md border px-1.5 py-0.5 align-middle text-[9px] font-semibold leading-none transition ${
                highlighted
                  ? "border-cyan-100/45 bg-cyan-100/[0.14] text-cyan-50"
                  : "border-cyan-100/20 bg-cyan-100/[0.06] text-cyan-100 hover:border-cyan-100/40 hover:bg-cyan-100/[0.12]"
              }`}
            >
              [{citation.number}]
            </button>
          )}
        </sup>,
      );
    }
    cursor = markerIndex + marker.length;
  }
  if (cursor < content.length) {
    parts.push(content.slice(cursor));
  }
  return parts;
}

async function createSession(signal?: AbortSignal): Promise<string> {
  const response = await fetch(`${apiBaseUrl}/api/chat/sessions`, {
    method: "POST",
    credentials: "include",
    ...(signal === undefined ? {} : { signal }),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error(await readResponseError(response));
  }
  const payload: unknown = await response.json();
  if (!isRecord(payload) || !isRecord(payload.session) || typeof payload.session.id !== "string") {
    throw new Error("The server returned an invalid chat session.");
  }
  return payload.session.id;
}

async function fetchSessions(): Promise<Array<{ id: string }>> {
  const response = await fetch(`${apiBaseUrl}/api/chat/sessions`, { credentials: "include" });
  if (!response.ok) {
    throw new Error(await readResponseError(response));
  }
  const payload: unknown = await response.json();
  if (!isRecord(payload) || !Array.isArray(payload.sessions)) {
    throw new Error("The server returned an invalid chat session list.");
  }
  const sessions: Array<{ id: string }> = [];
  for (const session of payload.sessions) {
    if (!isRecord(session) || typeof session.id !== "string") {
      throw new Error("The server returned an invalid chat session.");
    }
    sessions.push({ id: session.id });
  }
  return sessions;
}

async function fetchSessionMessages(sessionId: string): Promise<ChatMessage[]> {
  const response = await fetch(
    `${apiBaseUrl}/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    { credentials: "include" },
  );
  if (!response.ok) {
    throw new Error(await readResponseError(response));
  }
  const payload: unknown = await response.json();
  if (!isRecord(payload) || !Array.isArray(payload.messages)) {
    throw new Error("The server returned invalid chat history.");
  }
  return payload.messages.map((value): ChatMessage => {
    if (
      !isRecord(value) ||
      typeof value.id !== "string" ||
      (value.role !== "user" && value.role !== "assistant") ||
      typeof value.content !== "string"
    ) {
      throw new Error("The server returned an invalid chat message.");
    }
    const citations = readCitations(value.citations);
    if (citations === undefined) {
      throw new Error("The server returned invalid source citations.");
    }
    let retrievalTrace: RetrievalUnderstanding | null = null;
    let retrievalTraceUnavailable = false;
    if (value.retrievalTrace !== null && value.retrievalTrace !== undefined) {
      const parsedTrace = readRetrievalUnderstanding(value.retrievalTrace);
      if (parsedTrace === undefined) {
        retrievalTraceUnavailable = true;
      } else {
        retrievalTrace = parsedTrace;
      }
    }
    return {
      id: value.id,
      role: value.role,
      content: value.content,
      citations,
      retrievalTrace,
      retrievalTraceUnavailable,
      abstained: value.abstained === true,
    };
  });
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

function updateMessage(
  messages: ChatMessage[],
  id: string,
  update: (message: ChatMessage) => ChatMessage,
): ChatMessage[] {
  return messages.map((message) => (message.id === id ? update(message) : message));
}

function createLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default ChatPanel;
