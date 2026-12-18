"use client";

import React, { useMemo } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Minus,
} from "lucide-react";
import { CATEGORY_LABELS, type LabStatus } from "@/lib/types";
import type { ClientRecord } from "./RecordDetailPanel";

interface LabTrendsViewProps {
  records: ClientRecord[];
  onSelectRecord: (recordId: string) => void;
}

interface LabPoint {
  date: string;
  value: number;
  displayValue: string;
  unit?: string;
  status: LabStatus;
  recordId: string;
  recordTitle: string;
}

function Sparkline({ points }: { points: LabPoint[] }) {
  if (points.length < 2) return null;
  const w = 180;
  const h = 44;
  const pad = 6;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;

  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.value - min) / span) * (h - pad * 2);
    return { x, y, p };
  });

  const pathD = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-11 w-full max-w-[180px]"
      aria-hidden="true"
    >
      <path
        d={pathD}
        fill="none"
        stroke="#0f766e"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.map((c, idx) => (
        <circle
          key={idx}
          cx={c.x}
          cy={c.y}
          r={idx === coords.length - 1 ? 3.8 : 2.6}
          fill={idx === coords.length - 1 ? "#0f766e" : "#ffffff"}
          stroke="#0f766e"
          strokeWidth="1.8"
        />
      ))}
    </svg>
  );
}

export function LabTrendsView({
  records,
  onSelectRecord,
}: LabTrendsViewProps) {
  const labSeries = useMemo(() => {
    const map = new Map<string, { label: string; points: LabPoint[] }>();
    const chronological = [...records].sort((a, b) =>
      a.reportDate.localeCompare(b.reportDate)
    );

    for (const rec of chronological) {
      for (const lab of rec.analysis.labValues) {
        const numeric =
          typeof lab.numericValue === "number"
            ? lab.numericValue
            : Number(lab.value.replace(/,/g, "").match(/-?\d+(\.\d+)?/)?.[0]);
        if (!Number.isFinite(numeric)) continue;

        const key = lab.name.trim().toLowerCase();
        const existing = map.get(key) ?? { label: lab.name.trim(), points: [] };
        existing.points.push({
          date: rec.reportDate,
          value: numeric,
          displayValue: lab.value,
          unit: lab.unit,
          status: lab.status,
          recordId: rec.id,
          recordTitle: rec.title,
        });
        map.set(key, existing);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.points.length - a.points.length
    );
  }, [records]);

  const timeline = useMemo(
    () => [...records].sort((a, b) => b.reportDate.localeCompare(a.reportDate)),
    [records]
  );

  if (records.length === 0) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
        <Activity className="mx-auto h-8 w-8 text-teal-700/60" />
        <h2 className="mt-3 font-serif text-xl font-semibold text-slate-900">
          No lab trends or timeline yet
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Upload two or more blood panels or imaging reports to automatically
          track markers like Hemoglobin, ANC, WBC, Platelets, and tumor markers
          over time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Lab Trends */}
      <section>
        <div className="mb-4">
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            Lab &amp; Marker Trends
          </h2>
          <p className="text-sm text-slate-500">
            Automatically grouped across uploaded reports so you can see
            changes between cycles at a glance.
          </p>
        </div>

        {labSeries.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-slate-500">
            No structured numeric lab values have been extracted yet. Analyze a
            blood panel or scan report to see trends here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {labSeries.map((series) => {
              const latest = series.points[series.points.length - 1];
              const prev =
                series.points.length >= 2
                  ? series.points[series.points.length - 2]
                  : null;
              const delta = prev ? latest.value - prev.value : null;

              return (
                <div
                  key={series.label}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {series.label}
                        </p>
                        <p className="mt-1 font-mono text-2xl font-semibold text-slate-900">
                          {latest.displayValue}
                          {latest.unit ? (
                            <span className="ml-1 text-xs font-normal text-slate-500">
                              {latest.unit}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {delta !== null && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                          {delta > 0 ? (
                            <ArrowUpRight className="h-3.5 w-3.5 text-amber-700" />
                          ) : delta < 0 ? (
                            <ArrowDownRight className="h-3.5 w-3.5 text-teal-700" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          {delta > 0 ? "+" : ""}
                          {delta.toFixed(2).replace(/\.00$/, "")}
                        </span>
                      )}
                    </div>

                    <div className="mt-3">
                      <Sparkline points={series.points} />
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-stone-100 pt-3">
                    {series.points.slice(-4).map((pt, i) => (
                      <button
                        key={`${pt.recordId}-${i}`}
                        type="button"
                        onClick={() => onSelectRecord(pt.recordId)}
                        className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-xs text-slate-600 transition hover:bg-stone-50 hover:text-teal-800"
                      >
                        <span className="font-mono text-[11px] text-slate-500">
                          {pt.date}
                        </span>
                        <span className="font-mono font-medium text-slate-800">
                          {pt.displayValue} {pt.unit || ""}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Chronological Treatment Timeline */}
      <section>
        <div className="mb-4">
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            Treatment Timeline
          </h2>
          <p className="text-sm text-slate-500">
            Every report ordered chronologically. Click any milestone to open
            its full plain-language breakdown.
          </p>
        </div>

        <ol className="relative space-y-4 border-l-2 border-teal-200 pl-6">
          {timeline.map((rec) => (
            <li key={rec.id} className="relative">
              <span className="absolute -left-[31px] top-4 h-3.5 w-3.5 rounded-full border-2 border-teal-700 bg-white" />
              <button
                type="button"
                onClick={() => onSelectRecord(rec.id)}
                className="block w-full rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-xs transition hover:border-teal-300 hover:shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-teal-800">
                    <Calendar className="h-3.5 w-3.5" />
                    {rec.reportDate}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {CATEGORY_LABELS[rec.category]}
                  </span>
                </div>
                <h3 className="mt-1.5 font-serif text-lg font-semibold text-slate-900">
                  {rec.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                  {rec.analysis.plainSummary}
                </p>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
