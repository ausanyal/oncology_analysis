"use client";

import React, { useRef, useState } from "react";
import {
  FileUp,
  Lock,
  Sparkles,
  Cloud,
  FileText,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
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
  health: SystemHealth | null;
  onUploaded: (recordId: string, warning?: string) => void;
}

export function UploadDialog({
  open,
  onClose,
  defaultMode,
  health,
  onUploaded,
}: UploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<RecordCategory>("lab_report");
  const [reportDate, setReportDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [facility, setFacility] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [caregiverNotes, setCaregiverNotes] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState<PrivacyMode>(defaultMode);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    setCategory("lab_report");
    setReportDate(new Date().toISOString().slice(0, 10));
    setFacility("");
    setDoctorName("");
    setCaregiverNotes("");
    setPastedText("");
    setMode(defaultMode);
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

  const ollamaReady = Boolean(
    health?.ollama.reachable && health?.ollama.modelInstalled
  );
  const geminiReady = Boolean(health?.gemini.configured);

  return (
    <AccessibleDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Upload Medical Record"
      subtitle="Files are saved locally on your Mac. Choose whether to analyze privately with MedGemma 2 or with Gemini 4."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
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
                Drop a PDF lab report, scan, pathology report, or photo here
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports PDF, PNG, JPG, TXT (up to 28 MB) — or paste text below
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
              placeholder="e.g., Cycle 4 CBC & CEA Blood Panel"
              aria-describedby="rec-title-err"
              className="baba-input w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
            <p id="rec-title-err" className="baba-field-error">
              Please give this record a short title (at least 2 characters).
            </p>
          </div>

          <div>
            <label
              htmlFor="rec-category"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Category
            </label>
            <select
              id="rec-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as RecordCategory)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            >
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="baba-field">
            <label
              htmlFor="rec-date"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Report Date *
            </label>
            <input
              id="rec-date"
              type="date"
              required
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              onBlur={(e) => syncAriaInvalid(e.currentTarget)}
              className="baba-input w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="rec-facility"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Hospital / Lab (Optional)
            </label>
            <input
              id="rec-facility"
              type="text"
              value={facility}
              onChange={(e) => setFacility(e.target.value)}
              placeholder="e.g., Tata Memorial / Quest Labs"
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
              placeholder="e.g., Dr. Sharma"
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
            Paste Report Text / Discharge Notes{" "}
            <span className="font-normal text-slate-400">
              (optional if file attached)
            </span>
          </label>
          <textarea
            id="rec-pasted"
            rows={3}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste text from a patient portal, lab email, or WhatsApp note..."
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
          />
        </div>

        {/* Family Notes */}
        <div>
          <label
            htmlFor="rec-notes"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Your Context / Symptoms Around This Date (Optional)
          </label>
          <input
            id="rec-notes"
            type="text"
            value={caregiverNotes}
            onChange={(e) => setCaregiverNotes(e.target.value)}
            placeholder="e.g., Baba had mild fatigue 3 days before this blood draw"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
          />
        </div>

        {/* AI Processing & Privacy Mode */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            AI Analysis & Privacy Mode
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
                Prefers local MedGemma 2; uses Gemini 4 for scanned PDFs &{" "}
                <code className="text-[11px]">embedding-2</code> search.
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
                MedGemma 2 E4B on Mac. Nothing leaves your device.{" "}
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
                Best for multi-page PDFs & tables (<code>store: false</code>).{" "}
                {!geminiReady && (
                  <span className="font-medium text-amber-700">(Add key)</span>
                )}
              </span>
            </label>
          </div>
        </fieldset>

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
                Analyzing & Saving…
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" />
                Save & Analyze Record
              </>
            )}
          </button>
        </div>
      </form>
    </AccessibleDialog>
  );
}
