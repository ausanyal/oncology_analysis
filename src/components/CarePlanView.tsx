"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  PhoneCall,
  Pill,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Trash2,
  Utensils,
} from "lucide-react";
import type { CarePlanState } from "@/lib/types";

interface CarePlanViewProps {
  carePlan: CarePlanState;
  onUpdated: (next: CarePlanState) => void;
}

export function CarePlanView({ carePlan, onUpdated }: CarePlanViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [weightKg, setWeightKg] = useState("");
  const [weightDate, setWeightDate] = useState(today);
  const [appetiteNote, setAppetiteNote] = useState("");
  const [mouthComfort, setMouthComfort] = useState<
    "good" | "mild_soreness" | "painful"
  >("good");
  const [savingWeight, setSavingWeight] = useState(false);

  const [mtxDate, setMtxDate] = useState(today);
  const [mouthClear, setMouthClear] = useState(false);
  const [mtxNote, setMtxNote] = useState("");
  const [savingMtx, setSavingMtx] = useState(false);
  const [mtxError, setMtxError] = useState<string | null>(null);

  const isSelectedDateSunday =
    new Date(`${mtxDate}T12:00:00`).getDay() === 0;

  const latestWeight =
    carePlan.weightLog[carePlan.weightLog.length - 1] ?? null;

  const medName = carePlan.weeklyMedicationName || "Weekly Oral Medication";
  const medDay = carePlan.weeklyMedicationDay || "Sunday";

  const handleAddWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightKg.trim()) return;
    setSavingWeight(true);
    try {
      const res = await fetch("/api/care", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_weight",
          date: weightDate,
          weightKg: Number(weightKg),
          appetiteNote,
          mouthComfort,
        }),
      });
      const data = (await res.json()) as { carePlan?: CarePlanState };
      if (res.ok && data.carePlan) {
        onUpdated(data.carePlan);
        setWeightKg("");
        setAppetiteNote("");
      }
    } finally {
      setSavingWeight(false);
    }
  };

  const handleLogMtx = async (e: React.FormEvent) => {
    e.preventDefault();
    setMtxError(null);
    if (medDay.toLowerCase() === "sunday" && !isSelectedDateSunday) {
      setMtxError(
        `SAFETY CHECK: Selected date is not a Sunday. ${medName} is strictly ONCE WEEKLY on Sundays only.`
      );
      return;
    }
    if (!mouthClear) {
      setMtxError(
        "Please confirm mouth lining was checked clear of new/worsening ulcers before logging the weekly dose."
      );
      return;
    }
    setSavingMtx(true);
    try {
      const res = await fetch("/api/care", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_methotrexate",
          sundayDate: mtxDate,
          doseMg: 15,
          mouthCheckedClear: mouthClear,
          note: mtxNote,
        }),
      });
      const data = (await res.json()) as {
        carePlan?: CarePlanState;
        error?: string;
      };
      if (!res.ok) {
        setMtxError(data.error || "Could not log weekly dose.");
        return;
      }
      if (data.carePlan) {
        onUpdated(data.carePlan);
        setMouthClear(false);
        setMtxNote("");
      }
    } finally {
      setSavingMtx(false);
    }
  };

  const handleDeleteWeight = async (id: string) => {
    const res = await fetch("/api/care", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_weight", id }),
    });
    const data = (await res.json()) as { carePlan?: CarePlanState };
    if (res.ok && data.carePlan) onUpdated(data.carePlan);
  };

  return (
    <div className="space-y-6">
      {/* Top Status & Emergency Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/90 to-white p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-teal-800">
            <Sparkles className="h-4 w-4 text-teal-700" />
            <span>{carePlan.statusHeadline || "Active Treatment & Recovery Plan"}</span>
          </div>
          <h2 className="mt-1.5 font-serif text-2xl font-semibold text-slate-900">
            Active Maintenance &amp; Recovery Plan
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
            {carePlan.activeRegimenSummary}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {carePlan.uhid && (
              <span className="rounded-full bg-white px-3 py-1 font-mono font-medium text-slate-700 ring-1 ring-stone-200">
                UHID: {carePlan.uhid}
              </span>
            )}
            {(carePlan.regimenPills ?? []).map((pill, idx) => (
              <span
                key={idx}
                className="rounded-full bg-white px-3 py-1 font-medium text-teal-900 ring-1 ring-teal-200"
              >
                {pill}
              </span>
            ))}
          </div>
        </div>

        {/* Emergency Card */}
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-800">
            <PhoneCall className="h-4 w-4" />
            {carePlan.hospitalName || "Oncology Emergency"}
          </div>
          {carePlan.emergencyPhones.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2 font-mono text-sm font-bold text-rose-950">
              {carePlan.emergencyPhones.map((num) => (
                <a
                  key={num}
                  href={`tel:${num.replace(/\s+/g, "")}`}
                  className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  {num}
                </a>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] font-semibold text-rose-900">
            Call oncology emergency immediately for:
          </p>
          <ul className="mt-1 space-y-0.5 text-[11px] leading-snug text-rose-900/90">
            {(carePlan.emergencyRedFlags ?? []).map((flag, i) => (
              <li key={i}>• {flag}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Weekly Medication Guardrail + Weight Tracker */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Weekly Medication Safety Card */}
        <section className="rounded-2xl border-2 border-amber-300 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
                <ShieldAlert className="h-3.5 w-3.5" />
                Strictly Once Weekly — {medDay}s Only
              </span>
              <h3 className="mt-2 font-serif text-xl font-semibold text-slate-900">
                {medName} Safety Log
              </h3>
            </div>
            <Pill className="h-6 w-6 text-amber-700" />
          </div>

          <div className="mt-3 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950">
            {(carePlan.weeklySafetyNotes ?? []).map((note, idx) => (
              <p key={idx}>• {note}</p>
            ))}
          </div>

          <form onSubmit={handleLogMtx} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="mtx-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  {medDay} Dose Date
                </label>
                <input
                  id="mtx-date"
                  type="date"
                  value={mtxDate}
                  onChange={(e) => {
                    setMtxDate(e.target.value);
                    setMtxError(null);
                  }}
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                />
                {medDay.toLowerCase() === "sunday" && !isSelectedDateSunday && (
                  <p className="mt-1 text-[11px] font-medium text-amber-800">
                    Note: {mtxDate} is not a Sunday.
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="mtx-note"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Optional Note
                </label>
                <input
                  id="mtx-note"
                  type="text"
                  value={mtxNote}
                  onChange={(e) => setMtxNote(e.target.value)}
                  placeholder="e.g., Taken after lunch, felt fine"
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={mouthClear}
                onChange={(e) => setMouthClear(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-teal-700"
              />
              <span>
                Checked mouth lining today: no new painful ulcers, white
                patches, or sudden drop in eating/drinking.
              </span>
            </label>

            {mtxError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{mtxError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingMtx}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Log Weekly Dose
            </button>
          </form>

          {carePlan.methotrexateLog.length > 0 && (
            <div className="mt-4 border-t border-stone-200 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Recent Weekly Doses Logged
              </p>
              <ul className="mt-2 space-y-1.5">
                {carePlan.methotrexateLog.slice(0, 5).map((log) => (
                  <li
                    key={log.id}
                    className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs"
                  >
                    <span>
                      <strong className="font-mono text-slate-900">
                        {log.sundayDate}
                      </strong>{" "}
                      • {log.doseMg} mg
                      {log.note ? ` — ${log.note}` : ""}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700">
                      Mouth checked ✓
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Weight & Nutrition Recovery Tracker */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                <Scale className="h-3.5 w-3.5" />
                Physical Reserve &amp; Recovery
              </span>
              <h3 className="mt-2 font-serif text-xl font-semibold text-slate-900">
                Weight &amp; Soft-Food Recovery Log
              </h3>
            </div>
            {latestWeight && (
              <div className="shrink-0 text-right">
                <p className="font-mono text-2xl font-bold text-teal-800">
                  {latestWeight.weightKg} kg
                </p>
                <p className="whitespace-nowrap font-mono text-[11px] text-slate-500">
                  as of {latestWeight.date}
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 space-y-1.5">
            {carePlan.weightLog.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 p-3 text-xs text-slate-500">
                No weight entries logged yet. Add a reading below to start tracking.
              </p>
            ) : (
              carePlan.weightLog.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/70 px-3.5 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                      <Calendar className="h-3 w-3" />
                      {entry.date}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {entry.weightKg} kg
                    </span>
                    {entry.appetiteNote && (
                      <span className="text-slate-600">— {entry.appetiteNote}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteWeight(entry.id)}
                    aria-label={`Delete weight entry ${entry.date}`}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddWeight}
            className="mt-4 space-y-3 border-t border-stone-200 pt-4"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="wt-val"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Weight (kg) *
                </label>
                <input
                  id="wt-val"
                  type="number"
                  step="0.1"
                  min="25"
                  max="150"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="e.g., 40.8"
                  className="baba-input w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="wt-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Date
                </label>
                <input
                  id="wt-date"
                  type="date"
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="wt-mouth"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Mouth Comfort
                </label>
                <select
                  id="wt-mouth"
                  value={mouthComfort}
                  onChange={(e) =>
                    setMouthComfort(
                      e.target.value as "good" | "mild_soreness" | "painful"
                    )
                  }
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="good">Comfortable / Eating well</option>
                  <option value="mild_soreness">Mild soreness</option>
                  <option value="painful">Painful ulcers (call clinic)</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={appetiteNote}
                onChange={(e) => setAppetiteNote(e.target.value)}
                placeholder="Appetite / soft food note (e.g., khichdi + nutrition shake)"
                className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-slate-900"
              />
              <button
                type="submit"
                disabled={savingWeight || !weightKg.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Log
              </button>
            </div>
          </form>

          {(carePlan.nutritionReminders ?? []).length > 0 && (
            <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Utensils className="h-3.5 w-3.5 text-teal-700" />
                Daily Nutrition &amp; Comfort Reminders
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-slate-600">
                {(carePlan.nutritionReminders ?? []).map((tip, idx) => (
                  <li key={idx}>• {tip}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
