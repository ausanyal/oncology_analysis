"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  Brain,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Loader2,
  Lock,
  Paperclip,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatMessage,
  MemoryArtifact,
  PrivacyMode,
  TrendSynthesis,
  TrendTrack,
} from "@/lib/types";
import type { ClientRecord } from "./RecordDetailPanel";
import { MarkdownMessage } from "./MarkdownMessage";

interface CareChatViewProps {
  patientName: string;
  geminiModel: string;
  isCloudRun: boolean;
  recordsCount: number;
  memoriesCount: number;
  trendsCache: Partial<Record<TrendTrack, TrendSynthesis>>;
  messages: ChatMessage[];
  defaultMode: PrivacyMode;
  scopedRecord: ClientRecord | null;
  onClearScopedRecord: () => void;
  onMessagesChange: (messages: ChatMessage[]) => void;
  onMemoriesChange: (memories: MemoryArtifact[]) => void;
  onJumpToRecord: (recordId: string) => void;
  onOpenMemoryTab: () => void;
}

const CLINICAL_POWER_PROMPTS = [
  {
    title: "Pre-Treatment Readiness & Safety Check",
    prompt:
      "Cross-check our latest blood reports, body weight trajectory, PET-CT scan, and active medications: is there anything important we should verify with the oncologist before the next weekly oral dose or immunotherapy infusion?",
  },
  {
    title: "Immunotherapy Side-Effect (irAE) Screen",
    prompt:
      "Screen all uploaded blood reports, PET-CT scans, and discharge summaries for any immunotherapy-related signals (Lipase, TSH/T3, Morning Cortisol, Eosinophils, liver enzymes, lung or stomach inflammation) and explain what looks reassuring vs what to watch.",
  },
  {
    title: "Longitudinal PET-CT & Tumor Trajectory",
    prompt:
      "Compare every uploaded PET-CT scan and biopsy chronologically. Summarize how the cancer, target lymph nodes, reactive chest nodes, and non-cancer findings (like gastritis) have evolved over time.",
  },
  {
    title: "60-Second Oncologist Visit Briefing",
    prompt:
      "Prepare a calm, structured 60-second briefing combining all uploaded reports, recent lab trends, and the top 5 priority questions we should ask at our next oncology appointment.",
  },
];

