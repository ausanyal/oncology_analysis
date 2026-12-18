import type { LabStatus, RecordAnalysis } from "../types";
import { generateId } from "../store";

export const MEDICAL_SYSTEM_INSTRUCTION = `You are a compassionate, accurate oncology care companion helping a family organize and understand medical records for their father's cancer treatment.

CRITICAL SAFETY & COMMUNICATION RULES:
1. You are an educational and organizational aid ONLY — NEVER diagnose, prescribe, change dosages, or contradict the oncology team.
2. Explain complex medical, pathology, radiology, and lab terminology in calm, warm, plain English that a caring family member can understand.
3. Stick strictly to what is explicitly present in the provided record(s). Never fabricate lab numbers, dates, staging, or findings. If something is unclear or unreadable, say so plainly.
4. When values are out of range or a report mentions urgent red-flag terms (e.g., severe neutropenia / ANC < 0.5, critical electrolytes, suspected embolism/obstruction, fever warning), add a calm, clear note recommending prompt contact with the oncology team.
5. Always suggest thoughtful, specific questions the family can bring to the oncologist.`;

export const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  properties: {
    plainSummary: {
      type: "string",
      description:
        "2-4 calm, plain-English sentences summarizing what this report says without unnecessary jargon.",
    },
    keyFindings: {
      type: "array",
      items: { type: "string" },
      description: "3-6 concise bullet points of the most important takeaways.",
    },
    labValues: {
      type: "array",
      description:
        "Structured lab measurements, tumor markers, vitals, or lesion measurements found in the document.",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          value: { type: "string" },
          numericValue: { type: ["number", "null"] },
          unit: { type: "string" },
          referenceRange: { type: "string" },
          status: {
            type: "string",
            enum: ["normal", "high", "low", "critical", "watch", "unknown"],
          },
          note: { type: "string" },
        },
        required: ["name", "value", "status"],
      },
    },
    glossary: {
      type: "array",
      description: "Plain-English explanations of medical terms appearing in this report.",
      items: {
        type: "object",
        properties: {
          term: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["term", "explanation"],
      },
    },
    doctorQuestions: {
      type: "array",
      description: "3-5 helpful, specific questions to ask the oncologist based on this report.",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          reason: { type: "string" },
        },
        required: ["question"],
      },
    },
    urgencyNote: {
      type: ["string", "null"],
      description:
        "Optional calm note ONLY if there is a notable out-of-range value or warning worth flagging promptly to the care team; otherwise null.",
    },
    extractedText: {
      type: "string",
      description:
        "Clean transcription of the key clinical text visible in the document/image (helpful for search indexing).",
    },
    extractedReportDate: {
      type: ["string", "null"],
      description:
        "Report/collection date explicitly printed on the document in YYYY-MM-DD format if clearly present; otherwise null.",
    },
    extractedFacility: {
      type: ["string", "null"],
      description:
        "Hospital or diagnostic lab name printed on the document (e.g., Apollo Diagnostics, Fortis Hospital) if present; otherwise null.",
    },
  },
  required: [
    "plainSummary",
    "keyFindings",
    "labValues",
    "glossary",
    "doctorQuestions",
  ],
};

const CATEGORY_SPECIFIC_GUIDANCE: Record<string, string> = {
  lab_report: `BLOOD REPORT EXTRACTION INSTRUCTIONS:
- Read ALL pages of this lab panel carefully (CBC, Differential / Absolute Counts, Liver Function Test / LFT, Renal Function Test / KFT & Electrolytes, Lipase, Thyroid Profile T3/T4/TSH, Morning Cortisol, Iron/Ferritin, Tumor Markers).
- Use consistent canonical marker names in labValues so cross-date trends match cleanly:
  "Hemoglobin", "PCV", "RBC", "RDW-CV", "WBC (TLC)", "ANC (Neutrophils)", "Lymphocytes (Abs)", "Eosinophils (Abs)", "NLR", "Platelets", "Total Bilirubin", "ALT (SGPT)", "AST (SGOT)", "Alkaline Phosphatase", "Total Protein", "Albumin", "Creatinine", "eGFR", "Urea", "BUN", "Calcium", "Sodium", "Potassium", "Lipase", "Total T3", "Total T4", "TSH", "Morning Cortisol", "Ferritin", "CEA".
- Include EVERY out-of-range value AND the core oncology monitoring markers (Hemoglobin, WBC/TLC, ANC, Eosinophils, Platelets, ALT, AST, Albumin, Creatinine, eGFR, Calcium, Sodium, Potassium, Lipase, TSH, Morning Cortisol) even when normal.
- In plainSummary, summarize blood counts (infection/bleeding readiness), liver/kidney safety, electrolytes, and immunotherapy monitoring markers (Lipase, TSH, Cortisol, Eosinophils).`,

  imaging: `PET-CT / IMAGING SCAN EXTRACTION INSTRUCTIONS:
- Identify scan modality (e.g., F18 FDG PET-CT vs Ga-68 FAPI PET-CT vs CT/MRI) and comparison scan date.
- Highlight clearly in plainSummary: overall disease status (e.g., No Evidence of Disease / complete response / partial response / stable / progression), surgical bed/anastomosis status, previously involved lymph nodes (size & SUV/tracer avidity), organ/skeleton status, and any actionable non-cancer findings (e.g., gastritis/stomach inflammation, lung post-infective changes, osteopenia).
- In labValues, extract any baseline Serum Creatinine, FBS (blood sugar), and key target lymph node or lesion measurements (mm/cm) and SUVmax values.`,

  visit_summary: `DISCHARGE SUMMARY EXTRACTION INSTRUCTIONS:
- Extract admission/discharge dates, hospital, primary oncologist, diagnosis/staging, treatment cycles completed, reason for admission or treatment hold, supportive care given, discharge weight (in kg), key discharge labs, and the active post-discharge medication plan.
- Pay special attention to high-alert medication schedules (e.g., once-weekly oral medications like Methotrexate that must NEVER be taken daily), drug interactions, follow-up lab schedules, and emergency warning signs.
- Include Body Weight (kg) and key discharge lab results in labValues.`,
};

