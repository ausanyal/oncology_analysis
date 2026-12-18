"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Cloud,
  FileText,
  Loader2,
  Lock,
  Send,
  Sparkles,
  Trash2,
  AlertCircle,
  X,
} from "lucide-react";
import type { ChatMessage, PrivacyMode } from "@/lib/types";
import type { ClientRecord } from "./RecordDetailPanel";

interface CareChatViewProps {
  patientName: string;
  messages: ChatMessage[];
  defaultMode: PrivacyMode;
  scopedRecord: ClientRecord | null;
  onClearScopedRecord: () => void;
  onMessagesChange: (messages: ChatMessage[]) => void;
  onJumpToRecord: (recordId: string) => void;
}

const STARTER_PROMPTS = [
  "Summarize all uploaded reports into a calm brief for our next oncology appointment.",
  "How have Hemoglobin, WBC, ANC, and tumor markers changed across reports?",
  "Explain any out-of-range lab values or radiology terms in simple everyday language.",
  "What are the 5 most important questions we should ask the oncologist next?",
];

export function CareChatView({
  patientName,
  messages,
  defaultMode,
  scopedRecord,
  onClearScopedRecord,
  onMessagesChange,
  onJumpToRecord,
}: CareChatViewProps) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<PrivacyMode>(defaultMode);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || sending) return;
    setError(null);
    setSending(true);
    setInput("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          mode,
          recordId: scopedRecord?.id,
        }),
      });
      const data = (await res.json()) as {
        messages?: ChatMessage[];
        error?: string;
      };
      if (!res.ok || !data.messages) {
        throw new Error(data.error || "Could not get an answer right now.");
      }
      onMessagesChange(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send question.");
      setInput(q);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    await fetch("/api/chat", { method: "DELETE" });
    onMessagesChange([]);
  };

  return (
    <div className="flex h-[calc(100dvh-13rem)] min-h-[540px] flex-col rounded-2xl border border-stone-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
        <div>
          <h2 className="font-serif text-xl font-semibold text-slate-900">
            Ask About {patientName}&apos;s Records
          </h2>
          <p className="text-xs text-slate-500">
            Grounded answers with citations from your uploaded reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs">
            {(
              [
                { id: "hybrid", label: "Hybrid", icon: Sparkles },
                { id: "local_medgemma", label: "MedGemma 2", icon: Lock },
                { id: "cloud_gemini", label: "Gemini 4", icon: Cloud },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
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

      {/* Scoped Record Chip */}
      {scopedRecord && (
        <div className="flex items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/70 px-5 py-2 text-xs text-teal-900">
          <span className="flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-teal-700" />
            Focusing on: <strong>{scopedRecord.title}</strong> (
            {scopedRecord.reportDate})
          </span>
          <button
            type="button"
            onClick={onClearScopedRecord}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-teal-800 hover:bg-teal-100"
          >
            <X className="h-3.5 w-3.5" />
            Search all records
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-xl py-8 text-center">
            <p className="font-serif text-lg font-medium text-slate-800">
              Ask any question about {patientName}&apos;s labs, scans, or pathology
              reports
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Every response cites the exact uploaded records it used.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendQuestion(prompt)}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs leading-relaxed text-slate-700 transition hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-950"
                >
                  {prompt}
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
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-teal-700 text-white"
                    : "border border-stone-200 bg-stone-50/70 text-slate-800"
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>

                {msg.role === "assistant" && (
                  <div className="mt-3 space-y-2 border-t border-stone-200/80 pt-2.5">
                    {msg.modelUsed && (
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        {msg.privacyPath === "local" ? (
                          <Lock className="h-3 w-3 text-emerald-700" />
                        ) : (
                          <Cloud className="h-3 w-3 text-sky-700" />
                        )}
                        <span>Answered by {msg.modelUsed}</span>
                      </div>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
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
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
            Retrieving relevant records and drafting a careful answer…
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error & Input */}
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${patientName}'s lab trends, scan results, or terms…`}
            className="flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
