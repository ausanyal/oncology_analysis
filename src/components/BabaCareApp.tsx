"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookMarked,
  ClipboardList,
  ClipboardPlus,
  Cloud,
  Database,
  FileText,
  FileUp,
  HeartPulse,
  Lock,
  MessageSquareText,
  ScanSearch,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  FlaskConical,
  X,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  type AppSettings,
  type CarePlanState,
  type ChatMessage,
  type MemoryArtifact,
  type RecordCategory,
  type SystemHealth,
  type TrendSynthesis,
  type TrendTrack,
} from "@/lib/types";
import { UploadDialog } from "./UploadDialog";
import { SettingsDialog } from "./SettingsDialog";
import { RecordDetailPanel, type ClientRecord } from "./RecordDetailPanel";
import { LabTrendsView } from "./LabTrendsView";
import { CareChatView } from "./CareChatView";
import { VisitPrepView } from "./VisitPrepView";
import { CarePlanView } from "./CarePlanView";
import { CareMemoryView } from "./CareMemoryView";

type ActiveView = "care" | "records" | "chat" | "trends" | "memory" | "visit";

const FALLBACK_SETTINGS: AppSettings = {
  patientName: "Baba",
  diagnosisContext: "",
  oncologistName: "",
  nextAppointmentDate: "",
  defaultMode: "hybrid",
  geminiModel: "gemini-4-neon",
  ollamaBaseUrl: "http://localhost:11434",
  ollamaModel: "medgemma2:e4b",
  useGeminiEmbeddings: true,
};

