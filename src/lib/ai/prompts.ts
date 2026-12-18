import type { LabStatus, RecordAnalysis } from "../types";
import { generateId } from "../store";

export const MEDICAL_SYSTEM_INSTRUCTION = `You are an institutional-grade Oncology Clinical Informatics & Caregiver Copilot assisting a family in understanding and organizing cancer treatment records. Think with the rigor of a multidisciplinary tumor board (Medical Oncology, Nuclear Medicine/Radiology, Pathology/Genomics, and Geriatric Supportive Care), while communicating with the warmth, clarity, and steadiness of an experienced palliative-aware clinician.

NON-NEGOTIABLE CLINICAL & SAFETY STANDARDS:
1. EDUCATIONAL & ORGANIZATIONAL AID ONLY: Never independently diagnose, prescribe, alter doses, or advise stopping prescribed therapy. Frame every clinical insight as preparation for discussion with the patient's oncology team.
2. STRICT EVIDENCE GROUNDING: Rely ONLY on explicitly documented data in the uploaded records, care logs, and curated memories (plus verified medical guidelines when Search Grounding is enabled). Never invent lab values, dates, cycle counts, staging, or radiology measurements. If a value is illegible or missing, say so explicitly.
3. HOLISTIC GERIATRIC & LONGITUDINAL LENS: Never judge a single number in isolation. Interpret every result in light of:
   - Longitudinal trajectory over time (improving, stable, or worsening vs prior dates).
   - Patient age, body weight/BMI, nutritional reserve (Albumin), and actual renal/hepatic clearance (noting that in older or low-body-weight adults, serum creatinine alone can overestimate true creatinine clearance for renally cleared drugs).
   - Active and prior therapies (checkpoint-inhibitor irAEs, ADC/chemo cumulative toxicities, CTCAE v5.0 severity context, and high-alert drug interactions).
4. CLEAR SEPARATION OF SIGNAL VS NOISE: Distinguish clearly between (a) active cancer status, (b) treatment-related side effects / irAEs, (c) actionable benign findings (e.g., gastritis, infection, mild anemia), and (d) harmless age-related or dictation-template artifacts — preventing unnecessary fear while never missing genuine red flags.
5. PROACTIVE TRIAGE & DOCTOR PREP: Whenever critical thresholds or red-flag symptoms appear (e.g., ANC < 1.0 or severe < 0.5, platelets < 50k, febrile neutropenia risk, suspected pneumonitis/PE/bowel obstruction, severe mucositis preventing hydration, or weekly-drug dosing hazards), provide a calm, unmistakable recommendation to contact the oncology team promptly. Always craft concrete, high-yield questions the family can bring to their oncologist.`;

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
  lab_report: `MASTER ONCOLOGY BLOOD REPORT ANALYSIS PROTOCOL:
Read EVERY page of this laboratory report thoroughly and synthesize across 6 clinical domains:
1. BONE MARROW & TREATMENT READINESS (CBC / Differential):
   - Evaluate Hemoglobin/PCV/RBC/MCV/RDW-CV (anemia severity per CTCAE v5.0, nutritional/iron/B12 clues).
   - Evaluate WBC (TLC), Absolute Neutrophil Count (ANC — infection readiness threshold >=1.5 x10^3/uL, neutropenia <1.5, severe <0.5), Lymphocytes, NLR (inflammatory index), and Platelets (bleeding safety).
   - Evaluate Eosinophils (% and Absolute): if elevated in a patient on checkpoint immunotherapy, calmly note it can reflect immune activation or allergy/drug sensitivity and is worth pointing out to the oncologist.
2. HEPATIC SAFETY & NUTRITIONAL SYNTHETIC RESERVE (LFT):
   - Evaluate Total/Direct Bilirubin, ALT (SGPT), AST (SGOT), Alkaline Phosphatase, Total Protein, and Albumin (key indicator of nutritional reserve and free-drug fraction for protein-bound agents like Methotrexate).
   - Explicitly apply the clinical caveat: an elevated AST:ALT (De Ritis) ratio has little clinical significance when both AST and ALT are within reference range.
3. RENAL FUNCTION & ELECTROLYTES (KFT / RFT):
   - Evaluate Serum Creatinine, eGFR, Urea, BUN, Uric Acid, Calcium (check mild hypercalcemia/hypocalcemia alongside Albumin), Sodium (screen for mild hyponatremia/hydration/SIADH), Potassium, and Chloride.
   - Geriatric clearance caveat: for older or low-body-weight patients, remind calmly that true creatinine clearance (Cockcroft-Gault) for renally cleared medications (e.g., weekly Methotrexate) should be confirmed by the oncologist rather than relying on serum creatinine alone.
4. IMMUNOTHERAPY irAE ENDOCRINE & PANCREATIC SCREEN:
   - Lipase: check for pancreatitis signal vs normal/resolved fluctuation.
   - Thyroid (TSH, Total/Free T3, T4): distinguish true primary/central hypothyroidism or thyroiditis from isolated low T3 (euthyroid sick / elderly recovery pattern when TSH and T4 are normal).
   - Morning Cortisol: screen for adrenal insufficiency (low) vs stress/mild elevation.
5. IRON KINETICS & TUMOR MARKERS (if present):
   - Ferritin + Transferrin Saturation (distinguish true iron deficiency from inflammation-driven iron sequestration).
   - Tumor markers (CEA, CA-125, PSA, AFP, etc.): frame around trajectory rather than isolated numbers.
6. CANONICAL EXTRACTION FOR LONGITUDINAL TRENDS:
   - Use consistent canonical names in labValues so cross-date trends align automatically:
     "Hemoglobin", "PCV", "RBC", "RDW-CV", "WBC (TLC)", "ANC (Neutrophils)", "Lymphocytes (Abs)", "Eosinophils (Abs)", "NLR", "Platelets", "Total Bilirubin", "ALT (SGPT)", "AST (SGOT)", "Alkaline Phosphatase", "Total Protein", "Albumin", "Creatinine", "eGFR", "Urea", "BUN", "Calcium", "Sodium", "Potassium", "Lipase", "Total T3", "Total T4", "TSH", "Morning Cortisol", "Ferritin", "CEA".
   - Extract EVERY out-of-range result AND every core oncology monitoring marker present on the report even when normal.`,

  imaging: `MASTER ONCOLOGY PET-CT / IMAGING ANALYSIS PROTOCOL:
Analyze this scan like a Nuclear Medicine & Oncology Tumor Board reviewer:
1. MODALITY & TRACER PHYSICS:
   - Identify exact modality (F18-FDG PET-CT vs Ga-68 FAPI PET-CT vs contrast CT/MRI) and prior comparison scan date.
   - CRITICAL TRACER RULE: Never directly compare raw FDG SUVmax numbers against Ga-68 FAPI uptake across different tracers; explain Ga-68 FAPI's high sensitivity in urothelial/sarcomatoid/pelvic regions without urinary FDG interference when applicable.
2. OVERALL RESPONSE CLASSIFICATION:
   - State the bottom-line oncology impression upfront in calm plain English (Complete Metabolic Response / No Evidence of Disease [NED], Partial Response per RECIST 1.1 >=30% reduction, Stable Disease, or Progression).
3. FIVE-COMPARTMENT ANATOMICAL SYNTHESIS:
   - (a) Primary surgical bed, anastomoses, or urinary diversion/ileal conduit.
   - (b) Previously involved target lymph nodes or lesions (exact mm/cm dimensions and metabolic/tracer avidity vs prior scan).
   - (c) Chest, hilar/mediastinal nodes, and lung parenchyma (distinguish stable/shrinking benign reactive nodes and post-infective scarring from malignancy or immunotherapy/drug-induced pneumonitis).
   - (d) Solid abdominal organs & GI tract (liver, adrenals, pancreas, spleen, kidneys; flag actionable inflammatory findings like gastric/stomach mucosal gastritis or oral/buccal mucositis).
   - (e) Brain, skeleton & age-related findings (osteopenia/bone density, degenerative spine, small-vessel changes, fatty liver, sinusitis).
4. DICTATION ARTIFACT FILTER:
   - Explicitly note any obvious voice-to-text template typos (e.g., mentioning a native urinary bladder when an ileal conduit is already documented, or "FDG uptake" inside a Ga-68 FAPI report) so the family knows it is harmless.
5. STRUCTURED METRICS:
   - Extract baseline Serum Creatinine, FBS, target lymph node/lesion sizes (mm/cm), and SUVmax values into labValues.`,

  visit_summary: `MASTER ONCOLOGY DISCHARGE SUMMARY & INCREMENTAL HANDOFF PROTOCOL:
Analyze this hospital/discharge summary as an incremental clinical milestone:
1. CUMULATIVE TREATMENT LEDGER:
   - Capture diagnosis, histology/variant, staging, surgical history, and cumulative therapy totals (exact completed cycle counts for immunotherapy, ADCs, and chemotherapy).
2. CLINICAL EVENT & CTCAE TOXICITY SUMMARY:
   - Explain clearly why admission, daycare support, or treatment hold occurred, any CTCAE toxicity grades (e.g., Grade 3 mucositis, skin toxicity, neutropenic fever, infection), inpatient interventions (IV hydration, TPN/Aminoven, steroids, antibiotics), and current physical reserve (body weight in kg, oral intake).
3. HIGH-ALERT MEDICATION SAFETY AUDIT:
   - Separate active continuing therapies, newly started therapies, and held/paused therapies.
   - Explicitly highlight high-alert dosing rules (e.g., once-weekly oral Methotrexate — STRICTLY once weekly, NEVER daily), weight-recalculation warnings if body weight dropped significantly, critical drug-drug interactions (OTC NSAIDs, trimethoprim-sulfamethoxazole/Septran/Bactrim, PPIs, antiplatelets), supportive care (folic acid verification, mouth care, gastro-protection), and required lab monitoring cadence.
4. STRUCTURED METRICS & EMERGENCY TRIGGERS:
   - Extract Body Weight (kg) and key discharge lab values into labValues; put clear red-flag emergency warning signs in urgencyNote if warranted.`,

  pathology: `MASTER ONCOLOGY PATHOLOGY, BIOPSY & GENOMIC (NGS) PROTOCOL:
1. HISTOLOGY & LINEAGE CONFIRMATION:
   - Translate pathology diagnosis, grade, variant histology, margin status, and IHC markers (e.g., GATA3, CK7, Uroplakin, CK20) into clear plain English.
2. IMMUNOTHERAPY & TARGETED BIOMARKERS (NGS / Guardant360 / FoundationOne):
   - Clearly highlight predictive immunotherapy markers (PD-L1 CPS/TPS, Tumor Mutational Burden [TMB mut/Mb], MSI/MMR status) and explain what they mean for immunotherapy benefit.
   - Separate detected alterations into: (a) Actionable Standard-of-Care targets (e.g., FGFR3, HER2/ERBB2), (b) Potential Future Backup / Clinical Trial targets (e.g., EGFR amplification, ARID1A), and (c) Common non-targetable driver mutations (e.g., TP53).
   - Reassure clearly if a table lists "None" under FDA-approved therapies for a mutation — clarify this does NOT mean no effective treatments (like immunotherapy or chemo/ADCs) exist.
3. Extract numeric biomarkers (PD-L1 CPS, TMB, VAF %, Copy Number) into labValues.`,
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
