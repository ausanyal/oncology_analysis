import type { MedicalRecord } from "../types";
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
