"use client";

import React, { useState } from "react";
import {
  Calendar,
  Check,
  ClipboardList,
  Copy,
  Printer,
  Stethoscope,
} from "lucide-react";
import type { AppSettings } from "@/lib/types";
import type { ClientRecord } from "./RecordDetailPanel";

interface VisitPrepViewProps {
  settings: AppSettings;
  records: ClientRecord[];
  onSelectRecord: (recordId: string) => void;
}

export function VisitPrepView({
  settings,
  records,
  onSelectRecord,
}: VisitPrepViewProps) {
  const [copied, setCopied] = useState(false);

  const savedQuestions = records.flatMap((rec) =>
    rec.analysis.doctorQuestions
      .filter((q) => q.savedForVisit)
      .map((q) => ({
        ...q,
        recordId: rec.id,
        recordTitle: rec.title,
        reportDate: rec.reportDate,
      }))
  );

  const flaggedLabs = records.slice(0, 6).flatMap((rec) =>
    rec.analysis.labValues
      .filter((l) => l.status !== "normal" && l.status !== "unknown")
      .map((l) => ({
        ...l,
        recordId: rec.id,
        recordTitle: rec.title,
        reportDate: rec.reportDate,
      }))
  );

  const recentRecords = records.slice(0, 5);

  const buildPlainBrief = () => {
    const lines = [
      `ONCOLOGY VISIT PREP BRIEF — ${settings.patientName.toUpperCase()}`,
      settings.oncologistName ? `Oncologist: ${settings.oncologistName}` : "",
      settings.nextAppointmentDate
        ? `Appointment Date: ${settings.nextAppointmentDate}`
        : "",
      settings.diagnosisContext ? `Context: ${settings.diagnosisContext}` : "",
      "",
      "QUESTIONS FOR THE ONCOLOGIST:",
      ...(savedQuestions.length
        ? savedQuestions.map(
            (q, i) => `${i + 1}. ${q.question} (Ref: ${q.recordTitle}, ${q.reportDate})`
          )
        : ["(No questions starred yet)"]),
      "",
      "NOTABLE / OUT-OF-RANGE LABS TO REVIEW:",
      ...(flaggedLabs.length
        ? flaggedLabs.map(
            (l) =>
              `- ${l.reportDate} | ${l.name}: ${l.value} ${l.unit || ""} [${l.status.toUpperCase()}] (Ref: ${l.referenceRange || "N/A"})`
          )
        : ["(None flagged in recent reports)"]),
      "",
      "RECENT REPORT SUMMARIES:",
      ...recentRecords.map(
        (r) => `- ${r.reportDate} — ${r.title}: ${r.analysis.plainSummary}`
      ),
    ];
    return lines.filter((line) => line !== undefined).join("\n");
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(buildPlainBrief());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            Oncologist Visit Prep Sheet
          </h2>
          <p className="text-sm text-slate-500">
            A calm, printable one-page summary of recent results and your
            family&apos;s starred questions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" /> Copied Brief
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy Text
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      <article className="print-only-full space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        {/* Patient Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
              Oncology Appointment Summary
            </p>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-slate-900">
              {settings.patientName}
            </h3>
            {settings.diagnosisContext && (
              <p className="mt-1 text-sm text-slate-600">
                {settings.diagnosisContext}
              </p>
            )}
          </div>
          <div className="space-y-1 text-right text-xs text-slate-600">
            {settings.oncologistName && (
              <p className="flex items-center justify-end gap-1.5 font-medium text-slate-800">
                <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                {settings.oncologistName}
              </p>
            )}
            {settings.nextAppointmentDate && (
              <p className="flex items-center justify-end gap-1.5 font-mono">
                <Calendar className="h-3.5 w-3.5 text-teal-700" />
                Next Visit: {settings.nextAppointmentDate}
              </p>
            )}
            <p className="text-[11px] text-slate-400">
              Generated {new Date().toLocaleDateString()}
            </p>
          </div>
        </header>

        {/* Starred Questions */}
        <section>
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <ClipboardList className="h-4 w-4 text-teal-700" />
            Priority Questions to Ask the Doctor ({savedQuestions.length})
          </h4>
          {savedQuestions.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-stone-200 p-4 text-sm text-slate-500">
              No questions starred yet. Open any record in the{" "}
              <strong>Records Hub</strong> and check questions under{" "}
              <em>Questions for Doctor</em> to add them here.
            </p>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {savedQuestions.map((q, idx) => (
                <li
                  key={q.id}
                  className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5"
                >
                  <p className="text-sm font-medium text-slate-900">
                    {idx + 1}. {q.question}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    From{" "}
                    <button
                      type="button"
                      onClick={() => onSelectRecord(q.recordId)}
                      className="font-medium text-teal-700 underline-offset-2 hover:underline"
                    >
                      {q.recordTitle}
                    </button>{" "}
                    ({q.reportDate})
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Notable Labs */}
        {flaggedLabs.length > 0 && (
          <section>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Notable / Out-of-Range Values to Review
            </h4>
            <div className="mt-2.5 overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2">Date</th>
                    <th className="px-3.5 py-2">Marker</th>
                    <th className="px-3.5 py-2">Value</th>
                    <th className="px-3.5 py-2">Reference</th>
                    <th className="px-3.5 py-2">Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {flaggedLabs.map((l, idx) => (
                    <tr key={idx}>
                      <td className="px-3.5 py-2 font-mono text-xs text-slate-500">
                        {l.reportDate}
                      </td>
                      <td className="px-3.5 py-2 font-medium text-slate-900">
                        {l.name}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-slate-900">
                        {l.value} {l.unit || ""}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-xs text-slate-500">
                        {l.referenceRange || "—"}
                      </td>
                      <td className="px-3.5 py-2 text-xs font-semibold uppercase text-amber-800">
                        {l.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Recent Report Summaries */}
        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Recent Report Summaries
          </h4>
          {recentRecords.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No records uploaded yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {recentRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-stone-200 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900">{rec.title}</p>
                    <span className="font-mono text-xs text-slate-500">
                      {rec.reportDate}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                    {rec.analysis.plainSummary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </article>
    </div>
  );
}
