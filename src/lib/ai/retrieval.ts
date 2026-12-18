import type {
  CarePlanState,
  DatabaseState,
  MedicalRecord,
  TrendSynthesis,
  TrendTrack,
} from "../types";
import { normalizeMarker } from "../lab-normalize";
import { embedQueryWithGemini } from "./gemini";

export interface RankedRecord {
  record: MedicalRecord;
  score: number;
  matchType: "semantic+keyword" | "semantic" | "keyword" | "recency";
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.\-/]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function buildSearchableCorpus(rec: MedicalRecord): string {
  const labs = rec.analysis.labValues
    .map((l) => `${l.name} ${l.value} ${l.unit ?? ""} ${l.status} ${l.note ?? ""}`)
    .join(" ");
  const findings = rec.analysis.keyFindings.join(" ");
  const glossary = rec.analysis.glossary
    .map((g) => `${g.term} ${g.explanation}`)
    .join(" ");
  return [
    rec.title,
    rec.category,
    rec.reportDate,
    rec.facility ?? "",
    rec.doctorName ?? "",
    rec.caregiverNotes ?? "",
    rec.analysis.plainSummary,
    findings,
    labs,
    glossary,
    rec.rawText,
  ]
    .join(" ")
    .toLowerCase();
}

function keywordScore(queryTokens: string[], corpus: string): number {
  if (queryTokens.length === 0) return 0;
  let hits = 0;
  let exactPhraseBonus = 0;
  for (const token of queryTokens) {
    if (corpus.includes(token)) {
      hits += 1;
      // Slight extra weight for numeric/medical tokens
      if (/\d/.test(token) || token.length >= 5) {
        hits += 0.35;
      }
    }
  }
  const joined = queryTokens.join(" ");
  if (joined.length >= 4 && corpus.includes(joined)) {
    exactPhraseBonus = 0.25;
  }
  return Math.min(1, hits / Math.max(1, queryTokens.length * 1.15) + exactPhraseBonus);
}

/**
 * Hybrid retrieval combining `gemini-embedding-2` cosine similarity with local lexical matching.
 * Works seamlessly even 100% offline or when records haven't been embedded yet.
 */
