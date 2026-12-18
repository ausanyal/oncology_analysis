"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FileUp,
  Lock,
  Sparkles,
  Cloud,
  FileText,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  FlaskConical,
  ScanSearch,
  ClipboardPlus,
  HardDrive,
} from "lucide-react";
import { AccessibleDialog } from "./AccessibleDialog";
import {
  CATEGORY_LABELS,
  type PrivacyMode,
  type RecordCategory,
  type SystemHealth,
} from "@/lib/types";

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  defaultMode: PrivacyMode;
  initialCategory?: RecordCategory;
  health: SystemHealth | null;
  onUploaded: (recordId: string, warning?: string) => void;
}

const PRIMARY_UPLOAD_TYPES: Array<{
  id: RecordCategory;
  label: string;
  hint: string;
  placeholder: string;
  icon: typeof FlaskConical;
}> = [
  {
    id: "lab_report",
    label: "Blood Report",
    hint: "CBC, LFT, KFT, Electrolytes, Lipase, TSH, Cortisol",
    placeholder: "e.g., Dec 2 Blood Panel (Apollo Diagnostics)",
    icon: FlaskConical,
  },
  {
    id: "imaging",
    label: "PET-CT Scan",
    hint: "FDG or Ga-68 FAPI PET-CT, CT, MRI reports",
    placeholder: "e.g., Ga-68 FAPI PET-CT Scan",
    icon: ScanSearch,
  },
  {
    id: "visit_summary",
    label: "Discharge Summary",
    hint: "Hospital admission, treatment cycles & active meds",
    placeholder: "e.g., Hospital Discharge Summary",
    icon: ClipboardPlus,
  },
];

