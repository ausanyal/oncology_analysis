"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  ClipboardPlus,
  ExternalLink,
  FileText,
  FileUp,
  FlaskConical,
  Loader2,
  Minus,
  RefreshCw,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  type LabStatus,
  type RecordCategory,
  type TrendSynthesis,
  type TrendTrack,
} from "@/lib/types";
import {
  PANEL_GROUP_ORDER,
  normalizeMarker,
  type PanelGroup,
} from "@/lib/lab-normalize";
import type { ClientRecord } from "./RecordDetailPanel";

interface LabTrendsViewProps {
  records: ClientRecord[];
  trendsCache: Partial<Record<TrendTrack, TrendSynthesis>>;
  onTrendsCacheUpdated: (
    next: Partial<Record<TrendTrack, TrendSynthesis>>
  ) => void;
  onSelectRecord: (recordId: string) => void;
  onOpenUpload: (category: RecordCategory) => void;
}

type TrendTab = TrendTrack | "all_timeline";

interface LabPoint {
  date: string;
  value: number;
  displayValue: string;
  unit?: string;
  referenceRange?: string;
  status: LabStatus;
  recordId: string;
  recordTitle: string;
}

interface MarkerSeries {
  key: string;
  label: string;
  group: PanelGroup;
  unit?: string;
  referenceRange?: string;
  points: LabPoint[];
}

const CELL_STATUS_STYLE: Record<LabStatus, string> = {
  normal: "text-slate-800",
  high: "bg-amber-50/90 text-amber-900 font-semibold",
  low: "bg-amber-50/90 text-amber-900 font-semibold",
  watch: "bg-sky-50/90 text-sky-900 font-semibold",
  critical: "bg-rose-50 text-rose-900 font-bold",
  unknown: "text-slate-700",
};