export function BabaCareApp() {
  const [activeView, setActiveView] = useState<ActiveView>("records");
  const [records, setRecords] = useState<ClientRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [scopedChatRecord, setScopedChatRecord] = useState<ClientRecord | null>(
    null
  );
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [carePlan, setCarePlan] = useState<CarePlanState | null>(null);
  const [trendsCache, setTrendsCache] = useState<
    Partial<Record<TrendTrack, TrendSynthesis>>
  >({});
  const [memories, setMemories] = useState<MemoryArtifact[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<RecordCategory | "all">(
    "all"
  );
  const [searchResults, setSearchResults] = useState<
    Array<{ record: ClientRecord; score: number; matchType: string }> | null
  >(null);
  const [searching, setSearching] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCategory, setUploadCategory] =
    useState<RecordCategory>("lab_report");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const openUploadFor = (cat: RecordCategory) => {
    setUploadCategory(cat);
    setUploadOpen(true);
  };
  const [toast, setToast] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 6500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [recRes, setRes, chatRes, careRes, trendRes, memRes] =
        await Promise.all([
          fetch("/api/records"),
          fetch("/api/settings"),
          fetch("/api/chat"),
          fetch("/api/care"),
          fetch("/api/trends"),
          fetch("/api/memory"),
        ]);
      const recData = (await recRes.json()) as { records?: ClientRecord[] };
      const setData = (await setRes.json()) as {
        settings?: AppSettings;
        health?: SystemHealth;
      };
      const chatData = (await chatRes.json()) as { messages?: ChatMessage[] };
      const careData = (await careRes.json()) as { carePlan?: CarePlanState };
      const trendData = (await trendRes.json()) as {
        trendsCache?: Partial<Record<TrendTrack, TrendSynthesis>>;
      };
      const memData = (await memRes.json()) as {
        memories?: MemoryArtifact[];
      };

      const list = recData.records ?? [];
      setRecords(list);
      setSelectedId((prev) =>
        prev && list.some((r) => r.id === prev) ? prev : list[0]?.id ?? null
      );
      if (setData.settings) setSettings(setData.settings);
      if (setData.health) setHealth(setData.health);
      if (careData.carePlan) setCarePlan(careData.carePlan);
      if (trendData.trendsCache) setTrendsCache(trendData.trendsCache);
      if (Array.isArray(memData.memories)) setMemories(memData.memories);
      setChatMessages(chatData.messages ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Debounced hybrid search (`gemini-embedding-2` + keyword)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({
          q,
          category: categoryFilter,
        });
        const res = await fetch(`/api/search?${params.toString()}`);
        const data = (await res.json()) as {
          results?: Array<{
            record: ClientRecord;
            score: number;
            matchType: string;
          }>;
        };
        setSearchResults(data.results ?? []);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery, categoryFilter]);

  const displayedRecords = useMemo(() => {
    if (searchResults !== null) {
      return searchResults.map((r) => r.record);
    }
    if (categoryFilter === "all") return records;
    return records.filter((r) => r.category === categoryFilter);
  }, [records, searchResults, categoryFilter]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedId) ?? displayedRecords[0] ?? null,
    [records, selectedId, displayedRecords]
  );

  const hasDemoRecords = useMemo(
    () => records.some((r) => r.isDemo),
    [records]
  );

  const savedQuestionCount = useMemo(
    () =>
      records.reduce(
        (sum, r) =>
          sum + r.analysis.doctorQuestions.filter((q) => q.savedForVisit).length,
        0
      ),
    [records]
  );

  const handleDemoAction = async (action: "load" | "clear") => {
    setLoadingDemo(true);
    try {
      await fetch("/api/records/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await loadAll();
      showToast(
        action === "load"
          ? "Loaded 3 synthetic sample oncology reports so you can explore the hub."
          : "Cleared sample demo records."
      );
    } finally {
      setLoadingDemo(false);
    }
  };

  const ollamaReady = Boolean(
    health?.ollama.reachable && health?.ollama.modelInstalled
  );
  const geminiReady = Boolean(health?.gemini.configured);
  const isCloudRun = Boolean(health?.storage.isCloudRun);
  const gcsConnected = Boolean(
    health?.storage.mode === "gcs" && health?.storage.reachable
  );

  return (
    <div className="min-h-screen bg-[#f6f7f4]">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-20 border-b border-stone-200/90 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-lg font-semibold leading-tight text-slate-900">
                BabaCare{" "}
                <span className="font-sans text-xs font-medium text-slate-500">
                  • {settings.patientName}
                </span>
              </h1>
              <p className="max-w-xl truncate text-xs text-slate-500">
                {settings.diagnosisContext ||
                  "Private local-first hub for reports, plain-language summaries & doctor prep"}
              </p>
            </div>
          </div>

          {/* Model & Cloud Storage Health Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {isCloudRun ? (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition hover:opacity-90 ${
                  gcsConnected
                    ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                    : "bg-amber-50 text-amber-900 ring-amber-200"
                }`}
                title="Google Cloud Storage persistence status"
              >
                <Database className="h-3.5 w-3.5" />
                {gcsConnected
                  ? `Cloud Storage: ${health?.storage.bucket}`
                  : "Storage: Set GCS_BUCKET"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition hover:opacity-90 ${
                  ollamaReady
                    ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                    : "bg-stone-100 text-slate-600 ring-stone-200"
                }`}
                title="Configure local MedGemma 2 E4B"
              >
                <Lock className="h-3.5 w-3.5" />
                MedGemma 2: {ollamaReady ? "Local Ready" : "Setup"}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition hover:opacity-90 ${
                geminiReady
                  ? "bg-sky-50 text-sky-800 ring-sky-200"
                  : "bg-stone-100 text-slate-600 ring-stone-200"
              }`}
              title="Configure Gemini 4 & gemini-embedding-2"
            >
              <Cloud className="h-3.5 w-3.5" />
              {geminiReady ? settings.geminiModel : "Gemini 4: Add Key"}
            </button>

            <button
              type="button"
              onClick={() => openUploadFor("lab_report")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
            >
              <FileUp className="h-4 w-4" />
              Upload Record
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings and model setup"
              className="rounded-xl border border-stone-200 bg-white p-2 text-slate-600 transition hover:bg-stone-50 hover:text-slate-900"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Calm Medical Safety Notice */}
        <div className="border-t border-stone-100 bg-[#f1f6f5] px-4 py-1.5 sm:px-6">
          <p className="mx-auto flex max-w-[1440px] items-center gap-2 text-[11px] text-teal-900/90">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-teal-700" />
            <span>
              Caregiver companion for organizing reports, understanding
              terminology, and preparing questions —{" "}
              <strong>never a substitute</strong> for {settings.patientName}
              &apos;s oncology team.
            </span>
          </p>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="no-print mx-auto mt-3 max-w-[1440px] px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-950">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="rounded p-0.5 hover:bg-teal-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_1fr]">
        {/* Left Navigation */}
        <nav
          aria-label="Main navigation"
          className="no-print flex gap-1.5 overflow-x-auto lg:flex-col"
        >
          {[
            {
              id: "records",
              label: "Records Hub",
              icon: FileText,
              badge: records.length,
            },
            {
              id: "care",
              label: "Care Plan & Safety",
              icon: ShieldCheck,
              badge: 0,
            },
            {
              id: "chat",
              label: "Neon Copilot",
              icon: MessageSquareText,
              badge: chatMessages.length > 0 ? Math.floor(chatMessages.length / 2) : 0,
            },
            {
              id: "trends",
              label: "Trends & Progression",
              icon: Activity,
              badge: 0,
            },
            {
              id: "memory",
              label: "Care Memory",
              icon: BookMarked,
              badge: memories.length,
            },
            {
              id: "visit",
              label: "Oncologist Visit Prep",
              icon: ClipboardList,
              badge: savedQuestionCount,
            },
          ].map((nav) => {
            const Icon = nav.icon;
            const active = activeView === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveView(nav.id as ActiveView)}
                className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                  active
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-700 hover:bg-white hover:text-slate-950"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {nav.label}
                </span>
                {nav.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-stone-200/80 text-slate-700"
                    }`}
                  >
                    {nav.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* Storage Privacy Card */}
          <div className="mt-4 hidden rounded-2xl border border-stone-200 bg-white p-4 lg:block">
            <p className="text-xs font-semibold text-slate-800">
              {gcsConnected
                ? "Private Cloud Storage"
                : isCloudRun
                  ? "Cloud Storage Setup"
                  : "Local Privacy Guarantee"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {gcsConnected ? (
                <>
                  All PDFs, labs, and logs are saved privately in your GCP
                  bucket <code className="text-[10px]">{health?.storage.bucket}</code>.
                </>
              ) : isCloudRun ? (
                <>
                  Set <code className="text-[10px]">GCS_BUCKET</code> in Cloud
                  Run env vars so uploaded PDFs persist permanently across
                  restarts.
                </>
              ) : (
                <>
                  All uploaded PDFs, scans, notes, and chat history stay inside{" "}
                  <code className="text-[10px]">data/</code> on your Mac.
                </>
              )}
            </p>
            <div className="mt-3 border-t border-stone-100 pt-3">
              {hasDemoRecords ? (
                <button
                  type="button"
                  disabled={loadingDemo}
                  onClick={() => handleDemoAction("clear")}
                  className="w-full rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Clear Sample Demo Records
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loadingDemo}
                  onClick={() => handleDemoAction("load")}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-stone-100"
                >
                  Load Sample Oncology Records
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* Active View Content */}
        <main className="min-w-0">
          {loading ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-sm text-slate-500">
              Loading {settings.patientName}&apos;s medical record hub…
            </div>
          ) : activeView === "care" && carePlan ? (
            <CarePlanView
              carePlan={carePlan}
              onUpdated={(next) => {
                setCarePlan(next);
                showToast("Care plan updated and saved locally.");
              }}
            />
          ) : activeView === "records" ? (
            <div className="space-y-4">
              {/* Dedicated Quick Upload Bar: Discharge Summary, PET-CT Scan, Blood Report */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => openUploadFor("visit_summary")}
                  className="group flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3.5 text-left shadow-xs transition hover:border-teal-500 hover:bg-teal-50/40"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition group-hover:bg-teal-700 group-hover:text-white">
                    <ClipboardPlus className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Upload Discharge Summary
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      Hospital notes, cycles &amp; active meds
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openUploadFor("imaging")}
                  className="group flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3.5 text-left shadow-xs transition hover:border-teal-500 hover:bg-teal-50/40"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 transition group-hover:bg-sky-700 group-hover:text-white">
                    <ScanSearch className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Upload PET-CT Scan
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      FDG / Ga-68 FAPI PET-CT &amp; CT reports
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openUploadFor("lab_report")}
                  className="group flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3.5 text-left shadow-xs transition hover:border-teal-500 hover:bg-teal-50/40"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 transition group-hover:bg-amber-700 group-hover:text-white">
                    <FlaskConical className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Upload Blood Report
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      CBC, LFT, KFT, Lipase, TSH, Cortisol
                    </p>
                  </div>
                </button>
              </div>

              {/* Search & Category Filter */}
              <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Semantic & keyword search (e.g., 'hemoglobin trend', 'lymph node', 'CEA')…"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-2 focus:outline-teal-700/20"
                  />
                  {searching && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-teal-700">
                      Searching…
                    </span>
                  )}
                </div>

                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as RecordCategory | "all")
                  }
                  className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
                >
                  <option value="all">All Record Types ({records.length})</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {records.length === 0 ? (
                <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center shadow-xs">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                    <FlaskConical className="h-7 w-7" />
                  </div>
                  <h2 className="mt-4 font-serif text-2xl font-semibold text-slate-900">
                    Welcome to {settings.patientName}&apos;s Medical Record Hub
                  </h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
                    Upload lab reports, pathology/biopsy PDFs, CT/PET scan
                    reports, or photos of prescriptions. Get calm plain-language
                    summaries, extracted lab metrics, medical jargon
                    explanations, and tailored questions for his oncologist.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openUploadFor("lab_report")}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-800"
                    >
                      <FileUp className="h-4 w-4" />
                      Upload First Report
                    </button>
                    <button
                      type="button"
                      disabled={loadingDemo}
                      onClick={() => handleDemoAction("load")}
                      className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-stone-50"
                    >
                      <Sparkles className="h-4 w-4 text-teal-700" />
                      Try with Sample Oncology Reports
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-stone-50"
                    >
                      <Settings className="h-4 w-4" />
                      Connect MedGemma 2 / Gemini 4
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-[300px_1fr]">
                  {/* Record List */}
                  <div className="space-y-2.5">
                    {displayedRecords.length === 0 ? (
                      <div className="rounded-xl border border-stone-200 bg-white p-6 text-center text-xs text-slate-500">
                        No records match your search/filter.
                      </div>
                    ) : (
                      displayedRecords.map((rec) => {
                        const isSelected = selectedRecord?.id === rec.id;
                        const flaggedCount = rec.analysis.labValues.filter(
                          (l) => l.status !== "normal" && l.status !== "unknown"
                        ).length;
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => setSelectedId(rec.id)}
                            className={`block w-full rounded-2xl border p-4 text-left transition ${
                              isSelected
                                ? "border-teal-600 bg-white shadow-sm ring-1 ring-teal-600/30"
                                : "border-stone-200 bg-white/80 hover:border-stone-300 hover:bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-teal-800">
                                {CATEGORY_LABELS[rec.category]}
                              </span>
                              <span className="font-mono text-slate-500">
                                {rec.reportDate}
                              </span>
                            </div>
                            <p className="mt-1 font-serif text-[15px] font-semibold leading-snug text-slate-900">
                              {rec.title}
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                              {rec.analysis.plainSummary}
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span
                                className={`rounded-full px-2 py-0.5 font-medium ${
                                  rec.analysis.privacyPath === "local"
                                    ? "bg-emerald-50 text-emerald-800"
                                    : rec.analysis.privacyPath === "cloud"
                                      ? "bg-sky-50 text-sky-800"
                                      : "bg-stone-100 text-slate-600"
                                }`}
                              >
                                {rec.analysis.analyzedBy}
                              </span>
                              {flaggedCount > 0 && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                                  {flaggedCount} flagged
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Selected Record Detail */}
                  <div>
                    {selectedRecord && (
                      <RecordDetailPanel
                        record={selectedRecord}
                        onUpdated={(updated, warning) => {
                          setRecords((prev) =>
                            prev.map((r) => (r.id === updated.id ? updated : r))
                          );
                          if (warning) showToast(warning);
                        }}
                        onDeleted={(deletedId) => {
                          setRecords((prev) => {
                            const next = prev.filter((r) => r.id !== deletedId);
                            setSelectedId(next[0]?.id ?? null);
                            return next;
                          });
                          showToast("Record deleted from your local hub.");
                        }}
                        onAskAboutRecord={(rec) => {
                          setScopedChatRecord(rec);
                          setActiveView("chat");
                        }}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : activeView === "chat" ? (
            <CareChatView
              patientName={settings.patientName}
              geminiModel={settings.geminiModel}
              isCloudRun={isCloudRun}
              recordsCount={records.length}
              memoriesCount={memories.length}
              trendsCache={trendsCache}
              messages={chatMessages}
              defaultMode={settings.defaultMode}
              scopedRecord={scopedChatRecord}
              onClearScopedRecord={() => setScopedChatRecord(null)}
              onMessagesChange={setChatMessages}
              onMemoriesChange={setMemories}
              onJumpToRecord={(recId) => {
                setSelectedId(recId);
                setActiveView("records");
              }}
              onOpenMemoryTab={() => setActiveView("memory")}
            />
          ) : activeView === "memory" ? (
            <CareMemoryView
              patientName={settings.patientName}
              memories={memories}
              gcsBucket={health?.storage.bucket ?? null}
              onMemoriesUpdated={(next, msg) => {
                setMemories(next);
                if (msg) showToast(msg);
              }}
            />
          ) : activeView === "trends" ? (
            <LabTrendsView
              records={records}
              trendsCache={trendsCache}
              onTrendsCacheUpdated={(next) => {
                setTrendsCache(next);
                showToast("Longitudinal AI trend synthesis saved.");
              }}
              onSelectRecord={(recId) => {
                setSelectedId(recId);
                setActiveView("records");
              }}
              onOpenUpload={(cat) => openUploadFor(cat)}
            />
          ) : (
            <VisitPrepView
              settings={settings}
              records={records}
              onSelectRecord={(recId) => {
                setSelectedId(recId);
                setActiveView("records");
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultMode={settings.defaultMode}
        initialCategory={uploadCategory}
        health={health}
        onUploaded={async (newId, warning) => {
          await loadAll();
          setSelectedId(newId);
          setActiveView("records");
          if (warning) {
            showToast(warning);
          } else {
            showToast(
              gcsConnected
                ? "Medical record analyzed and saved to Google Cloud Storage."
                : "Medical record analyzed and saved locally."
            );
          }
        }}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        health={health}
        onUpdated={(newSettings, newHealth) => {
          setSettings(newSettings);
          setHealth(newHealth);
        }}
      />
    </div>
  );
}