export function CareChatView({
  patientName,
  geminiModel,
  isCloudRun,
  recordsCount,
  memoriesCount,
  trendsCache,
  messages,
  defaultMode,
  scopedRecord,
  onClearScopedRecord,
  onMessagesChange,
  onMemoriesChange,
  onJumpToRecord,
  onOpenMemoryTab,
}: CareChatViewProps) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<PrivacyMode>(
    isCloudRun ? "cloud_gemini" : defaultMode
  );
  const [thinkingLevel, setThinkingLevel] = useState<"high" | "xhigh">("high");
  const [enableWebSearch, setEnableWebSearch] = useState(false);
  const [autoLearnMemory, setAutoLearnMemory] = useState(true);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(isCloudRun ? "cloud_gemini" : defaultMode);
  }, [defaultMode, isCloudRun]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const savedTrendCount = Object.keys(trendsCache).length;

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if ((!q && !attachment) || sending) return;
    setError(null);
    setSending(true);
    setInput("");
    const currentFile = attachment;
    setAttachment(null);

    try {
      let res: Response;
      if (currentFile) {
        const fd = new FormData();
        fd.append("question", q);
        fd.append("mode", mode);
        if (scopedRecord?.id) fd.append("recordId", scopedRecord.id);
        fd.append("thinkingLevel", thinkingLevel);
        fd.append("enableWebSearch", enableWebSearch ? "true" : "false");
        fd.append("autoLearnMemory", autoLearnMemory ? "true" : "false");
        fd.append("file", currentFile);
        res = await fetch("/api/chat", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: q,
            mode,
            recordId: scopedRecord?.id,
            thinkingLevel,
            enableWebSearch,
            autoLearnMemory,
          }),
        });
      }

      const data = (await res.json()) as {
        messages?: ChatMessage[];
        memories?: MemoryArtifact[];
        error?: string;
      };
      if (!res.ok || !data.messages) {
        throw new Error(data.error || "Could not get an answer right now.");
      }
      onMessagesChange(data.messages);
      if (Array.isArray(data.memories)) {
        onMemoriesChange(data.memories);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send question.");
      setInput(q);
      if (currentFile) setAttachment(currentFile);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    await fetch("/api/chat", { method: "DELETE" });
    onMessagesChange([]);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="flex h-[calc(100dvh-12.5rem)] min-h-[580px] flex-col rounded-2xl border border-stone-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-xl font-semibold text-slate-900">
              Neon Oncology Copilot
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200">
              <Sparkles className="h-3 w-3" />
              {geminiModel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Full-chart 1M-token reasoning across all records, lab trends, care
            plan &amp; artifacts for {patientName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Thinking Depth Toggle */}
          <div
            className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs"
            title="Control Gemini 4 Neon reasoning depth"
          >
            <button
              type="button"
              onClick={() => setThinkingLevel("high")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                thinkingLevel === "high"
                  ? "bg-white text-teal-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              High
            </button>
            <button
              type="button"
              onClick={() => setThinkingLevel("xhigh")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                thinkingLevel === "xhigh"
                  ? "bg-teal-700 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Deep xHigh
            </button>
          </div>

          {/* Live Oncology Guidelines Search Toggle */}
          <button
            type="button"
            onClick={() => setEnableWebSearch((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              enableWebSearch
                ? "border-sky-300 bg-sky-50 text-sky-900"
                : "border-stone-200 bg-white text-slate-600 hover:bg-stone-50"
            }`}
            title="Ground answers with live oncology guidelines & clinical trials via Google Search"
          >
            <Globe className="h-3.5 w-3.5" />
            Literature {enableWebSearch ? "On" : "Off"}
          </button>

          {/* Auto-Learn Care Memory Toggle */}
          <button
            type="button"
            onClick={() => setAutoLearnMemory((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              autoLearnMemory
                ? "border-teal-300 bg-teal-50 text-teal-900"
                : "border-stone-200 bg-white text-slate-600 hover:bg-stone-50"
            }`}
            title="Automatically curate durable preferences, doctor instructions & symptom patterns into care-memory.md"
          >
            <BookMarked className="h-3.5 w-3.5" />
            Auto-Learn {autoLearnMemory ? "On" : "Off"}
          </button>

          {/* Local vs Cloud switch (shown only on Mac local dev) */}
          {!isCloudRun && (
            <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs">
              {(
                [
                  { id: "cloud_gemini", label: "Neon", icon: Cloud },
                  { id: "local_medgemma", label: "MedGemma 2", icon: Lock },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active =
                  mode === opt.id ||
                  (mode === "hybrid" && opt.id === "cloud_gemini");
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                      active
                        ? "bg-white text-teal-800 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="Clear conversation"
              className="rounded-lg border border-stone-200 p-1.5 text-slate-500 hover:bg-stone-50 hover:text-slate-800"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Context Awareness Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-[#f5f9f8] px-5 py-2 text-[11px] text-teal-950">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
            <Layers className="h-3.5 w-3.5" />
            {scopedRecord ? "Single-Report Focus:" : "Full-Chart Context Active:"}
          </span>
          {scopedRecord ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-medium text-teal-900 ring-1 ring-teal-200">
              {scopedRecord.title} ({scopedRecord.reportDate})
              <button
                type="button"
                onClick={onClearScopedRecord}
                className="rounded-full p-0.5 hover:bg-teal-50"
                title="Switch back to Full Chart across all documents"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ) : (
            <span className="text-slate-600">
              All <strong>{recordsCount}</strong> uploaded document
              {recordsCount === 1 ? "" : "s"} •{" "}
              <button
                type="button"
                onClick={onOpenMemoryTab}
                className="font-semibold text-teal-800 underline-offset-2 hover:underline"
              >
                {memoriesCount} Care Memor{memoriesCount === 1 ? "y" : "ies"}
              </button>{" "}
              • Master Lab Matrix • Weight &amp; Care Plan
              {savedTrendCount > 0
                ? ` • ${savedTrendCount} Trend Artifact${
                    savedTrendCount === 1 ? "" : "s"
                  }`
                : ""}
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          Zero-retention (store: false)
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl py-6 text-center">
            <p className="font-serif text-xl font-semibold text-slate-900">
              Ask Neon anything across all of {patientName}&apos;s records
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Reads across every Blood Report, PET-CT Scan, Discharge Summary,
              trend matrix, and care log together — or attach a fresh photo/PDF
              below.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
              {CLINICAL_POWER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => sendQuestion(item.prompt)}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 transition hover:border-teal-400 hover:bg-teal-50/40"
                >
                  <p className="text-xs font-semibold text-teal-900">
                    {item.title}
                  </p>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3.5 ${
                  msg.role === "user"
                    ? "bg-teal-700 text-sm text-white"
                    : "w-full max-w-3xl border border-stone-200 bg-stone-50/60 text-slate-800"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="space-y-1.5">
                    {msg.attachmentName && (
                      <div className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-teal-50">
                        <Paperclip className="h-3 w-3" />
                        Attached: {msg.attachmentName}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </p>
                  </div>
                ) : (
                  <>
                    <MarkdownMessage content={msg.content} />

                    <div className="mt-3.5 space-y-2.5 border-t border-stone-200/80 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                            {msg.privacyPath === "local" ? (
                              <Lock className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Sparkles className="h-3 w-3 text-teal-700" />
                            )}
                            {msg.modelUsed || geminiModel}
                            {msg.thinkingLevel
                              ? ` • ${msg.thinkingLevel} thinking`
                              : ""}
                          </span>
                          {msg.searchGrounded && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                              <Globe className="h-3 w-3" />
                              Search Grounded
                            </span>
                          )}
                          {msg.contextSummary && (
                            <span className="text-[10px] text-slate-400">
                              • {msg.contextSummary}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-stone-200/70 hover:text-slate-800"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-700" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>

                      {msg.learnedMemories && msg.learnedMemories.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1.5 text-[11px] text-teal-950">
                          <BookMarked className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                          <span className="font-semibold">
                            Curated into Care Memory:
                          </span>
                          {msg.learnedMemories.map((lm) => (
                            <button
                              key={lm.id}
                              type="button"
                              onClick={onOpenMemoryTab}
                              className="rounded bg-white px-1.5 py-0.5 font-medium text-teal-900 ring-1 ring-teal-200 hover:bg-teal-100"
                            >
                              {lm.title}
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.citations && msg.citations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            Chart Sources:
                          </span>
                          {msg.citations.map((cit) => (
                            <button
                              key={cit.recordId}
                              type="button"
                              onClick={() => onJumpToRecord(cit.recordId)}
                              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 transition hover:border-teal-300 hover:bg-teal-50"
                            >
                              <FileText className="h-3 w-3" />
                              {cit.title} ({cit.reportDate})
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.webCitations && msg.webCitations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            Clinical Literature:
                          </span>
                          {msg.webCitations.map((wc, idx) => (
                            <a
                              key={idx}
                              href={wc.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-800 transition hover:bg-sky-50"
                            >
                              <ExternalLink className="h-3 w-3" />
                              {wc.title}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 rounded-xl border border-teal-100 bg-teal-50/40 px-4 py-3 text-xs text-teal-900">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
            <span>
              <strong>{geminiModel}</strong> ({thinkingLevel} thinking) is
              cross-referencing all {recordsCount} records, lab trends
              {enableWebSearch ? ", and clinical literature" : ""}…
            </span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-stone-200 px-5 py-3.5">
        {error && (
          <div
            role="alert"
            className="mb-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {attachment && (
          <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-900">
            <Paperclip className="h-3.5 w-3.5 text-teal-700" />
            <span className="max-w-xs truncate">{attachment.name}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Remove attachment"
              className="rounded p-0.5 hover:bg-teal-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setAttachment(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={sending}
            onClick={() => fileRef.current?.click()}
            title="Attach a prescription photo, lab slip, or PDF to analyze alongside the full chart"
            className="rounded-xl border border-stone-300 bg-white p-2.5 text-slate-600 transition hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50"
          >
            <Paperclip className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask Neon across all of ${patientName}'s blood panels, PET-CTs, discharge summaries & meds…`}
            className="flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
          />

          <button
            type="submit"
            disabled={sending || (!input.trim() && !attachment)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Ask Neon
          </button>
        </form>
      </div>
    </div>
  );
}
