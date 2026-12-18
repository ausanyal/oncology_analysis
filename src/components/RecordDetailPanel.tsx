"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckSquare,
  Cloud,
  FileText,
  FlaskConical,
  HelpCircle,
  Loader2,
  Lock,
  MessageSquareText,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { AccessibleDialog } from "./AccessibleDialog";
import {
  CATEGORY_LABELS,
  type LabStatus,
  type MedicalRecord,
  type PrivacyMode,
} from "@/lib/types";

export type ClientRecord = Omit<MedicalRecord, "embedding"> & {
  hasEmbedding?: boolean;
};

interface RecordDetailPanelProps {
  record: ClientRecord;
  onUpdated: (rec: ClientRecord, warning?: string) => void;
  onDeleted: (id: string) => void;
  onAskAboutRecord: (record: ClientRecord) => void;
}

const STATUS_BADGE: Record<LabStatus, string> = {
  normal: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  high: "bg-amber-50 text-amber-800 ring-amber-200",
  low: "bg-amber-50 text-amber-800 ring-amber-200",
  watch: "bg-sky-50 text-sky-800 ring-sky-200",
  critical: "bg-rose-50 text-rose-800 ring-rose-200",
  unknown: "bg-stone-100 text-slate-700 ring-stone-200",
};

