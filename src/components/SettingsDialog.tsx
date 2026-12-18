"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Check,
  Cpu,
  Database,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { AccessibleDialog } from "./AccessibleDialog";
import type {
  AppSettings,
  GeminiModelId,
  PrivacyMode,
  SystemHealth,
} from "@/lib/types";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  health: SystemHealth | null;
  onUpdated: (settings: AppSettings, health: SystemHealth) => void;
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  health,
  onUpdated,
}: SettingsDialogProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings, open]);

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: form,
          geminiApiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        settings?: AppSettings;
        health?: SystemHealth;
        error?: string;
      };
      if (!res.ok || !data.settings || !data.health) {
        throw new Error(data.error || "Failed to save settings.");
      }
      setApiKeyInput("");
      onUpdated(data.settings, data.health);
      setStatusMsg("Settings saved and model status refreshed.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshHealth = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    const res = await fetch("/api/settings");
    const data = (await res.json()) as {
      settings: AppSettings;
      health: SystemHealth;
    };
    onUpdated(data.settings, data.health);
    setStatusMsg("Refreshed live status for Ollama & Gemini.");
  };

  const handleReindex = async () => {
    setReindexing(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reindex" }),
      });
      const data = (await res.json()) as {
        indexed?: number;
        settings?: AppSettings;
        health?: SystemHealth;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Re-indexing failed.");
      if (data.settings && data.health) {
        onUpdated(data.settings, data.health);
      }
      setStatusMsg(
        `Indexed ${data.indexed ?? 0} record(s) using gemini-embedding-2 (768-dim).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Re-indexing failed.");
    } finally {
      setReindexing(false);
    }
  };

  const ollamaReady = Boolean(
    health?.ollama.reachable && health?.ollama.modelInstalled
  );

  return (
    <AccessibleDialog
      open={open}
      onClose={onClose}
      title="Care Profile & AI Model Setup"
      subtitle="Configure Baba's profile, local MedGemma 2 E4B (private), and Gemini 4 + gemini-embedding-2."
    >
      <form onSubmit={handleSave} className="space-y-6">
        {/* Patient Profile */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Patient & Oncology Care Profile
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-patient"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Patient Name
              </label>
              <input
                id="set-patient"
                type="text"
                value={form.patientName}
                onChange={(e) =>
                  setForm({ ...form, patientName: e.target.value })
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
            <div>
              <label
                htmlFor="set-oncologist"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Primary Oncologist
              </label>
              <input
                id="set-oncologist"
                type="text"
                value={form.oncologistName}
                onChange={(e) =>
                  setForm({ ...form, oncologistName: e.target.value })
                }
                placeholder="e.g., Dr. A. Mehta"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="set-context"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Treatment Context (helps AI frame summaries accurately)
              </label>
              <input
                id="set-context"
                type="text"
                value={form.diagnosisContext}
                onChange={(e) =>
                  setForm({ ...form, diagnosisContext: e.target.value })
                }
                placeholder="e.g., Stage III colon cancer, currently on FOLFOX Cycle 4"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
            <div>
              <label
                htmlFor="set-appt"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Next Oncology Appointment
              </label>
              <input
                id="set-appt"
                type="date"
                value={form.nextAppointmentDate}
                onChange={(e) =>
                  setForm({ ...form, nextAppointmentDate: e.target.value })
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
            <div>
              <label
                htmlFor="set-default-mode"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Default AI Mode
              </label>
              <select
                id="set-default-mode"
                value={form.defaultMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultMode: e.target.value as PrivacyMode,
                  })
                }
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              >
                <option value="hybrid">Hybrid (Local MedGemma 2 + Gemini 4)</option>
                <option value="local_medgemma">Local Only (MedGemma 2 E4B)</option>
                <option value="cloud_gemini">Cloud API (Gemini 4 + Embedding 2)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Google Cloud Storage Status */}
        <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Record Storage Backend
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                health?.storage.mode === "gcs" && health?.storage.reachable
                  ? "bg-emerald-100 text-emerald-800"
                  : health?.storage.isCloudRun
                    ? "bg-amber-100 text-amber-800"
                    : "bg-stone-200 text-slate-700"
              }`}
            >
              {health?.storage.mode === "gcs" && health?.storage.reachable
                ? `GCS: gs://${health.storage.bucket}`
                : health?.storage.isCloudRun
                  ? "Ephemeral Disk (Set GCS_BUCKET)"
                  : "Local Mac Disk (data/)"}
            </span>
          </div>

          {health?.storage.mode === "gcs" && health?.storage.reachable ? (
            <p className="text-xs text-slate-600">
              Connected to your private Google Cloud Storage bucket{" "}
              <code>gs://{health.storage.bucket}</code>. All uploaded Discharge
              Summaries, PET-CT scans, Blood Reports, and Care Plan logs persist
              permanently across Cloud Run deployments.
            </p>
          ) : health?.storage.error ? (
            <p className="text-xs text-rose-700">
              Cloud Storage bucket <code>{health.storage.bucket}</code> could
              not be accessed: {health.storage.error}. Ensure the Cloud Run
              service account has the <strong>Storage Object User</strong> role
              on the bucket.
            </p>
          ) : (
            <div className="rounded-lg border border-teal-200/80 bg-white p-3 text-xs text-slate-700 space-y-1.5">
              <p className="font-medium text-slate-900">
                Persist records in your Google Cloud project (<code>oncologyanalysis</code>):
              </p>
              <p className="text-slate-600">
                1. Create a private Cloud Storage bucket in{" "}
                <strong>asia-south1</strong> (e.g., <code>oncologyanalysis-records</code>)
                with public access prevention enabled.
              </p>
              <p className="text-slate-600">
                2. In Cloud Run → <strong>Containers</strong> →{" "}
                <strong>Variables &amp; Secrets</strong>, add env var{" "}
                <code>GCS_BUCKET=oncologyanalysis-records</code> and click{" "}
                <strong>Redeploy</strong>.
              </p>
            </div>
          )}
        </section>

        {/* Local MedGemma 2 E4B */}
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Local MedGemma 2 E4B (Private on Mac)
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                ollamaReady
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {ollamaReady ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />{" "}
                  {health?.ollama.reachable ? "Model not pulled" : "Not running"}
                </>
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-ollama-url"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Ollama URL
              </label>
              <input
                id="set-ollama-url"
                type="url"
                value={form.ollamaBaseUrl}
                onChange={(e) =>
                  setForm({ ...form, ollamaBaseUrl: e.target.value })
                }
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="set-ollama-model"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                MedGemma Model Tag
              </label>
              <input
                id="set-ollama-model"
                type="text"
                value={form.ollamaModel}
                onChange={(e) =>
                  setForm({ ...form, ollamaModel: e.target.value })
                }
                placeholder="medgemma2:e4b"
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          {!ollamaReady && (
            <div className="rounded-lg border border-emerald-200/80 bg-white p-3 text-xs text-slate-700 space-y-2">
              <p className="font-medium text-slate-900">
                Quick Setup on your Apple Silicon Mac (16 GB RAM):
              </p>
              <p className="text-slate-600">
                1. Download & open <strong>Ollama for macOS</strong> from{" "}
                <a
                  href="https://ollama.com/download"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-teal-700 underline"
                >
                  ollama.com/download
                </a>
                .
              </p>
              <p className="text-slate-600">
                2. In Terminal, pull MedGemma 2 E4B (~4.5 GB quantized):
              </p>
              <div className="flex items-center justify-between gap-2 rounded-md bg-slate-900 px-3 py-2 font-mono text-xs text-emerald-300">
                <code>ollama pull medgemma2:e4b</code>
                <button
                  type="button"
                  onClick={() => copyCommand("ollama pull medgemma2:e4b")}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  {copiedCmd === "ollama pull medgemma2:e4b" ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Gemini 4 + gemini-embedding-2 */}
        <section className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-sky-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Gemini 4 &amp; gemini-embedding-2 API
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                health?.gemini.configured
                  ? "bg-sky-100 text-sky-800"
                  : "bg-stone-200 text-slate-700"
              }`}
            >
              {health?.gemini.configured
                ? `Key saved (${health.gemini.maskedKey})`
                : "API key not set"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="set-gemini-key"
                className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
              >
                <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                GEMINI_API_KEY (saved privately in local .env.local only)
              </label>
              <input
                id="set-gemini-key"
                type="password"
                autoComplete="off"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  health?.gemini.configured
                    ? "Leave blank to keep existing key, or paste new key…"
                    : "AIza… (from aistudio.google.com/apikey)"
                }
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="set-gemini-model"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Gemini 4 Model
              </label>
              <select
                id="set-gemini-model"
                value={form.geminiModel}
                onChange={(e) =>
                  setForm({
                    ...form,
                    geminiModel: e.target.value as GeminiModelId,
                  })
                }
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="gemini-4-neon">
                  gemini-4-neon (Flagship reasoning — recommended)
                </option>
                <option value="gemini-4-carbon">
                  gemini-4-carbon (Deepest complex synthesis)
                </option>
                <option value="gemini-4-hydrogen">
                  gemini-4-hydrogen (Fast &amp; cost-efficient)
                </option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.useGeminiEmbeddings}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      useGeminiEmbeddings: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                />
                <span>
                  Use <code>gemini-embedding-2</code> semantic search
                </span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              All Gemini calls enforce <code>store: false</code> (no server-side
              conversation retention).
            </p>
            {health?.gemini.configured && (
              <button
                type="button"
                disabled={reindexing}
                onClick={handleReindex}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-50 disabled:opacity-50"
              >
                {reindexing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Re-index All Records
              </button>
            )}
          </div>
        </section>

        {statusMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
          <button
            type="button"
            onClick={handleRefreshHealth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-stone-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Test Connections
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-stone-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </AccessibleDialog>
  );
}
