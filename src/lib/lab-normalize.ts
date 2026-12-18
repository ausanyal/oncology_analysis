/**
 * Normalizes synonymous lab marker names across different diagnostic labs
 * (e.g., Apollo Diagnostics, Fortis, Quest) so cross-date trends align cleanly.
 */

export type PanelGroup =
  | "Blood Counts (CBC)"
  | "Liver Function (LFT)"
  | "Kidney & Electrolytes (KFT)"
  | "Immunotherapy & Tumor Markers"
  | "Scan & Recovery Metrics"
  | "Other Markers";

export interface CanonicalMarker {
  key: string;
  label: string;
  group: PanelGroup;
}

const CANONICAL_RULES: Array<{
  pattern: RegExp;
  key: string;
  label: string;
  group: PanelGroup;
}> = [
  // CBC
  { pattern: /^(h(a)?emoglobin|hb)$/i, key: "hemoglobin", label: "Hemoglobin", group: "Blood Counts (CBC)" },
  { pattern: /^(pcv|hematocrit|haematocrit|hct)$/i, key: "pcv", label: "PCV / Hematocrit", group: "Blood Counts (CBC)" },
  { pattern: /^(rbc|rbc count)$/i, key: "rbc", label: "RBC Count", group: "Blood Counts (CBC)" },
  { pattern: /^(rdw|rdw-cv)$/i, key: "rdw_cv", label: "RDW-CV", group: "Blood Counts (CBC)" },
  { pattern: /^(wbc|tlc|total leucocyte count|total leukocyte count|wbc \(tlc\)|corrected tlc)$/i, key: "wbc", label: "WBC (TLC)", group: "Blood Counts (CBC)" },
  { pattern: /^(anc|absolute neutrophil|neutrophils \(abs\)|anc \(neutrophils\)|abs\.? neutrophils?)$/i, key: "anc", label: "ANC (Neutrophils)", group: "Blood Counts (CBC)" },
  { pattern: /^(lymphocytes \(abs\)|absolute lymphocyte|abs\.? lymphocytes?)$/i, key: "lymphocytes_abs", label: "Lymphocytes (Abs)", group: "Blood Counts (CBC)" },
  { pattern: /^(eosinophils? \(abs\)|absolute eosinophil|abs\.? eosinophils?|eosinophils?)$/i, key: "eosinophils", label: "Eosinophils", group: "Blood Counts (CBC)" },
  { pattern: /^(nlr|neutrophil lymphocyte ratio|neutrophil lymphocyte ratio \(nlr\))$/i, key: "nlr", label: "NLR", group: "Blood Counts (CBC)" },
  { pattern: /^(platelets?|platelet count|plt)$/i, key: "platelets", label: "Platelets", group: "Blood Counts (CBC)" },

  // LFT
  { pattern: /^(total bilirubin|bilirubin,? total)$/i, key: "bilirubin_total", label: "Total Bilirubin", group: "Liver Function (LFT)" },
  { pattern: /^(alt|sgpt|alt \(sgpt\)|alanine aminotransferase.*)$/i, key: "alt", label: "ALT (SGPT)", group: "Liver Function (LFT)" },
  { pattern: /^(ast|sgot|ast \(sgot\)|aspartate aminotransferase.*)$/i, key: "ast", label: "AST (SGOT)", group: "Liver Function (LFT)" },
  { pattern: /^(alkaline phosphatase|alp)$/i, key: "alp", label: "Alkaline Phosphatase", group: "Liver Function (LFT)" },
  { pattern: /^(albumin|serum albumin)$/i, key: "albumin", label: "Albumin", group: "Liver Function (LFT)" },
  { pattern: /^(total protein|protein,? total)$/i, key: "total_protein", label: "Total Protein", group: "Liver Function (LFT)" },

  // KFT & Electrolytes
  { pattern: /^(creatinine|serum creatinine|ser\.?\s*creat\.?)$/i, key: "creatinine", label: "Creatinine", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(\.?egfr|egfr.*|estimated glomerular.*)$/i, key: "egfr", label: "eGFR", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(urea|blood urea)$/i, key: "urea", label: "Urea", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(bun|blood urea nitrogen)$/i, key: "bun", label: "BUN", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(calcium|serum calcium)$/i, key: "calcium", label: "Calcium", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(sodium|na\+?)$/i, key: "sodium", label: "Sodium", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(potassium|k\+?)$/i, key: "potassium", label: "Potassium", group: "Kidney & Electrolytes (KFT)" },
  { pattern: /^(chloride|cl-?)$/i, key: "chloride", label: "Chloride", group: "Kidney & Electrolytes (KFT)" },

  // Immunotherapy & Tumor Markers
  { pattern: /^(lipase|lipase\s*,?\s*serum)$/i, key: "lipase", label: "Lipase", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(tsh|tsh.*)$/i, key: "tsh", label: "TSH", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(total t3|t3|tri-?iodothyronine.*)$/i, key: "t3", label: "Total T3", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(total t4|t4|thyroxine.*)$/i, key: "t4", label: "Total T4", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(cortisol|morning cortisol|cortisol.*)$/i, key: "cortisol", label: "Morning Cortisol", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(ferritin|serum ferritin)$/i, key: "ferritin", label: "Ferritin", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(cea|carcinoembryonic antigen)$/i, key: "cea", label: "CEA", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(fbs|fasting blood sugar|fasting glucose.*)$/i, key: "fbs", label: "Fasting Blood Sugar", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(pd-l1.*)$/i, key: "pdl1", label: "PD-L1 (CPS)", group: "Immunotherapy & Tumor Markers" },
  { pattern: /^(tmb|tumor mutational burden.*)$/i, key: "tmb", label: "TMB", group: "Immunotherapy & Tumor Markers" },

  // Scan & Recovery Metrics
  { pattern: /^(body weight|weight)$/i, key: "weight", label: "Body Weight", group: "Scan & Recovery Metrics" },
  { pattern: /(cervical.*node|level v.*node)/i, key: "cervical_node", label: "Left Level V Cervical Node", group: "Scan & Recovery Metrics" },
  { pattern: /(mediastinal.*node|hilar.*node)/i, key: "mediastinal_node", label: "Largest Mediastinal Node", group: "Scan & Recovery Metrics" },
  { pattern: /(primary lesion|tumor size|tumour size)/i, key: "primary_lesion", label: "Primary Lesion Size", group: "Scan & Recovery Metrics" },
];

export function normalizeMarker(rawName: string): CanonicalMarker {
  const cleaned = rawName.trim().replace(/\s+/g, " ");
  for (const rule of CANONICAL_RULES) {
    if (rule.pattern.test(cleaned)) {
      return { key: rule.key, label: rule.label, group: rule.group };
    }
  }
  return {
    key: cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    label: cleaned,
    group: "Other Markers",
  };
}

export const PANEL_GROUP_ORDER: PanelGroup[] = [
  "Blood Counts (CBC)",
  "Liver Function (LFT)",
  "Kidney & Electrolytes (KFT)",
  "Immunotherapy & Tumor Markers",
  "Scan & Recovery Metrics",
  "Other Markers",
];