export function RecordDetailPanel({
  record,
  onUpdated,
  onDeleted,
  onAskAboutRecord,
}: RecordDetailPanelProps) {
  const [tab, setTab] = useState<"summary" | "glossary" | "questions" | "source">(
    "summary"
  );
  const [reanalyzing, setReanalyzing] = useState<PrivacyMode | null>(null);
  const [newQuestion, setNewQuestion] = useState("");
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleReanalyze = async (mode: PrivacyMode) => {
    setReanalyzing(mode);
    try {
      const res = await fetch(`/api/records/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reanalyze", mode }),
      });
      const data = (await res.json()) as {
        record?: ClientRecord;
        warning?: string;
      };
      if (res.ok && data.record) {
        onUpdated(data.record, data.warning);
      }
    } finally {
      setReanalyzing(null);
    }
  };

  const handleToggleQuestion = async (questionId: string) => {
    const res = await fetch(`/api/records/${record.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_question",
        questionId,
        field: "savedForVisit",
      }),
    });
    const data = (await res.json()) as { record?: ClientRecord };
    if (res.ok && data.record) {
      onUpdated(data.record);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    setAddingQuestion(true);
    try {
      const res = await fetch(`/api/records/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_question",
          question: newQuestion.trim(),
        }),
      });
      const data = (await res.json()) as { record?: ClientRecord };
      if (res.ok && data.record) {
        onUpdated(data.record);
        setNewQuestion("");
      }
    } finally {
      setAddingQuestion(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/records/${record.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteOpen(false);
        onDeleted(record.id);
      }
    } finally {
      setDeleting(false);
    }
  };

  const savedQuestionCount = record.analysis.doctorQuestions.filter(
    (q) => q.savedForVisit
  ).length;

  return (
    <div className="flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xs">
      {/* Record Header */}
      <div className="border-b border-stone-200 px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/80">
                {CATEGORY_LABELS[record.category]}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                {record.reportDate}
              </span>
              {record.isDemo && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Sample Demo Data
                </span>
              )}
            </div>
            <h2 className="font-serif text-2xl font-semibold text-slate-900">
              {record.title}
            </h2>
            {(record.facility || record.doctorName) && (
              <p className="text-xs text-slate-500">
                {[record.facility, record.doctorName].filter(Boolean).join(" • ")}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAskAboutRecord(record)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Ask About This Report
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              aria-label="Delete record"
              className="rounded-lg border border-stone-200 p-1.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* AI provenance & Re-analyze strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                record.analysis.privacyPath === "local"
                  ? "bg-emerald-100 text-emerald-800"
                  : record.analysis.privacyPath === "cloud"
                    ? "bg-sky-100 text-sky-800"
                    : "bg-stone-200 text-slate-700"
              }`}
            >
              {record.analysis.privacyPath === "local" ? (
                <Lock className="h-3 w-3" />
              ) : (
                <Cloud className="h-3 w-3" />
              )}
              {record.analysis.analyzedBy}
            </span>
            {record.hasEmbedding && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 ring-1 ring-stone-200">
                <Sparkles className="h-3 w-3 text-teal-600" />
                gemini-embedding-2 indexed
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Re-analyze:</span>
            <button
              type="button"
              disabled={reanalyzing !== null}
              onClick={() => handleReanalyze("local_medgemma")}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
            >
              {reanalyzing === "local_medgemma" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              MedGemma 2 Local
            </button>
            <button
              type="button"
              disabled={reanalyzing !== null}
              onClick={() => handleReanalyze("cloud_gemini")}
              className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 transition hover:bg-sky-50 disabled:opacity-50"
            >
              {reanalyzing === "cloud_gemini" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              Gemini 4 Cloud
            </button>
          </div>
        </div>
      </div>

      {/* Urgency banner if flagged */}
      {record.analysis.urgencyNote && (
        <div className="mx-6 mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold text-amber-900">Care Team Note</p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-900/90">
              {record.analysis.urgencyNote}
            </p>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Record details sections"
        className="flex flex-wrap gap-1 border-b border-stone-200 px-6 pt-3"
      >
        {[
          {
            id: "summary",
            label: "Summary & Labs",
            icon: FlaskConical,
            count: record.analysis.labValues.length,
          },
          {
            id: "glossary",
            label: "Jargon",
            icon: BookOpen,
            count: record.analysis.glossary.length,
          },
          {
            id: "questions",
            label: "Doctor Questions",
            icon: HelpCircle,
            count: savedQuestionCount || record.analysis.doctorQuestions.length,
          },
          {
            id: "source",
            label: "Original File",
            icon: FileText,
            count: 0,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-xs font-semibold transition ${
                active
                  ? "border-teal-700 text-teal-800"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
              {item.count > 0 && (
                <span className="rounded-full bg-stone-100 px-1.5 py-0.2 text-[11px] font-medium text-slate-600">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-6">
        {tab === "summary" && (
          <div className="space-y-6">
            {/* Plain English Summary */}
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Plain-Language Summary
              </h3>
              <p className="mt-2 rounded-xl border border-teal-100 bg-teal-50/40 p-4 text-[15px] leading-relaxed text-slate-800">
                {record.analysis.plainSummary}
              </p>
            </section>

            {/* Family notes */}
            {record.caregiverNotes && (
              <section className="rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Family Context Note
                </h3>
                <p className="mt-1 text-sm text-slate-700">
                  {record.caregiverNotes}
                </p>
              </section>
            )}

            {/* Key Findings */}
            {record.analysis.keyFindings.length > 0 && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Key Takeaways
                </h3>
                <ul className="mt-2.5 space-y-2">
                  {record.analysis.keyFindings.map((finding, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700"
                    >
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                      <span>{finding}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Extracted Lab / Measurement Table */}
            {record.analysis.labValues.length > 0 && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Extracted Measurements &amp; Lab Values
                </h3>
                <div className="mt-2.5 overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                    <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Marker / Test</th>
                        <th className="px-4 py-2.5">Result</th>
                        <th className="px-4 py-2.5">Reference</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 bg-white">
                      {record.analysis.labValues.map((lab, idx) => (
                        <tr key={idx} className="hover:bg-stone-50/50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {lab.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-900">
                            {lab.value}
                            {lab.unit ? (
                              <span className="ml-1 text-xs text-slate-500">
                                {lab.unit}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                            {lab.referenceRange || "—"}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ${
                                STATUS_BADGE[lab.status] || STATUS_BADGE.unknown
                              }`}
                            >
                              {lab.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {lab.note || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

        {tab === "glossary" && (
          <div className="space-y-3">
            {record.analysis.glossary.length === 0 ? (
              <p className="text-sm text-slate-500">
                No complex medical terms were extracted for this report yet.
              </p>
            ) : (
              record.analysis.glossary.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-stone-200 bg-stone-50/50 p-4"
                >
                  <p className="font-semibold text-teal-900">{item.term}</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    {item.explanation}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "questions" && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              Check the questions you want included on your printable{" "}
              <strong>Oncologist Visit Prep</strong> sheet.
            </p>

            <div className="space-y-2.5">
              {record.analysis.doctorQuestions.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleToggleQuestion(q.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    q.savedForVisit
                      ? "border-teal-300 bg-teal-50/60"
                      : "border-stone-200 bg-white hover:bg-stone-50"
                  }`}
                >
                  {q.savedForVisit ? (
                    <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {q.question}
                    </p>
                    {q.reason && (
                      <p className="mt-0.5 text-xs text-slate-500">{q.reason}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>

            <form onSubmit={handleAddQuestion} className="flex gap-2 pt-2">
              <input
                type="text"
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="Add your own question for Baba's oncologist…"
                className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
              <button
                type="submit"
                disabled={addingQuestion || !newQuestion.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          </div>
        )}

        {tab === "source" && (
          <div className="space-y-4">
            {record.storedFileName && record.mimeType === "application/pdf" && (
              <div className="overflow-hidden rounded-xl border border-stone-200">
                <iframe
                  src={`/api/records/${record.id}/file`}
                  title={record.title}
                  className="h-[460px] w-full bg-stone-100"
                />
              </div>
            )}
            {record.storedFileName && record.mimeType.startsWith("image/") && (
              <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 p-3 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/records/${record.id}/file`}
                  alt={record.title}
                  className="mx-auto max-h-[460px] rounded-lg object-contain"
                />
              </div>
            )}

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Extracted / Stored Clinical Text
              </h3>
              <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
                {record.rawText || "(No plain text extracted yet.)"}
              </pre>
            </div>
          </div>
        )}
      </div>

      {/* Delete confirmation dialog */}
      <AccessibleDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Delete Medical Record?"
        subtitle="This removes the record and its uploaded file from your Mac."
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to permanently remove{" "}
          <strong className="text-slate-900">{record.title}</strong> (
          {record.reportDate})?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(false)}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Record
          </button>
        </div>
      </AccessibleDialog>
    </div>
  );
}
