"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  Download,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  MEMORY_CATEGORY_LABELS,
  type MemoryArtifact,
  type MemoryCategory,
} from "@/lib/types";

interface CareMemoryViewProps {
  patientName: string;
  memories: MemoryArtifact[];
  gcsBucket: string | null;
  onMemoriesUpdated: (next: MemoryArtifact[], toastMsg?: string) => void;
}

export function CareMemoryView({
  patientName,
  memories,
  gcsBucket,
  onMemoriesUpdated,
}: CareMemoryViewProps) {
  const [filter, setFilter] = useState<MemoryCategory | "all">("all");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<MemoryCategory>("clinical_decision");
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);
  const [curating, setCurating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleMemories = useMemo(() => {
    if (filter === "all") return memories;
    return memories.filter((m) => m.category === filter);
  }, [memories, filter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add",
          title: title.trim(),
          content: content.trim(),
          category,
          pinned,
        }),
      });
      const data = (await res.json()) as {
        memories?: MemoryArtifact[];
        error?: string;
      };
      if (!res.ok || !data.memories) {
        throw new Error(data.error || "Could not save memory.");
      }
      setTitle("");
      setContent("");
      onMemoriesUpdated(data.memories, "Saved to curated Care Memory.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save memory.");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: MemoryArtifact) => {
    const res = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        id: item.id,
        pinned: !item.pinned,
      }),
    });
    const data = (await res.json()) as { memories?: MemoryArtifact[] };
    if (res.ok && data.memories) {
      onMemoriesUpdated(data.memories);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id }),
    });
    const data = (await res.json()) as { memories?: MemoryArtifact[] };
    if (res.ok && data.memories) {
      onMemoriesUpdated(data.memories, "Removed memory artifact.");
    }
  };

  const handleCurate = async () => {
    setCurating(true);
    setError(null);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "curate" }),
      });
      const data = (await res.json()) as {
        addedCount?: number;
        memories?: MemoryArtifact[];
        error?: string;
      };
      if (!res.ok || !data.memories) {
        throw new Error(data.error || "Memory curation failed.");
      }
      const count = data.addedCount ?? 0;
      onMemoriesUpdated(
        data.memories,
        count > 0
          ? `Curated ${count} new personalized memory artifact${count === 1 ? "" : "s"} into care-memory.md.`
          : "Care Memory is already up to date with your latest chats and reports."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Curation failed.");
    } finally {
      setCurating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-white p-5 shadow-xs">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800">
            <BookMarked className="h-4 w-4 text-teal-700" />
            Living Memory Artifact •{" "}
            <code className="font-mono text-[11px] normal-case">
              {gcsBucket
                ? `gs://${gcsBucket}/memory/care-memory.md`
                : "data/memory/care-memory.md"}
            </code>
          </span>
          <h2 className="mt-1.5 font-serif text-2xl font-semibold text-slate-900">
            Personalized Care Memory for {patientName}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Neon Copilot automatically learns durable preferences, confirmed
            doctor instructions, symptom triggers, and medication guardrails
            from your chats. Every saved memory is injected into future
            conversations—and <strong>pinned memories</strong> also personalize
            new PDF analyses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={curating}
            onClick={handleCurate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
          >
            {curating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Curating from Chats &amp; Reports…
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Curate from Chats &amp; Reports
              </>
            )}
          </button>

          <a
            href="/api/memory?format=md"
            download="care-memory.md"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download care-memory.md
          </a>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Add Manual Memory Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3"
      >
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Add a Memory / Preference Manually
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short title (e.g., Confirmed Folic Acid schedule, Favorite soft foods)"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
            />
          </div>
          <div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              {Object.entries(MEMORY_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <textarea
          rows={2}
          required
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="What should Neon always remember? (e.g., Oncologist confirmed take Folic Acid Mon–Sat, skip Sunday; prefers warm moong dal khichdi and chocolate nutrition shakes)"
          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/20"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-4 w-4 accent-teal-700"
            />
            Pin this memory (always prioritized in Neon Copilot and new PDF
            uploads)
          </label>
          <button
            type="submit"
            disabled={saving || !title.trim() || !content.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Memory
          </button>
        </div>
      </form>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            filter === "all"
              ? "bg-teal-700 text-white"
              : "border border-stone-200 bg-white text-slate-600 hover:bg-stone-50"
          }`}
        >
          All Memories ({memories.length})
        </button>
        {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((cat) => {
          const count = memories.filter((m) => m.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                filter === cat
                  ? "bg-teal-700 text-white"
                  : "border border-stone-200 bg-white text-slate-600 hover:bg-stone-50"
              }`}
            >
              {MEMORY_CATEGORY_LABELS[cat]} ({count})
            </button>
          );
        })}
      </div>

      {/* Memory Cards */}
      {visibleMemories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <BookMarked className="mx-auto h-8 w-8 text-teal-700/50" />
          <p className="mt-3 font-serif text-lg font-semibold text-slate-900">
            No curated memories in this category yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            Chat naturally with <strong>Neon Copilot</strong> (Auto-Learn is on
            by default), click <strong>Curate from Chats &amp; Reports</strong>{" "}
            above, or add a key doctor instruction manually.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {visibleMemories.map((item) => (
            <div
              key={item.id}
              className={`flex flex-col justify-between rounded-2xl border p-4 shadow-xs ${
                item.pinned
                  ? "border-teal-300 bg-teal-50/30"
                  : "border-stone-200 bg-white"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-teal-800 ring-1 ring-teal-200">
                      {MEMORY_CATEGORY_LABELS[item.category]}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 font-medium text-slate-500">
                      {item.source === "chat_learned"
                        ? "Learned from chat"
                        : item.source === "curated_synthesis"
                          ? "AI curated"
                          : "Added manually"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item)}
                      title={item.pinned ? "Unpin memory" : "Pin memory"}
                      className={`rounded-md p-1 transition ${
                        item.pinned
                          ? "bg-teal-100 text-teal-800 hover:bg-teal-200"
                          : "text-slate-400 hover:bg-stone-100 hover:text-slate-700"
                      }`}
                    >
                      {item.pinned ? (
                        <Pin className="h-3.5 w-3.5" />
                      ) : (
                        <PinOff className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="Delete memory"
                      className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <h4 className="mt-2 font-serif text-base font-semibold text-slate-900">
                  {item.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {item.content}
                </p>
              </div>

              <p className="mt-3 border-t border-stone-100 pt-2 font-mono text-[10px] text-slate-400">
                Updated {item.updatedAt.slice(0, 10)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