export async function rankRecordsForQuery(params: {
  query: string;
  records: MedicalRecord[];
  apiKey?: string | null;
  useSemantic?: boolean;
  topK?: number;
}): Promise<RankedRecord[]> {
  const { query, records, apiKey, useSemantic = true, topK = 5 } = params;
  if (records.length === 0) return [];

  const trimmed = query.trim();
  if (!trimmed) {
    return records.slice(0, topK).map((record, i) => ({
      record,
      score: Math.max(0.1, 1 - i * 0.1),
      matchType: "recency",
    }));
  }

  let queryEmbedding: number[] | undefined;
  const anyEmbedded = records.some((r) => Array.isArray(r.embedding) && r.embedding.length > 0);
  if (useSemantic && apiKey && anyEmbedded) {
    try {
      queryEmbedding = await embedQueryWithGemini({ apiKey, query: trimmed });
    } catch (err) {
      console.warn("Query embedding fallback to lexical search:", err);
    }
  }

  const queryTokens = tokenize(trimmed);
  const wantsBroadSummary =
    /\b(all|summary|summarize|overview|timeline|trend|trends|compare|visit|appointment|everything|history)\b/i.test(
      trimmed
    );

  const scored: RankedRecord[] = records.map((record, idx) => {
    const corpus = buildSearchableCorpus(record);
    const lex = keywordScore(queryTokens, corpus);
    let sem = 0;
    let hasSem = false;

    if (queryEmbedding && record.embedding && record.embedding.length === queryEmbedding.length) {
      sem = Math.max(0, cosineSimilarity(queryEmbedding, record.embedding));
      hasSem = true;
    }

    // Small recency boost (records are sorted newest-first)
    const recencyBoost = Math.max(0, 0.08 - idx * 0.01);

    let score: number;
    let matchType: RankedRecord["matchType"];
    if (hasSem && lex > 0) {
      score = sem * 0.65 + lex * 0.35 + recencyBoost;
      matchType = "semantic+keyword";
    } else if (hasSem) {
      score = sem + recencyBoost;
      matchType = "semantic";
    } else if (lex > 0) {
      score = lex + recencyBoost;
      matchType = "keyword";
    } else {
      score = wantsBroadSummary ? 0.25 + recencyBoost : recencyBoost;
      matchType = "recency";
    }

    return { record, score: Number(score.toFixed(4)), matchType };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, wantsBroadSummary ? Math.max(topK, 8) : topK);
}

export function buildFullChartContext(params: {
  db: DatabaseState;
  rankedRecords: RankedRecord[];
  scopedRecordId?: string;
}): { contextText: string; contextSummary: string } {
  const { db, rankedRecords, scopedRecordId } = params;
  const sections: string[] = [];

  // 1. Patient Profile & Active Care Plan (always included for complete clinical awareness)
  const cp: CarePlanState | undefined = db.carePlan;
  const profileLines = [
    `=== PATIENT PROFILE & ACTIVE CARE PLAN ===`,
    `Patient: ${db.settings.patientName}`,
    db.settings.oncologistName
      ? `Primary Oncologist: ${db.settings.oncologistName}`
      : "",
    db.settings.diagnosisContext
      ? `Clinical Context: ${db.settings.diagnosisContext}`
      : "",
    db.settings.nextAppointmentDate
      ? `Next Scheduled Appointment: ${db.settings.nextAppointmentDate}`
      : "",
    cp?.hospitalName ? `Hospital: ${cp.hospitalName}` : "",
    cp?.activeRegimenSummary
      ? `Active Maintenance Summary: ${cp.activeRegimenSummary}`
      : "",
    cp?.regimenPills?.length
      ? `Active Regimen Status: ${cp.regimenPills.join(" | ")}`
      : "",
    cp?.weightLog?.length
      ? `Weight Trajectory (chronological): ${cp.weightLog
          .map(
            (w) =>
              `${w.date}: ${w.weightKg} kg${
                w.appetiteNote ? ` (${w.appetiteNote})` : ""
              }`
          )
          .join(" -> ")}`
      : "",
    cp?.methotrexateLog?.length
      ? `Weekly Oral Medication Log: ${cp.methotrexateLog
          .slice(0, 8)
          .map(
            (m) =>
              `${m.sundayDate}: ${m.doseMg} mg (mouthClear=${m.mouthCheckedClear}${
                m.note ? `, ${m.note}` : ""
              })`
          )
          .join(" | ")}`
      : "",
  ].filter(Boolean);
  sections.push(profileLines.join("\n"));

  // 1b. Curated Care Memory Artifacts (pinned first — learned from discussions & family notes)
  const memories = [...(db.memoryArtifacts ?? [])].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  if (memories.length > 0) {
    const memLines = [
      `=== CURATED PERSONALIZED CARE MEMORY (${memories.length} LEARNED ARTIFACTS) ===`,
      ...memories.map(
        (m) =>
          `- ${m.pinned ? "[PINNED] " : ""}[${m.category}] ${m.title}: ${m.content}`
      ),
    ];
    sections.push(memLines.join("\n"));
  }

  // 2. Master Longitudinal Lab & Measurement Matrix across ALL uploaded records
  const allChronological = [...db.records].sort((a, b) =>
    a.reportDate.localeCompare(b.reportDate)
  );
  const markerHistory = new Map<string, string[]>();
  for (const rec of allChronological) {
    for (const lab of rec.analysis.labValues) {
      const canonical = normalizeMarker(lab.name);
      const list = markerHistory.get(canonical.label) ?? [];
      list.push(
        `${rec.reportDate}: ${lab.value}${lab.unit ? ` ${lab.unit}` : ""} [${lab.status}${
          lab.referenceRange ? `, ref ${lab.referenceRange}` : ""
        }]`
      );
      markerHistory.set(canonical.label, list);
    }
  }
  if (markerHistory.size > 0) {
    const matrixLines = [
      `=== MASTER LONGITUDINAL LAB & MEASUREMENT MATRIX (ALL UPLOADED REPORTS) ===`,
    ];
    for (const [label, entries] of markerHistory.entries()) {
      matrixLines.push(`- ${label}: ${entries.join("  ->  ")}`);
    }
    sections.push(matrixLines.join("\n"));
  }

  // 3. Cached Longitudinal Trend Syntheses (Blood, PET-CT, Discharge artifacts)
  const trends = db.trendsCache ?? {};
  const trendEntries = (
    ["lab_report", "imaging", "visit_summary"] as TrendTrack[]
  )
    .map((k) => [k, trends[k]] as [TrendTrack, TrendSynthesis | undefined])
    .filter((pair): pair is [TrendTrack, TrendSynthesis] => Boolean(pair[1]));

  if (trendEntries.length > 0) {
    const trendLines = [`=== SAVED LONGITUDINAL TREND ARTIFACTS ===`];
    for (const [track, syn] of trendEntries) {
      trendLines.push(
        `[${track} trend, ${syn.recordIds.length} reports]: ${syn.overallTrajectory}`
      );
      if (syn.keyShifts.length > 0) {
        trendLines.push(`  Key Shifts: ${syn.keyShifts.join("; ")}`);
      }
      if (syn.watchOuts.length > 0) {
        trendLines.push(`  Watch-Outs: ${syn.watchOuts.join("; ")}`);
      }
    }
    sections.push(trendLines.join("\n"));
  }

  // 4. Complete Structured Index of EVERY Uploaded Document (zero blind spots in 1M-token Neon)
  if (allChronological.length > 0 && !scopedRecordId) {
    const allIndexLines = [
      `=== COMPLETE CHART INDEX (${allChronological.length} UPLOADED DOCUMENTS) ===`,
    ];
    for (const rec of allChronological) {
      allIndexLines.push(
        `• [${rec.reportDate}] ${rec.title} (${rec.category}${
          rec.facility ? `, ${rec.facility}` : ""
        }): ${rec.analysis.plainSummary}`
      );
      if (rec.analysis.urgencyNote) {
        allIndexLines.push(`  ! Alert: ${rec.analysis.urgencyNote}`);
      }
      if (rec.caregiverNotes) {
        allIndexLines.push(`  Family Note: ${rec.caregiverNotes}`);
      }
    }
    sections.push(allIndexLines.join("\n"));
  }

  // 5. Deep Verbatim Evidence for Top Semantically Matched Records (`gemini-embedding-2` + keyword)
  const deepRecords = rankedRecords.slice(0, scopedRecordId ? 1 : 8);
  if (deepRecords.length > 0) {
    const evidenceBlocks = deepRecords.map(({ record }) => {
      const findings = record.analysis.keyFindings
        .map((f) => `  - ${f}`)
        .join("\n");
      const labs = record.analysis.labValues
        .map(
          (l) =>
            `  - ${l.name}: ${l.value}${l.unit ? ` ${l.unit}` : ""} (Ref: ${
              l.referenceRange || "N/A"
            }, Status: ${l.status}${l.note ? `, ${l.note}` : ""})`
        )
        .join("\n");
      return [
        `--- DEEP RECORD: ${record.title} | Date: ${record.reportDate} | Category: ${record.category} ---`,
        record.facility ? `Facility: ${record.facility}` : "",
        record.doctorName ? `Doctor: ${record.doctorName}` : "",
        findings ? `Key Findings:\n${findings}` : "",
        labs ? `Extracted Values:\n${labs}` : "",
        record.rawText
          ? `Full Extracted Source Text:\n${record.rawText.slice(0, 8000)}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    });
    sections.push(
      `=== DEEP SOURCE EVIDENCE (TOP SEMANTICALLY MATCHED RECORDS) ===\n${evidenceBlocks.join(
        "\n\n"
      )}`
    );
  }

  const summaryParts = [
    scopedRecordId
      ? "Focused Single Report + Care Profile"
      : `Full Chart (${allChronological.length} reports)`,
    memories.length > 0 ? `${memories.length} care memories` : "",
    markerHistory.size > 0 ? `${markerHistory.size} tracked markers` : "",
    trendEntries.length > 0 ? `${trendEntries.length} trend artifact(s)` : "",
    cp?.weightLog?.length ? "Weight & Care Plan" : "",
  ].filter(Boolean);

  return {
    contextText: sections.join("\n\n"),
    contextSummary: summaryParts.join(" • "),
  };
}

export function buildGroundedContext(ranked: RankedRecord[]): string {
  if (ranked.length === 0) {
    return "No medical records have been uploaded yet.";
  }

  return ranked
    .map(({ record }) => {
      const labs =
        record.analysis.labValues.length > 0
          ? `Lab Values:\n${record.analysis.labValues
              .map(
                (l) =>
                  `  - ${l.name}: ${l.value}${l.unit ? ` ${l.unit}` : ""} (Ref: ${
                    l.referenceRange || "N/A"
                  }, Status: ${l.status}${l.note ? `, Note: ${l.note}` : ""})`
              )
              .join("\n")}`
          : "";

      const findings =
        record.analysis.keyFindings.length > 0
          ? `Key Findings:\n${record.analysis.keyFindings.map((f) => `  - ${f}`).join("\n")}`
          : "";

      const rawExcerpt = record.rawText
        ? `Source Text Excerpt:\n${record.rawText.slice(0, 2200)}`
        : "";

      return [
        `=== RECORD: ${record.title} | Date: ${record.reportDate} | Category: ${record.category} ===`,
        record.facility ? `Facility: ${record.facility}` : "",
        record.doctorName ? `Doctor: ${record.doctorName}` : "",
        `Summary: ${record.analysis.plainSummary}`,
        findings,
        labs,
        record.caregiverNotes ? `Family Notes: ${record.caregiverNotes}` : "",
        rawExcerpt,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}
