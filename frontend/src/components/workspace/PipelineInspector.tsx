"use client";

import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Circle, LoaderCircle, Search, Sparkles, Workflow } from "lucide-react";
import type { PipelineActivity } from "./types";

interface PipelineInspectorProps {
  activity: PipelineActivity;
  selectedDocumentCount: number;
  totalDocumentCount: number;
}

const stages = [
  { title: "Scope", description: "Active versions only" },
  { title: "Retrieve", description: "Vector + text evidence" },
  { title: "Ground", description: "Citations attached" },
  { title: "Generate", description: "Stream answer" },
];

export default function PipelineInspector({
  activity,
  selectedDocumentCount,
  totalDocumentCount,
}: PipelineInspectorProps) {
  const reduceMotion = useReducedMotion();
  const activeStage =
    activity.state === "retrieving" ? 1 :
      activity.state === "generating" ? 3 :
        activity.state === "complete" ? 4 : 0;
  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="rounded-2xl border border-cyan-100/10 bg-[#0b1019]/80 p-4 sm:p-5"
      aria-labelledby="pipeline-inspector-heading"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg border border-cyan-100/10 bg-cyan-100/[0.05] text-cyan-100">
            <Workflow size={15} aria-hidden="true" />
          </span>
          <div>
            <h2 id="pipeline-inspector-heading" className="text-xs font-semibold text-slate-100">
              Live RAG Pipeline Inspector
            </h2>
            <p className="mt-1 text-[10px] text-slate-500">
              {selectedDocumentCount > 0
                ? `${selectedDocumentCount} selected document${selectedDocumentCount === 1 ? "" : "s"}`
                : `All ${totalDocumentCount} active document${totalDocumentCount === 1 ? "" : "s"}`}
            </p>
          </div>
        </div>
        <p className="inline-flex items-center gap-2 text-[10px] text-slate-400" role="status">
          {activity.state === "retrieving" || activity.state === "generating" ? (
            <LoaderCircle size={12} className="animate-spin text-cyan-100 motion-reduce:animate-none" aria-hidden="true" />
          ) : activity.state === "complete" ? (
            <CheckCircle2 size={12} className="text-emerald-200" aria-hidden="true" />
          ) : activity.state === "error" ? (
            <Circle size={12} className="text-rose-200" aria-hidden="true" />
          ) : (
            <Search size={12} className="text-slate-500" aria-hidden="true" />
          )}
          {activity.detail}
        </p>
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-4">
        {stages.map((stage, index) => {
          const complete = index < activeStage;
          const current = index === activeStage && activeStage < stages.length &&
            (activity.state === "retrieving" || activity.state === "generating");
          return (
            <li
              key={stage.title}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                current
                  ? "border-cyan-100/20 bg-cyan-100/[0.045]"
                  : complete
                    ? "border-emerald-200/10 bg-emerald-200/[0.025]"
                    : "border-white/[0.05] bg-white/[0.015]"
              }`}
            >
              {current ? (
                <LoaderCircle size={13} className="shrink-0 animate-spin text-cyan-100 motion-reduce:animate-none" aria-hidden="true" />
              ) : complete ? (
                <CheckCircle2 size={13} className="shrink-0 text-emerald-200/80" aria-hidden="true" />
              ) : (
                <Circle size={13} className="shrink-0 text-slate-600" aria-hidden="true" />
              )}
              <span className="min-w-0">
                <span className="block text-[10px] font-medium text-slate-300">{stage.title}</span>
                <span className="mt-0.5 block truncate text-[9px] text-slate-600">{stage.description}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {activity.queryUnderstanding !== undefined && (
        <div className="mt-3 rounded-lg border border-cyan-100/[0.08] bg-black/15 px-3 py-2.5">
          <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-cyan-100/70">
            Query understanding · {activity.queryUnderstanding.detectedIntent.replaceAll("_", " ")}
          </p>
          <p className="mt-1 break-words text-[10px] leading-4 text-slate-300">
            {activity.queryUnderstanding.rewrittenQuery}
          </p>
          <p className="mt-1 text-[9px] text-slate-500">
            Analyzed {activity.queryUnderstanding.totalChunksAnalyzed} sections · carried forward{" "}
            {activity.queryUnderstanding.carriedForwardChunksCount} cited sections
          </p>
        </div>
      )}
      {activity.state === "idle" && (
        <p className="mt-3 flex items-center gap-1.5 text-[9px] text-slate-600">
          <Sparkles size={11} aria-hidden="true" />
          Ask a question to trace retrieval and generation live.
        </p>
      )}
    </motion.section>
  );
}
