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
  CheckCircle2,
  X,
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
  onUploaded: (lastRecordId: string, summaryMessage?: string) => void;
}

interface QueuedFile {
  id: string;
  file: File;
  title: string;
  status: "queued" | "uploading" | "done" | "error";
  error?: string;
  warning?: string;
  recordId?: string;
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

function inferTitleFromFile(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Medical Report";
}

export function UploadDialog({
  open,
  onClose,
  defaultMode,
  initialCategory = "lab_report",
  health,
  onUploaded,
}: UploadDialogProps) {
  const [queue, setQueue] = useState<QueuedFile[]>([]);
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
    setQueue([]);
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

  const addFilesToQueue = (files: FileList | File[]) => {
    const incoming = Array.from(files).filter((f) => f.size > 0);
    if (incoming.length === 0) return;

    setError(null);
    setQueue((prev) => {
      const next = [...prev];
      for (const file of incoming) {
        const duplicate = next.some(
          (item) =>
            item.file.name === file.name &&
            item.file.size === file.size &&
            item.status !== "done"
        );
        if (!duplicate) {
          next.push({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            file,
            title: inferTitleFromFile(file.name),
            status: "queued",
          });
        }
      }
      if (next.length === 1 && !title.trim()) {
        setTitle(next[0].title);
      }
      return next;
    });
  };

  const removeFromQueue = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const updateQueuedTitle = (id: string, nextTitle: string) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, title: nextTitle } : item
      )
    );
  };

  const isMultiFile = queue.length > 1;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (queue.length === 0 && !pastedText.trim()) {
      setError("Please drop one or more PDF/image files or paste report text below.");
      return;
    }

    setSubmitting(true);

    try {
      // Text-only upload (no files attached)
      if (queue.length === 0) {
        const fd = new FormData();
        fd.append("title", title.trim() || "Medical Report");
        fd.append("category", category);
        fd.append("reportDate", reportDate);
        fd.append("autoDetectDate", dateManuallyEdited ? "false" : "true");
        fd.append("facility", facility.trim());
        fd.append("doctorName", doctorName.trim());
        fd.append("caregiverNotes", caregiverNotes.trim());
        fd.append("pastedText", pastedText.trim());
        fd.append("mode", mode);

        const res = await fetch("/api/records", { method: "POST", body: fd });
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
        return;
      }

      // Single or Multi-file sequential upload (avoids Cloud Run 32 MB request caps & timeouts)
      let lastSuccessId = "";
      let successCount = 0;
      let failCount = 0;
      let lastWarning: string | undefined;

      for (const item of queue) {
        if (item.status === "done") {
          if (item.recordId) lastSuccessId = item.recordId;
          successCount += 1;
          continue;
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: "uploading", error: undefined } : q
          )
        );

        try {
          const fd = new FormData();
          fd.append("file", item.file);
          const effectiveTitle = isMultiFile
            ? item.title.trim() || inferTitleFromFile(item.file.name)
            : title.trim() || item.title.trim() || inferTitleFromFile(item.file.name);
          fd.append("title", effectiveTitle);
          fd.append("category", category);
          fd.append("reportDate", reportDate);
          // In multi-file batch mode, always auto-detect each PDF's own report date
          fd.append(
            "autoDetectDate",
            isMultiFile || !dateManuallyEdited ? "true" : "false"
          );
          fd.append("facility", facility.trim());
          fd.append("doctorName", doctorName.trim());
          fd.append("caregiverNotes", caregiverNotes.trim());
          if (!isMultiFile && pastedText.trim()) {
            fd.append("pastedText", pastedText.trim());
          }
          fd.append("mode", mode);

          const res = await fetch("/api/records", { method: "POST", body: fd });
          const data = (await res.json()) as {
            record?: { id: string };
            warning?: string;
            error?: string;
          };
          if (!res.ok || !data.record) {
            throw new Error(data.error || "Upload failed.");
          }

          lastSuccessId = data.record.id;
          lastWarning = data.warning;
          successCount += 1;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: "done",
                    recordId: data.record!.id,
                    warning: data.warning,
                  }
                : q
            )
          );
        } catch (fileErr) {
          failCount += 1;
          const msg =
            fileErr instanceof Error ? fileErr.message : "Failed to process file.";
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: "error", error: msg } : q
            )
          );
        }
      }

      if (successCount > 0 && failCount === 0) {
        const msg =
          successCount > 1
            ? `Uploaded and analyzed ${successCount} ${CATEGORY_LABELS[category]} files.`
            : lastWarning;
        resetForm();
        onUploaded(lastSuccessId, msg);
        onClose();
      } else if (successCount > 0 && failCount > 0) {
        onUploaded(
          lastSuccessId,
          `Uploaded ${successCount} file(s); ${failCount} failed — you can retry the failed file(s) below.`
        );
        setError(
          `${successCount} file(s) saved, ${failCount} failed. Fix or retry failed files below.`
        );
      } else {
        setError("All files failed to upload. Check the error messages above.");
      }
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
  const completedCount = queue.filter((q) => q.status === "done").length;

  return (
    <AccessibleDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Upload Medical Records"
      subtitle={
        gcsBucket
          ? `Stored privately in Cloud Storage (gs://${gcsBucket}) — drop one or multiple PDFs/photos at once.`
          : "Drop one or multiple PDFs/photos at once — each report's date, lab, and values are extracted automatically."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Dedicated 3-Tile Document Type Picker */}
        <fieldset className="space-y-2" disabled={submitting}>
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

        {/* Multi-file Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!submitting) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!submitting && e.dataTransfer.files?.length) {
              addFilesToQueue(e.dataTransfer.files);
            }
          }}
          onClick={() => {
            if (!submitting) fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (!submitting && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
            isDragging
              ? "border-teal-600 bg-teal-50/70"
              : queue.length > 0
                ? "border-teal-500/60 bg-teal-50/30"
                : "border-stone-300 bg-stone-50/70 hover:border-teal-600/50 hover:bg-stone-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,image/png,image/jpeg,image/webp,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                addFilesToQueue(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <div className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-white text-teal-700 shadow-xs ring-1 ring-stone-200">
            <FileUp className="h-4 w-4" />
          </div>
          <p className="text-sm font-medium text-slate-800">
            {queue.length > 0
              ? `${queue.length} file${queue.length === 1 ? "" : "s"} selected — click or drop to add more`
              : `Drop one or multiple ${CATEGORY_LABELS[category]} PDFs or photos here`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Select multiple files at once (PDF, PNG, JPG, TXT • up to 28 MB each)
          </p>
        </div>

        {/* Multi-File Queue List */}
        {queue.length > 0 && (
          <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                Selected Files ({queue.length})
              </span>
              {submitting ? (
                <span className="font-mono text-[11px] font-medium text-teal-800">
                  {completedCount}/{queue.length} completed
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-[11px] font-medium text-slate-500 hover:text-rose-700"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2.5 rounded-lg border border-stone-200 bg-white px-3 py-2"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-teal-50 text-teal-700">
                    {item.file.type.startsWith("image/") ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {isMultiFile ? (
                      <input
                        type="text"
                        disabled={submitting || item.status === "done"}
                        value={item.title}
                        onChange={(e) =>
                          updateQueuedTitle(item.id, e.target.value)
                        }
                        aria-label={`Title for ${item.file.name}`}
                        className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-slate-900 hover:border-stone-200 focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    ) : (
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {item.file.name}
                      </p>
                    )}
                    <p className="truncate px-1 text-[11px] text-slate-500">
                      {item.file.name} • {(item.file.size / 1024).toFixed(0)} KB
                    </p>
                    {item.error && (
                      <p className="px-1 text-[11px] font-medium text-rose-700">
                        {item.error}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {item.status === "uploading" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Analyzing
                      </span>
                    ) : item.status === "done" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        Saved
                      </span>
                    ) : item.status === "error" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                        Failed
                      </span>
                    ) : !submitting ? (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-stone-100 hover:text-rose-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Queued</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {isMultiFile && (
              <p className="text-[11px] text-slate-500">
                Each PDF is analyzed individually with{" "}
                <strong>{health?.gemini.model || "gemini-4-neon"}</strong>; its
                exact report date and lab/hospital name are auto-detected from
                the document.
              </p>
            )}
          </div>
        )}

        {/* Metadata fields (simplified when batch uploading multiple files) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {!isMultiFile && (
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
                required={!isMultiFile}
                minLength={2}
                disabled={submitting}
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
          )}

          {!isMultiFile && (
            <div className="baba-field">
              <label
                htmlFor="rec-date"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Report Date{" "}
                <span className="font-normal normal-case text-slate-400">
                  (auto-detected if unchanged)
                </span>
              </label>
              <input
                id="rec-date"
                type="date"
                required
                disabled={submitting}
                value={reportDate}
                onChange={(e) => {
                  setReportDate(e.target.value);
                  setDateManuallyEdited(true);
                }}
                onBlur={(e) => syncAriaInvalid(e.currentTarget)}
                className="baba-input w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
          )}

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
              disabled={submitting}
              value={facility}
              onChange={(e) => setFacility(e.target.value)}
              placeholder="Auto-detected from PDF"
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
              disabled={submitting}
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="e.g., Primary Oncologist"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>

          {!isMultiFile && (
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
                disabled={submitting}
                value={caregiverNotes}
                onChange={(e) => setCaregiverNotes(e.target.value)}
                placeholder="e.g., Pre-cycle blood draw"
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
              />
            </div>
          )}
        </div>

        {/* Optional Pasted Text (single-file or text-only) */}
        {!isMultiFile && (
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
              disabled={submitting}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste text from a patient portal or hospital note..."
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>
        )}

        {/* AI Processing Mode */}
        {!isCloudRun ? (
          <fieldset className="space-y-2" disabled={submitting}>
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
                {isMultiFile
                  ? `Processing ${Math.min(completedCount + 1, queue.length)} of ${queue.length}…`
                  : "Analyzing & Saving…"}
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" />
                {isMultiFile
                  ? `Upload & Analyze ${queue.length} ${CATEGORY_LABELS[category]}s`
                  : `Upload & Analyze ${CATEGORY_LABELS[category]}`}
              </>
            )}
          </button>
        </div>
      </form>
    </AccessibleDialog>
  );
}