export function UploadDialog({
  open,
  onClose,
  defaultMode,
  initialCategory = "lab_report",
  health,
  onUploaded,
}: UploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<RecordCategory>(initialCategory);
  const [reportDate, setReportDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [dateManuallyEdited, setDateManuallyEdited] = useState(false);
  const [facility, setFacility] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [caregiverNotes, setCaregiverNotes] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState<PrivacyMode>(defaultMode);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setCategory(initialCategory);
      setMode(health?.storage.isCloudRun ? "cloud_gemini" : defaultMode);
      setDateManuallyEdited(false);
      setError(null);
    }
  }, [open, initialCategory, defaultMode, health?.storage.isCloudRun]);

  const syncAriaInvalid = (el: HTMLInputElement | HTMLTextAreaElement) => {
    try {
      const invalid = el.matches(":user-invalid");
      el.setAttribute("aria-invalid", invalid ? "true" : "false");
    } catch {
      el.setAttribute("aria-invalid", el.checkValidity() ? "false" : "true");
    }
  };

  const resetForm = () => {
    setFile(null);
    setTitle("");
    setCategory(initialCategory);
    setReportDate(new Date().toISOString().slice(0, 10));
    setDateManuallyEdited(false);
    setFacility("");
    setDoctorName("");
    setCaregiverNotes("");
    setPastedText("");
    setMode(health?.storage.isCloudRun ? "cloud_gemini" : defaultMode);
    setError(null);
  };

  const handleFileSelect = (selected: File | null) => {
    if (!selected) return;
    setFile(selected);
    setError(null);
    if (!title.trim()) {
      const inferred = selected.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ");
      setTitle(inferred);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!file && !pastedText.trim()) {
      setError("Please drop a PDF/image file or paste report text below.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      if (file) fd.append("file", file);
      fd.append("title", title.trim());
      fd.append("category", category);
      fd.append("reportDate", reportDate);
      fd.append("autoDetectDate", dateManuallyEdited ? "false" : "true");
      fd.append("facility", facility.trim());
      fd.append("doctorName", doctorName.trim());
      fd.append("caregiverNotes", caregiverNotes.trim());
      fd.append("pastedText", pastedText.trim());
      fd.append("mode", mode);

      const res = await fetch("/api/records", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        record?: { id: string };
        warning?: string;
        error?: string;
      };

      if (!res.ok || !data.record) {
        throw new Error(data.error || "Upload failed. Please try again.");
      }

      const uploadedId = data.record.id;
      const warn = data.warning;
      resetForm();
      onUploaded(uploadedId, warn);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload record.");
    } finally {
      setSubmitting(false);
    }
  };

  const isCloudRun = Boolean(health?.storage.isCloudRun);
  const gcsBucket = health?.storage.bucket;
  const ollamaReady = Boolean(
    health?.ollama.reachable && health?.ollama.modelInstalled
  );
  const geminiReady = Boolean(health?.gemini.configured);

  const activeTypeMeta = PRIMARY_UPLOAD_TYPES.find((t) => t.id === category);

  return (
    <AccessibleDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Upload Medical Record"
      subtitle={
        gcsBucket
          ? `Stored privately in Cloud Storage (gs://${gcsBucket}) and analyzed with ${health?.gemini.model || "gemini-4-neon"}.`
          : "Choose document type below—report date, lab facility, and clinical values are extracted automatically."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Dedicated 3-Tile Document Type Picker */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            1. Document Type
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PRIMARY_UPLOAD_TYPES.map((item) => {
              const Icon = item.icon;
              const selected = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-teal-700 bg-teal-50/70 ring-1 ring-teal-700"
                      : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Icon
                      className={`h-4 w-4 ${
                        selected ? "text-teal-700" : "text-slate-500"
                      }`}
                    />
                    {item.label}
                  </span>
                  <span className="mt-1 text-[11px] leading-snug text-slate-500">
                    {item.hint}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
            <span className="text-slate-500">Other types:</span>
            {(["pathology", "prescription", "other"] as RecordCategory[]).map(
              (otherCat) => (
                <button
                  key={otherCat}
                  type="button"
                  onClick={() => setCategory(otherCat)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                    category === otherCat
                      ? "bg-teal-700 text-white"
                      : "bg-stone-100 text-slate-600 hover:bg-stone-200"
                  }`}
                >
                  {CATEGORY_LABELS[otherCat]}
                </button>
              )
            )}
          </div>
        </fieldset>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleFileSelect(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
            isDragging
              ? "border-teal-600 bg-teal-50/70"
              : file
                ? "border-teal-500/60 bg-teal-50/40"
                : "border-stone-300 bg-stone-50/70 hover:border-teal-600/50 hover:bg-stone-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp,.txt"
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <div className="flex items-center gap-3 text-left">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-700 text-white">
                {file.type.startsWith("image/") ? (
                  <ImageIcon className="h-5 w-5" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {file.name}
                </p>
                <p className="text-xs text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB • Click or drop to replace
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-white text-teal-700 shadow-xs ring-1 ring-stone-200">
                <FileUp className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-slate-800">
                Drop your {CATEGORY_LABELS[category]} PDF or photo here
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports multi-page PDFs (up to 28 MB), PNG, JPG, TXT — or paste text below
              </p>
            </>
          )}
        </div>

        {/* Metadata fields */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="baba-field sm:col-span-2">
            <label
              htmlFor="rec-title"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Report Title *
            </label>
            <input
              id="rec-title"
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={(e) => syncAriaInvalid(e.currentTarget)}
              placeholder={
                activeTypeMeta?.placeholder || "e.g., Oncology Medical Report"
              }
              aria-describedby="rec-title-err"
              className="baba-input w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
            <p id="rec-title-err" className="baba-field-error">
              Please give this record a short title (at least 2 characters).
            </p>
          </div>

          <div className="baba-field">
            <label
              htmlFor="rec-date"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Report Date{" "}
              <span className="font-normal normal-case text-slate-400">
                (auto-detected from PDF if unchanged)
              </span>
            </label>
            <input
              id="rec-date"
              type="date"
              required
              value={reportDate}
              onChange={(e) => {
                setReportDate(e.target.value);
                setDateManuallyEdited(true);
              }}
              onBlur={(e) => syncAriaInvalid(e.currentTarget)}
              className="baba-input w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="rec-facility"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Hospital / Diagnostic Lab (Optional)
            </label>
            <input
              id="rec-facility"
              type="text"
              value={facility}
              onChange={(e) => setFacility(e.target.value)}
              placeholder="Auto-detected or e.g., Apollo Diagnostics"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="rec-doctor"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Doctor (Optional)
            </label>
            <input
              id="rec-doctor"
              type="text"
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="e.g., Primary Oncologist"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="rec-notes"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Context / Symptoms (Optional)
            </label>
            <input
              id="rec-notes"
              type="text"
              value={caregiverNotes}
              onChange={(e) => setCaregiverNotes(e.target.value)}
              placeholder="e.g., Pre-cycle blood draw, eating better"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>
        </div>

        {/* Optional Pasted Text */}
        <div>
          <label
            htmlFor="rec-pasted"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Paste Report Text{" "}
            <span className="font-normal normal-case text-slate-400">
              (optional if file attached)
            </span>
          </label>
          <textarea
            id="rec-pasted"
            rows={2}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste text from a patient portal or hospital note..."
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
          />
        </div>

        {/* AI Processing Mode (hide local Ollama option when running in Cloud Run) */}
        {!isCloudRun ? (
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              AI Analysis &amp; Privacy Mode
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label
                className={`flex cursor-pointer flex-col rounded-xl border p-3 transition ${
                  mode === "hybrid"
                    ? "border-teal-700 bg-teal-50/70 ring-1 ring-teal-700"
                    : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="upload-mode"
                  value="hybrid"
                  checked={mode === "hybrid"}
                  onChange={() => setMode("hybrid")}
                  className="sr-only"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Sparkles className="h-4 w-4 text-teal-700" />
                  Hybrid Smart
                </span>
                <span className="mt-1 text-xs leading-relaxed text-slate-600">
                  Local MedGemma 2 + Gemini 4 for scanned PDFs &amp;{" "}
                  <code className="text-[11px]">embedding-2</code>.
                </span>
              </label>

              <label
                className={`flex cursor-pointer flex-col rounded-xl border p-3 transition ${
                  mode === "local_medgemma"
                    ? "border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700"
                    : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="upload-mode"
                  value="local_medgemma"
                  checked={mode === "local_medgemma"}
                  onChange={() => setMode("local_medgemma")}
                  className="sr-only"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Lock className="h-4 w-4 text-emerald-700" />
                  Local Only
                </span>
                <span className="mt-1 text-xs leading-relaxed text-slate-600">
                  MedGemma 2 E4B on Mac.{" "}
                  {!ollamaReady && (
                    <span className="font-medium text-amber-700">(Not running)</span>
                  )}
                </span>
              </label>

              <label
                className={`flex cursor-pointer flex-col rounded-xl border p-3 transition ${
                  mode === "cloud_gemini"
                    ? "border-sky-700 bg-sky-50/70 ring-1 ring-sky-700"
                    : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="upload-mode"
                  value="cloud_gemini"
                  checked={mode === "cloud_gemini"}
                  onChange={() => setMode("cloud_gemini")}
                  className="sr-only"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Cloud className="h-4 w-4 text-sky-700" />
                  Gemini 4 API
                </span>
                <span className="mt-1 text-xs leading-relaxed text-slate-600">
                  Best for multi-page PDFs &amp; tables (<code>store: false</code>).{" "}
                  {!geminiReady && (
                    <span className="font-medium text-amber-700">(Add key)</span>
                  )}
                </span>
              </label>
            </div>
          </fieldset>
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <Cloud className="h-4 w-4 text-sky-700" />
              Analyzed with <strong>{health?.gemini.model || "gemini-4-neon"}</strong>{" "}
              + <code>gemini-embedding-2</code> (<code>store: false</code>)
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-teal-800">
              <HardDrive className="h-3.5 w-3.5" />
              {gcsBucket ? `gs://${gcsBucket}` : "Container disk"}
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-stone-200 pt-4">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing &amp; Saving…
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" />
                Upload &amp; Analyze {CATEGORY_LABELS[category]}
              </>
            )}
          </button>
        </div>
      </form>
    </AccessibleDialog>
  );
}