function Sparkline({
  points,
  compact = false,
}: {
  points: LabPoint[];
  compact?: boolean;
}) {
  if (points.length < 2) {
    return (
      <span className="font-mono text-[10px] text-slate-400">
        {points.length === 1 ? "1 reading" : "—"}
      </span>
    );
  }
  const w = compact ? 88 : 180;
  const h = compact ? 26 : 44;
  const pad = compact ? 4 : 6;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;

  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.value - min) / span) * (h - pad * 2);
    return { x, y };
  });

  const pathD = coords
    .map(
      (c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
    )
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={compact ? "h-6 w-[88px]" : "h-11 w-full max-w-[180px]"}
      aria-hidden="true"
    >
      <path
        d={pathD}
        fill="none"
        stroke="#0f766e"
        strokeWidth={compact ? "1.9" : "2.2"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.map((c, idx) => (
        <circle
          key={idx}
          cx={c.x}
          cy={c.y}
          r={idx === coords.length - 1 ? (compact ? 2.8 : 3.8) : compact ? 2 : 2.6}
          fill={idx === coords.length - 1 ? "#0f766e" : "#ffffff"}
          stroke="#0f766e"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}

function buildNormalizedSeries(sourceRecords: ClientRecord[]): MarkerSeries[] {
  const map = new Map<string, MarkerSeries>();
  const chronological = [...sourceRecords].sort((a, b) =>
    a.reportDate.localeCompare(b.reportDate)
  );

  for (const rec of chronological) {
    for (const lab of rec.analysis.labValues) {
      const numeric =
        typeof lab.numericValue === "number"
          ? lab.numericValue
          : Number(lab.value.replace(/,/g, "").match(/-?\d+(\.\d+)?/)?.[0]);
      if (!Number.isFinite(numeric)) continue;

      const canonical = normalizeMarker(lab.name);
      const existing = map.get(canonical.key) ?? {
        key: canonical.key,
        label: canonical.label,
        group: canonical.group,
        unit: lab.unit,
        referenceRange: lab.referenceRange,
        points: [],
      };
      if (lab.unit) existing.unit = lab.unit;
      if (lab.referenceRange) existing.referenceRange = lab.referenceRange;

      existing.points.push({
        date: rec.reportDate,
        value: numeric,
        displayValue: lab.value,
        unit: lab.unit,
        referenceRange: lab.referenceRange,
        status: lab.status,
        recordId: rec.id,
        recordTitle: rec.title,
      });
      map.set(canonical.key, existing);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const gDiff =
      PANEL_GROUP_ORDER.indexOf(a.group) - PANEL_GROUP_ORDER.indexOf(b.group);
    if (gDiff !== 0) return gDiff;
    return b.points.length - a.points.length;
  });
}

function DeltaPill({
  first,
  latest,
}: {
  first: LabPoint | null;
  latest: LabPoint | null;
}) {
  if (!first || !latest || first === latest) {
    return <span className="font-mono text-[11px] text-slate-400">—</span>;
  }
  const diff = latest.value - first.value;
  const formatted = `${diff > 0 ? "+" : ""}${diff.toFixed(2).replace(/\.00$/, "")}`;
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
      {diff > 0 ? (
        <ArrowUpRight className="h-3 w-3 text-amber-700" />
      ) : diff < 0 ? (
        <ArrowDownRight className="h-3 w-3 text-teal-700" />
      ) : (
        <Minus className="h-3 w-3 text-slate-400" />
      )}
      {formatted}
    </span>
  );
}

function SynthesisBanner({
  track,
  trackLabel,
  trackRecords,
  synthesis,
  loading,
  error,
  onGenerate,
}: {
  track: TrendTrack;
  trackLabel: string;
  trackRecords: ClientRecord[];
  synthesis?: TrendSynthesis;
  loading: boolean;
  error: string | null;
  onGenerate: () => void;
}) {
  const currentIds = trackRecords.map((r) => r.id).sort().join(",");
  const cachedIds = synthesis ? [...synthesis.recordIds].sort().join(",") : "";
  const isStale = Boolean(synthesis && currentIds !== cachedIds);

  return (
    <section className="rounded-2xl border border-teal-200/90 bg-gradient-to-br from-teal-50/70 via-white to-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800">
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            AI Longitudinal Synthesis — {trackLabel}
          </span>
          <p className="mt-1 text-xs text-slate-500">
            {track === "visit_summary"
              ? "Combines all discharge summaries chronologically to show cumulative history and incremental changes between each admission/visit."
              : track === "imaging"
                ? "Compares every PET-CT scan chronologically to track disease response, lymph node sizes/SUVs, and evolving non-cancer findings."
                : "Tracks numerical trajectories across all blood panels (CBC, LFT, KFT, Lipase, TSH, Cortisol) and flags meaningful shifts."}
          </p>
        </div>

        <button
          type="button"
          disabled={loading || trackRecords.length === 0}
          onClick={onGenerate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing {trackRecords.length} report(s)…
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              {synthesis
                ? isStale
                  ? "Refresh (New Reports Added)"
                  : "Refresh AI Trend"
                : `Generate AI ${trackLabel} Trend`}
            </>
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {synthesis && (
        <div className="mt-4 space-y-4 border-t border-teal-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Generated across <strong>{synthesis.recordIds.length}</strong>{" "}
              report(s) using <strong>{synthesis.modelUsed}</strong>
            </span>
            <span className="font-mono">
              {new Date(synthesis.generatedAt).toLocaleString()}
            </span>
          </div>

          <p className="rounded-xl border border-teal-100 bg-white p-4 text-sm leading-relaxed text-slate-800">
            {synthesis.overallTrajectory}
          </p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {synthesis.keyShifts.length > 0 && (
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Key Numerical &amp; Clinical Shifts
                </h4>
                <ul className="mt-2 space-y-1.5">
                  {synthesis.keyShifts.map((s, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {synthesis.watchOuts.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Items to Watch
                </h4>
                <ul className="mt-2 space-y-1.5">
                  {synthesis.watchOuts.map((w, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs leading-relaxed text-amber-950"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {synthesis.incrementalTimeline.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Step-by-Step Incremental Progression
              </h4>
              <ol className="space-y-2.5 border-l-2 border-teal-200 pl-4">
                {synthesis.incrementalTimeline.map((step, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border border-stone-200 bg-white p-3.5"
                  >
                    <p className="font-mono text-[11px] font-semibold text-teal-800">
                      {step.period}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {step.headline}
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {step.changes.map((c, ci) => (
                        <li
                          key={ci}
                          className="text-xs leading-relaxed text-slate-600"
                        >
                          • {c}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {synthesis.doctorQuestions.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Trend-Based Questions for the Oncologist
              </h4>
              <ul className="mt-2 space-y-1.5">
                {synthesis.doctorQuestions.map((q, idx) => (
                  <li key={idx} className="text-xs leading-relaxed text-slate-700">
                    {idx + 1}. {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function UploadedReportsList({
  title,
  records,
  onSelectRecord,
  onOpenUpload,
  category,
  uploadLabel,
}: {
  title: string;
  records: ClientRecord[];
  onSelectRecord: (recordId: string) => void;
  onOpenUpload: (category: RecordCategory) => void;
  category: RecordCategory;
  uploadLabel: string;
}) {
  if (records.length === 0) return null;
  const newestFirst = [...records].sort((a, b) =>
    b.reportDate.localeCompare(a.reportDate)
  );

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-semibold text-slate-900">
            {title} ({newestFirst.length})
          </h3>
          <p className="text-xs text-slate-500">
            Click any past report to read its full breakdown or open the
            original uploaded PDF.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenUpload(category)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
        >
          <FileUp className="h-3.5 w-3.5" />
          {uploadLabel}
        </button>
      </div>

      <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
        {newestFirst.map((rec) => {
          const flagged = rec.analysis.labValues.filter(
            (l) => l.status !== "normal" && l.status !== "unknown"
          ).length;
          return (
            <div
              key={rec.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-stone-50/70"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-teal-800">
                    <Calendar className="h-3 w-3" />
                    {rec.reportDate}
                  </span>
                  {rec.facility && (
                    <span className="text-slate-500">• {rec.facility}</span>
                  )}
                  {rec.fileName && (
                    <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      <FileText className="h-3 w-3" />
                      {rec.fileName}
                    </span>
                  )}
                  {flagged > 0 && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      {flagged} flagged
                    </span>
                  )}
                </div>
                <p className="mt-1 font-serif text-sm font-semibold text-slate-900">
                  {rec.title}
                </p>
                <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                  {rec.analysis.plainSummary}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {rec.storedFileName && (
                  <a
                    href={`/api/records/${rec.id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open PDF
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onSelectRecord(rec.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
                >
                  View Analysis
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LabTrendsView({
  records,
  trendsCache,
  onTrendsCacheUpdated,
  onSelectRecord,
  onOpenUpload,
}: LabTrendsViewProps) {
  const [activeTab, setActiveTab] = useState<TrendTab>("lab_report");
  const [generatingTrack, setGeneratingTrack] = useState<TrendTrack | null>(
    null
  );
  const [synthError, setSynthError] = useState<string | null>(null);

  const bloodRecords = useMemo(
    () =>
      records
        .filter((r) => r.category === "lab_report")
        .sort((a, b) => a.reportDate.localeCompare(b.reportDate)),
    [records]
  );

  const petCtRecords = useMemo(
    () =>
      records
        .filter((r) => r.category === "imaging")
        .sort((a, b) => a.reportDate.localeCompare(b.reportDate)),
    [records]
  );

  const dischargeRecords = useMemo(
    () =>
      records
        .filter((r) => r.category === "visit_summary")
        .sort((a, b) => a.reportDate.localeCompare(b.reportDate)),
    [records]
  );

  // Also include lab values recorded on prescriptions/discharge summaries when viewing Blood Reports if bloodRecords is empty
  const bloodMatrixRecords = useMemo(() => {
    if (bloodRecords.length > 0) return bloodRecords;
    return records
      .filter(
        (r) =>
          (r.category === "lab_report" ||
            r.category === "prescription" ||
            r.category === "visit_summary") &&
          r.analysis.labValues.length > 0
      )
      .sort((a, b) => a.reportDate.localeCompare(b.reportDate));
  }, [bloodRecords, records]);

  const bloodSeries = useMemo(
    () => buildNormalizedSeries(bloodMatrixRecords),
    [bloodMatrixRecords]
  );
  const petCtSeries = useMemo(
    () => buildNormalizedSeries(petCtRecords),
    [petCtRecords]
  );
  const dischargeSeries = useMemo(
    () => buildNormalizedSeries(dischargeRecords),
    [dischargeRecords]
  );

  const bloodGrouped = useMemo(() => {
    const groups = new Map<PanelGroup, MarkerSeries[]>();
    for (const s of bloodSeries) {
      const list = groups.get(s.group) ?? [];
      list.push(s);
      groups.set(s.group, list);
    }
    return PANEL_GROUP_ORDER.filter((g) => groups.has(g)).map((g) => ({
      group: g,
      rows: groups.get(g)!,
    }));
  }, [bloodSeries]);

  const allTimeline = useMemo(
    () => [...records].sort((a, b) => b.reportDate.localeCompare(a.reportDate)),
    [records]
  );

  const handleGenerateSynthesis = async (track: TrendTrack) => {
    setGeneratingTrack(track);
    setSynthError(null);
    try {
      const res = await fetch("/api/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track }),
      });
      const data = (await res.json()) as {
        trendsCache?: Partial<Record<TrendTrack, TrendSynthesis>>;
        error?: string;
      };
      if (!res.ok || !data.trendsCache) {
        throw new Error(data.error || "Could not generate trend synthesis.");
      }
      onTrendsCacheUpdated(data.trendsCache);
    } catch (err) {
      setSynthError(
        err instanceof Error ? err.message : "Failed to generate trend."
      );
    } finally {
      setGeneratingTrack(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Track Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            Trends &amp; Longitudinal Progression
          </h2>
          <p className="text-sm text-slate-500">
            Track how numbers change across Blood Reports, PET-CT scans, and
            incremental Discharge Summaries.
          </p>
        </div>
      </div>

      {/* 4 Track Tabs */}
      <div
        role="tablist"
        aria-label="Trend categories"
        className="flex flex-wrap gap-2 border-b border-stone-200 pb-3"
      >
        {[
          {
            id: "lab_report" as const,
            label: "Blood Reports Trend",
            icon: FlaskConical,
            count: bloodRecords.length,
          },
          {
            id: "imaging" as const,
            label: "PET-CT Trajectory",
            icon: ScanSearch,
            count: petCtRecords.length,
          },
          {
            id: "visit_summary" as const,
            label: "Discharge Summaries (Incremental)",
            icon: ClipboardPlus,
            count: dischargeRecords.length,
          },
          {
            id: "all_timeline" as const,
            label: "Full Timeline",
            icon: Activity,
            count: records.length,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setSynthError(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-teal-700 text-white shadow-xs"
                  : "border border-stone-200 bg-white text-slate-700 hover:bg-stone-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-stone-100 text-slate-600"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BLOOD REPORTS TREND */}
      {activeTab === "lab_report" && (
        <div className="space-y-6">
          {bloodRecords.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <FlaskConical className="mx-auto h-8 w-8 text-amber-600/80" />
              <h3 className="mt-3 font-serif text-xl font-semibold text-slate-900">
                Upload Blood Reports to Build Your Lab Matrix
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Upload 2 or more blood panels (e.g., Sep 18, Oct 2, Dec 2) to
                compare CBC, LFT, KFT, Electrolytes, Lipase, TSH, and Cortisol
                side-by-side across dates.
              </p>
              <button
                type="button"
                onClick={() => onOpenUpload("lab_report")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <FileUp className="h-4 w-4" />
                Upload Blood Report
              </button>
            </div>
          ) : (
            <SynthesisBanner
              track="lab_report"
              trackLabel="Blood Reports"
              trackRecords={bloodRecords}
              synthesis={trendsCache.lab_report}
              loading={generatingTrack === "lab_report"}
              error={synthError}
              onGenerate={() => handleGenerateSynthesis("lab_report")}
            />
          )}

          {/* Cross-Date Blood Panel Matrix */}
          {bloodMatrixRecords.length > 0 && bloodGrouped.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-xl font-semibold text-slate-900">
                    Side-by-Side Blood Values Across Dates
                  </h3>
                  <p className="text-xs text-slate-500">
                    {bloodRecords.length === 0
                      ? "Showing blood metrics extracted from prescriptions & discharge summaries until standalone Blood Reports are uploaded."
                      : `Comparing ${bloodMatrixRecords.length} blood panel(s) chronologically. Click any date header to open that full report.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenUpload("lab_report")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Add Blood Report
                </button>
              </div>

              {bloodGrouped.map(({ group, rows }) => (
                <div
                  key={group}
                  className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs"
                >
                  <div className="border-b border-stone-200 bg-stone-50/90 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-teal-900">
                    {group}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                      <thead className="border-b border-stone-200 bg-white text-[11px] font-semibold text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Marker</th>
                          <th className="px-3 py-2.5">Ref Range</th>
                          {bloodMatrixRecords.map((rec) => (
                            <th key={rec.id} className="px-3 py-2.5 font-mono">
                              <button
                                type="button"
                                onClick={() => onSelectRecord(rec.id)}
                                className="text-teal-800 underline-offset-2 hover:underline"
                                title={rec.title}
                              >
                                {rec.reportDate}
                              </button>
                            </th>
                          ))}
                          <th className="px-3 py-2.5">Change (Δ)</th>
                          <th className="px-3 py-2.5">Trend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {rows.map((series) => {
                          const byRecordId = new Map(
                            series.points.map((p) => [p.recordId, p])
                          );
                          const firstPt = series.points[0] ?? null;
                          const lastPt =
                            series.points[series.points.length - 1] ?? null;
                          return (
                            <tr
                              key={series.key}
                              className="hover:bg-stone-50/60"
                            >
                              <td className="px-4 py-2.5 font-semibold text-slate-900">
                                {series.label}
                                {series.unit && (
                                  <span className="ml-1 font-normal text-[11px] text-slate-400">
                                    ({series.unit})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                                {series.referenceRange || "—"}
                              </td>
                              {bloodMatrixRecords.map((rec) => {
                                const pt = byRecordId.get(rec.id);
                                return (
                                  <td
                                    key={rec.id}
                                    className={`px-3 py-2.5 font-mono ${
                                      pt
                                        ? CELL_STATUS_STYLE[pt.status]
                                        : "text-slate-300"
                                    }`}
                                  >
                                    {pt ? pt.displayValue : "—"}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2.5">
                                <DeltaPill first={firstPt} latest={lastPt} />
                              </td>
                              <td className="px-3 py-2.5">
                                <Sparkline points={series.points} compact />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* All Uploaded Blood Reports List */}
          <UploadedReportsList
            title="All Uploaded Blood Reports"
            records={bloodRecords}
            onSelectRecord={onSelectRecord}
            onOpenUpload={onOpenUpload}
            category="lab_report"
            uploadLabel="Upload Blood Report"
          />
        </div>
      )}

      {/* TAB 2: PET-CT SCAN TRAJECTORY */}
      {activeTab === "imaging" && (
        <div className="space-y-6">
          {petCtRecords.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <ScanSearch className="mx-auto h-8 w-8 text-sky-700/70" />
              <h3 className="mt-3 font-serif text-xl font-semibold text-slate-900">
                Upload PET-CT Scans to Track Imaging Progression
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Upload sequential FDG or Ga-68 FAPI PET-CT reports to compare
                lesion/lymph node measurements, SUV changes, and disease
                response over time.
              </p>
              <button
                type="button"
                onClick={() => onOpenUpload("imaging")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <FileUp className="h-4 w-4" />
                Upload PET-CT Scan
              </button>
            </div>
          ) : (
            <>
              <SynthesisBanner
                track="imaging"
                trackLabel="PET-CT Scans"
                trackRecords={petCtRecords}
                synthesis={trendsCache.imaging}
                loading={generatingTrack === "imaging"}
                error={synthError}
                onGenerate={() => handleGenerateSynthesis("imaging")}
              />

              {/* Scan Metric Sparklines */}
              {petCtSeries.length > 0 && (
                <section>
                  <h3 className="mb-3 font-serif text-xl font-semibold text-slate-900">
                    Tracked Measurements Across PET-CT Scans
                  </h3>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {petCtSeries.map((series) => {
                      const first = series.points[0] ?? null;
                      const latest =
                        series.points[series.points.length - 1] ?? null;
                      return (
                        <div
                          key={series.key}
                          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                {series.label}
                              </p>
                              <p className="mt-1 font-mono text-xl font-semibold text-slate-900">
                                {latest?.displayValue}{" "}
                                <span className="text-xs font-normal text-slate-500">
                                  {latest?.unit || ""}
                                </span>
                              </p>
                            </div>
                            <DeltaPill first={first} latest={latest} />
                          </div>
                          <div className="mt-3">
                            <Sparkline points={series.points} />
                          </div>
                          <div className="mt-2.5 space-y-1 border-t border-stone-100 pt-2">
                            {series.points.map((pt, i) => (
                              <button
                                key={`${pt.recordId}-${i}`}
                                type="button"
                                onClick={() => onSelectRecord(pt.recordId)}
                                className="flex w-full items-center justify-between rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-stone-50 hover:text-teal-800"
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
                </section>
              )}

              {/* Chronological Scan-by-Scan Cards */}
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-serif text-xl font-semibold text-slate-900">
                    Scan-by-Scan Progression ({petCtRecords.length} Scans)
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenUpload("imaging")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Add PET-CT Scan
                  </button>
                </div>
                <ol className="space-y-4 border-l-2 border-sky-200 pl-6">
                  {petCtRecords.map((scan, idx) => (
                    <li key={scan.id} className="relative">
                      <span className="absolute -left-[31px] top-4 flex h-4 w-4 items-center justify-center rounded-full border-2 border-sky-700 bg-white font-mono text-[9px] font-bold text-sky-800">
                        {idx + 1}
                      </span>
                      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-sky-800">
                            <Calendar className="h-3.5 w-3.5" />
                            {scan.reportDate}
                          </span>
                          <div className="flex items-center gap-2">
                            {scan.storedFileName && (
                              <a
                                href={`/api/records/${scan.id}/file`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open PDF
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectRecord(scan.id)}
                              className="text-xs font-semibold text-teal-700 hover:underline"
                            >
                              View Full Analysis →
                            </button>
                          </div>
                        </div>
                        <h4 className="mt-1 font-serif text-lg font-semibold text-slate-900">
                          {scan.title}
                        </h4>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                          {scan.analysis.plainSummary}
                        </p>
                        {scan.analysis.keyFindings.length > 0 && (
                          <ul className="mt-3 space-y-1 border-t border-stone-100 pt-2.5">
                            {scan.analysis.keyFindings.slice(0, 4).map((f, fi) => (
                              <li
                                key={fi}
                                className="text-xs leading-relaxed text-slate-600"
                              >
                                • {f}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 3: INCREMENTAL DISCHARGE SUMMARIES */}
      {activeTab === "visit_summary" && (
        <div className="space-y-6">
          {dischargeRecords.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <ClipboardPlus className="mx-auto h-8 w-8 text-teal-700/70" />
              <h3 className="mt-3 font-serif text-xl font-semibold text-slate-900">
                Upload Discharge Summaries for Incremental Progression
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Upload sequential hospital discharge summaries so BabaCare can
                merge cumulative history and highlight exactly what changed from
                one admission/cycle to the next.
              </p>
              <button
                type="button"
                onClick={() => onOpenUpload("visit_summary")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <FileUp className="h-4 w-4" />
                Upload Discharge Summary
              </button>
            </div>
          ) : (
            <>
              <SynthesisBanner
                track="visit_summary"
                trackLabel="Discharge Summaries"
                trackRecords={dischargeRecords}
                synthesis={trendsCache.visit_summary}
                loading={generatingTrack === "visit_summary"}
                error={synthError}
                onGenerate={() => handleGenerateSynthesis("visit_summary")}
              />

              {/* Key Recovery Metrics Across Discharge Summaries */}
              {dischargeSeries.length > 0 && (
                <section>
                  <h3 className="mb-3 font-serif text-xl font-semibold text-slate-900">
                    Tracked Metrics Across Discharge Summaries
                  </h3>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {dischargeSeries.map((series) => {
                      const first = series.points[0] ?? null;
                      const latest =
                        series.points[series.points.length - 1] ?? null;
                      return (
                        <div
                          key={series.key}
                          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                {series.label}
                              </p>
                              <p className="mt-1 font-mono text-xl font-semibold text-slate-900">
                                {latest?.displayValue}{" "}
                                <span className="text-xs font-normal text-slate-500">
                                  {latest?.unit || ""}
                                </span>
                              </p>
                            </div>
                            <DeltaPill first={first} latest={latest} />
                          </div>
                          <div className="mt-3">
                            <Sparkline points={series.points} />
                          </div>
                          <div className="mt-2.5 space-y-1 border-t border-stone-100 pt-2">
                            {series.points.map((pt, i) => (
                              <button
                                key={`${pt.recordId}-${i}`}
                                type="button"
                                onClick={() => onSelectRecord(pt.recordId)}
                                className="flex w-full items-center justify-between rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-stone-50 hover:text-teal-800"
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
                </section>
              )}

              {/* Chronological Incremental Discharge Summaries */}
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-serif text-xl font-semibold text-slate-900">
                    Incremental Discharge History ({dischargeRecords.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenUpload("visit_summary")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Add Discharge Summary
                  </button>
                </div>
                <ol className="space-y-4 border-l-2 border-teal-200 pl-6">
                  {dischargeRecords.map((doc, idx) => (
                    <li key={doc.id} className="relative">
                      <span className="absolute -left-[31px] top-4 flex h-4 w-4 items-center justify-center rounded-full border-2 border-teal-700 bg-white font-mono text-[9px] font-bold text-teal-800">
                        {idx + 1}
                      </span>
                      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-teal-800">
                            <Calendar className="h-3.5 w-3.5" />
                            {doc.reportDate}
                            {doc.facility ? ` • ${doc.facility}` : ""}
                          </span>
                          <div className="flex items-center gap-2">
                            {doc.storedFileName && (
                              <a
                                href={`/api/records/${doc.id}/file`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open PDF
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectRecord(doc.id)}
                              className="text-xs font-semibold text-teal-700 hover:underline"
                            >
                              View Full Analysis →
                            </button>
                          </div>
                        </div>
                        <h4 className="mt-1 font-serif text-lg font-semibold text-slate-900">
                          {doc.title}
                        </h4>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                          {doc.analysis.plainSummary}
                        </p>
                        {doc.analysis.keyFindings.length > 0 && (
                          <ul className="mt-3 space-y-1 border-t border-stone-100 pt-2.5">
                            {doc.analysis.keyFindings.map((f, fi) => (
                              <li
                                key={fi}
                                className="text-xs leading-relaxed text-slate-600"
                              >
                                • {f}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 4: FULL UNIFIED TIMELINE */}
      {activeTab === "all_timeline" && (
        <section>
          {allTimeline.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-slate-500">
              No records uploaded yet.
            </div>
          ) : (
            <ol className="relative space-y-4 border-l-2 border-teal-200 pl-6">
              {allTimeline.map((rec) => (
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
          )}
        </section>
      )}
    </div>
  );
}