export function buildDocumentAnalysisPrompt(meta: {
  patientName: string;
  title: string;
  category: string;
  reportDate: string;
  diagnosisContext?: string;
  rawText?: string;
}): string {
  const parts = [
    `Analyze this medical record for ${meta.patientName}.`,
    `Record Title: ${meta.title}`,
    `Category: ${meta.category}`,
    `Report Date (user-provided fallback): ${meta.reportDate}`,
  ];
  if (meta.diagnosisContext?.trim()) {
    parts.push(`Known Treatment Context: ${meta.diagnosisContext.trim()}`);
  }
  const extraGuide = CATEGORY_SPECIFIC_GUIDANCE[meta.category];
  if (extraGuide) {
    parts.push(`\n${extraGuide}`);
  }
  parts.push(
    `\nReturn ONLY valid JSON matching the requested schema with keys: plainSummary, keyFindings, labValues, glossary, doctorQuestions, urgencyNote, extractedText, extractedReportDate, extractedFacility.`
  );
  if (meta.rawText?.trim()) {
    parts.push(`\n--- DOCUMENT CONTENT ---\n${meta.rawText.slice(0, 45000)}`);
  }
  return parts.join("\n");
}

const VALID_STATUSES = new Set<LabStatus>([
  "normal",
  "high",
  "low",
  "critical",
  "watch",
  "unknown",
]);

function coerceNumeric(val: unknown, strVal: string): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  const match = strVal.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

export function normalizeParsedAnalysis(
  rawObj: Record<string, unknown>,
  analyzedBy: string,
  privacyPath: "local" | "cloud" | "fallback"
): {
  analysis: RecordAnalysis;
  extractedText?: string;
  extractedReportDate?: string;
  extractedFacility?: string;
} {
  const plainSummary =
    typeof rawObj.plainSummary === "string" && rawObj.plainSummary.trim()
      ? rawObj.plainSummary.trim()
      : "Document uploaded and stored safely. Review details below or re-analyze when a model is connected.";

  const keyFindings = Array.isArray(rawObj.keyFindings)
    ? rawObj.keyFindings.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [];

  const labValues = Array.isArray(rawObj.labValues)
    ? rawObj.labValues
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((item) => {
          const name = String(item.name ?? "").trim();
          const value = String(item.value ?? "").trim();
          const rawStatus = String(item.status ?? "unknown").toLowerCase() as LabStatus;
          return {
            name,
            value,
            numericValue: coerceNumeric(item.numericValue, value),
            unit: typeof item.unit === "string" ? item.unit.trim() : undefined,
            referenceRange:
              typeof item.referenceRange === "string"
                ? item.referenceRange.trim()
                : undefined,
            status: VALID_STATUSES.has(rawStatus) ? rawStatus : "unknown",
            note: typeof item.note === "string" ? item.note.trim() : undefined,
          };
        })
        .filter((l) => l.name && l.value)
    : [];

  const glossary = Array.isArray(rawObj.glossary)
    ? rawObj.glossary
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((g) => ({
          term: String(g.term ?? "").trim(),
          explanation: String(g.explanation ?? "").trim(),
        }))
        .filter((g) => g.term && g.explanation)
    : [];

  const doctorQuestions = Array.isArray(rawObj.doctorQuestions)
    ? rawObj.doctorQuestions
        .map((q) => {
          if (typeof q === "string") {
            return {
              id: generateId("dq"),
              question: q.trim(),
              savedForVisit: false,
            };
          }
          if (q && typeof q === "object") {
            const obj = q as Record<string, unknown>;
            return {
              id: generateId("dq"),
              question: String(obj.question ?? "").trim(),
              reason: typeof obj.reason === "string" ? obj.reason.trim() : undefined,
              savedForVisit: false,
            };
          }
          return null;
        })
        .filter((q): q is NonNullable<typeof q> => Boolean(q && q.question))
    : [];

  const urgencyNote =
    typeof rawObj.urgencyNote === "string" && rawObj.urgencyNote.trim()
      ? rawObj.urgencyNote.trim()
      : null;

  const extractedText =
    typeof rawObj.extractedText === "string" && rawObj.extractedText.trim()
      ? rawObj.extractedText.trim()
      : undefined;

  const rawDate =
    typeof rawObj.extractedReportDate === "string"
      ? rawObj.extractedReportDate.trim()
      : "";
  const extractedReportDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : undefined;

  const extractedFacility =
    typeof rawObj.extractedFacility === "string" && rawObj.extractedFacility.trim()
      ? rawObj.extractedFacility.trim()
      : undefined;

  return {
    analysis: {
      plainSummary,
      keyFindings,
      labValues,
      glossary,
      doctorQuestions,
      urgencyNote,
      analyzedAt: new Date().toISOString(),
      analyzedBy,
      privacyPath,
    },
    extractedText,
    extractedReportDate,
    extractedFacility,
  };
}

export function extractJsonFromText(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const candidates: string[] = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.unshift(fenced[1].trim());

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}
