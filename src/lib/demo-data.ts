import type { MedicalRecord } from "./types";

/**
 * Clearly marked synthetic demo records so the user can explore the hub,
 * lab trend charts, semantic Q&A, and Visit Prep sheet before uploading Baba's real records.
 */
export function buildDemoRecords(): MedicalRecord[] {
  const now = new Date().toISOString();

  return [
    {
      id: "demo_cbc_01",
      title: "[Sample] Pre-Cycle 2 CBC & Metabolic Panel",
      category: "lab_report",
      reportDate: "2026-11-18",
      facility: "City Oncology Center (Demo)",
      doctorName: "Dr. A. Mehta",
      uploadedAt: now,
      fileName: "sample-cbc-cycle2.txt",
      mimeType: "text/plain",
      isDemo: true,
      rawText: `COMPLETE BLOOD COUNT (CBC) & TUMOR MARKERS - SAMPLE DEMO REPORT
Date: 2026-11-18
Hemoglobin: 11.4 g/dL (Ref: 13.0 - 17.0 g/dL) [LOW]
WBC (White Blood Cells): 4.6 x10^3/uL (Ref: 4.0 - 11.0 x10^3/uL) [NORMAL]
ANC (Absolute Neutrophil Count): 2.3 x10^3/uL (Ref: 1.5 - 8.0 x10^3/uL) [NORMAL]
Platelets: 192 x10^3/uL (Ref: 150 - 400 x10^3/uL) [NORMAL]
Serum Creatinine: 0.92 mg/dL (Ref: 0.7 - 1.3 mg/dL) [NORMAL]
CEA (Carcinoembryonic Antigen): 14.8 ng/mL (Ref: < 5.0 ng/mL) [HIGH]
Notes: Cleared for Cycle 2 systemic therapy. Mild chemotherapy-related anemia noted; monitor fatigue.`,
      analysis: {
        plainSummary:
          "This sample blood panel before Cycle 2 shows safe white blood cell, neutrophil (ANC), platelet, and kidney levels to proceed with treatment. Hemoglobin is mildly below the reference range (mild anemia), which can explain fatigue, and the CEA tumor marker is elevated at 14.8 ng/mL (a baseline/early-cycle value to trend over time).",
        keyFindings: [
          "Absolute Neutrophil Count (ANC) is 2.3 ×10³/µL — well within the normal infection-fighting range.",
          "Hemoglobin is mildly low at 11.4 g/dL (reference 13.0–17.0), commonly seen during chemotherapy.",
          "Kidney function (Creatinine 0.92 mg/dL) and Platelets (192 ×10³/µL) are in normal range.",
          "CEA tumor marker is 14.8 ng/mL — helpful to compare against subsequent cycles rather than judging in isolation.",
        ],
        labValues: [
          {
            name: "Hemoglobin",
            value: "11.4",
            numericValue: 11.4,
            unit: "g/dL",
            referenceRange: "13.0 - 17.0",
            status: "low",
            note: "Mild anemia; monitor energy levels",
          },
          {
            name: "WBC",
            value: "4.6",
            numericValue: 4.6,
            unit: "×10³/µL",
            referenceRange: "4.0 - 11.0",
            status: "normal",
          },
          {
            name: "ANC",
            value: "2.3",
            numericValue: 2.3,
            unit: "×10³/µL",
            referenceRange: "1.5 - 8.0",
            status: "normal",
          },
          {
            name: "Platelets",
            value: "192",
            numericValue: 192,
            unit: "×10³/µL",
            referenceRange: "150 - 400",
            status: "normal",
          },
          {
            name: "Creatinine",
            value: "0.92",
            numericValue: 0.92,
            unit: "mg/dL",
            referenceRange: "0.7 - 1.3",
            status: "normal",
          },
          {
            name: "CEA",
            value: "14.8",
            numericValue: 14.8,
            unit: "ng/mL",
            referenceRange: "< 5.0",
            status: "high",
            note: "Track trend across treatment cycles",
          },
        ],
        glossary: [
          {
            term: "ANC (Absolute Neutrophil Count)",
            explanation:
              "A count of the key white blood cells that fight bacterial infections. Oncologists check ANC before each chemo cycle to ensure it is safe to proceed.",
          },
          {
            term: "CEA (Carcinoembryonic Antigen)",
            explanation:
              "A protein sometimes used as a tumor marker in certain cancers. Changes over time (trend) matter more than a single isolated number.",
          },
        ],
        doctorQuestions: [
          {
            id: "dq_demo_1",
            question:
              "With hemoglobin at 11.4 g/dL, are there nutrition adjustments or iron/B12 checks you recommend before Cycle 3?",
            reason: "Hemoglobin is mildly below reference range.",
            savedForVisit: true,
          },
          {
            id: "dq_demo_2",
            question:
              "What CEA trend over the next 2–3 cycles would tell us treatment is working well?",
            reason: "Helps set clear expectations for tumor marker tracking.",
            savedForVisit: false,
          },
        ],
        urgencyNote: null,
        analyzedAt: now,
        analyzedBy: "Sample Data (Demo)",
        privacyPath: "local",
      },
    },
    {
      id: "demo_cbc_02",
      title: "[Sample] Pre-Cycle 4 CBC & Tumor Markers",
      category: "lab_report",
      reportDate: "2026-12-10",
      facility: "City Oncology Center (Demo)",
      doctorName: "Dr. A. Mehta",
      uploadedAt: now,
      fileName: "sample-cbc-cycle4.txt",
      mimeType: "text/plain",
      isDemo: true,
      rawText: `COMPLETE BLOOD COUNT (CBC) & TUMOR MARKERS - SAMPLE DEMO REPORT
Date: 2026-12-10
Hemoglobin: 10.9 g/dL (Ref: 13.0 - 17.0 g/dL) [LOW]
WBC (White Blood Cells): 3.7 x10^3/uL (Ref: 4.0 - 11.0 x10^3/uL) [LOW]
ANC (Absolute Neutrophil Count): 1.65 x10^3/uL (Ref: 1.5 - 8.0 x10^3/uL) [NORMAL]
Platelets: 168 x10^3/uL (Ref: 150 - 400 x10^3/uL) [NORMAL]
Serum Creatinine: 0.95 mg/dL (Ref: 0.7 - 1.3 mg/dL) [NORMAL]
CEA (Carcinoembryonic Antigen): 8.4 ng/mL (Ref: < 5.0 ng/mL) [HIGH - IMPROVING]
Notes: Encouraging downward CEA trend from 14.8 to 8.4. Mild dip in WBC/hemoglobin; ANC remains above 1.5 threshold.`,
      analysis: {
        plainSummary:
          "This sample Cycle 4 lab report shows an encouraging drop in the CEA tumor marker (down from 14.8 to 8.4 ng/mL). White blood cells (3.7) and hemoglobin (10.9) dipped slightly as expected mid-treatment, while ANC (1.65), platelets, and kidney function remain in the normal range.",
        keyFindings: [
          "CEA decreased from 14.8 ng/mL to 8.4 ng/mL — a positive downward trend to review with the oncologist.",
          "ANC is 1.65 ×10³/µL (still above the typical 1.5 threshold, though closer to the lower limit).",
          "Hemoglobin edged down slightly from 11.4 to 10.9 g/dL; WBC is mildly low at 3.7 ×10³/µL.",
        ],
        labValues: [
          {
            name: "Hemoglobin",
            value: "10.9",
            numericValue: 10.9,
            unit: "g/dL",
            referenceRange: "13.0 - 17.0",
            status: "low",
            note: "Slight decline from 11.4 g/dL",
          },
          {
            name: "WBC",
            value: "3.7",
            numericValue: 3.7,
            unit: "×10³/µL",
            referenceRange: "4.0 - 11.0",
            status: "low",
            note: "Mildly below range",
          },
          {
            name: "ANC",
            value: "1.65",
            numericValue: 1.65,
            unit: "×10³/µL",
            referenceRange: "1.5 - 8.0",
            status: "watch",
            note: "Normal but near lower boundary",
          },
          {
            name: "Platelets",
            value: "168",
            numericValue: 168,
            unit: "×10³/µL",
            referenceRange: "150 - 400",
            status: "normal",
          },
          {
            name: "Creatinine",
            value: "0.95",
            numericValue: 0.95,
            unit: "mg/dL",
            referenceRange: "0.7 - 1.3",
            status: "normal",
          },
          {
            name: "CEA",
            value: "8.4",
            numericValue: 8.4,
            unit: "ng/mL",
            referenceRange: "< 5.0",
            status: "high",
            note: "Down from 14.8 ng/mL",
          },
        ],
        glossary: [
          {
            term: "Leukopenia (Low WBC)",
            explanation:
              "A lower-than-normal overall white blood cell count, common during chemotherapy. Watching for fever (≥100.4°F / 38°C) is important.",
          },
        ],
        doctorQuestions: [
          {
            id: "dq_demo_3",
            question:
              "Since ANC is now 1.65 and WBC dipped to 3.7, should we watch for any extra infection precautions or consider growth-factor support?",
            reason: "ANC is trending closer to 1.5 ×10³/µL.",
            savedForVisit: true,
          },
        ],
        urgencyNote:
          "General chemo safety reminder: call the oncology clinic promptly if a fever of 100.4°F (38°C) or higher develops while WBC is mildly low.",
        analyzedAt: now,
        analyzedBy: "Sample Data (Demo)",
        privacyPath: "local",
      },
    },
    {
      id: "demo_ct_01",
      title: "[Sample] Restaging CT Chest/Abdomen/Pelvis",
      category: "imaging",
      reportDate: "2026-12-14",
      facility: "Metro Radiology Associates (Demo)",
      doctorName: "Dr. R. Kapoor",
      uploadedAt: now,
      fileName: "sample-ct-restaging.txt",
      mimeType: "text/plain",
      isDemo: true,
      rawText: `CT CHEST, ABDOMEN, AND PELVIS WITH IV CONTRAST - SAMPLE DEMO REPORT
Date: 2026-12-14
Comparison: Prior baseline CT dated 2026-10-05.
Findings:
- Primary lesion decreased from 3.4 x 2.8 cm to 2.2 x 1.9 cm (~35% reduction in longest diameter).
- Previously noted regional lymph node decreased from 1.5 cm to 0.9 cm (now subcentimeter).
- Lungs clear; no new pulmonary nodules or pleural effusion.
- Liver, spleen, pancreas, kidneys, and adrenal glands show no new suspicious focal lesions.
Impression: Partial treatment response by RECIST 1.1 criteria with interval reduction in primary lesion and regional adenopathy. No new sites of metastatic disease.`,
      analysis: {
        plainSummary:
          "This sample restaging CT scan is encouraging: the main tumor shrank by about 35% (from 3.4 cm to 2.2 cm), a nearby lymph node shrank back down to under 1 cm, and no new areas of concern appeared in the lungs, liver, or other organs. Radiologists classify this as a 'partial treatment response.'",
        keyFindings: [
          "Primary lesion shrank from 3.4 × 2.8 cm to 2.2 × 1.9 cm (~35% decrease).",
          "Regional lymph node shrank from 1.5 cm to 0.9 cm (subcentimeter).",
          "No new nodules or suspicious lesions seen in lungs, liver, kidneys, or other organs.",
          "Overall radiologist impression: Partial response to treatment (RECIST 1.1).",
        ],
        labValues: [
          {
            name: "Primary Lesion Size",
            value: "2.2",
            numericValue: 2.2,
            unit: "cm",
            referenceRange: "Prior: 3.4 cm",
            status: "normal",
            note: "~35% interval reduction",
          },
          {
            name: "Regional Lymph Node",
            value: "0.9",
            numericValue: 0.9,
            unit: "cm",
            referenceRange: "Prior: 1.5 cm",
            status: "normal",
            note: "Now subcentimeter",
          },
        ],
        glossary: [
          {
            term: "RECIST 1.1 Partial Response",
            explanation:
              "A standardized radiology criterion meaning target tumor measurements decreased by at least 30% with no new lesions appearing.",
          },
          {
            term: "Subcentimeter / Adenopathy",
            explanation:
              "Subcentimeter means smaller than 1 cm; adenopathy refers to enlarged lymph nodes. Returning to subcentimeter size is a favorable sign.",
          },
        ],
        doctorQuestions: [
          {
            id: "dq_demo_4",
            question:
              "Given this partial response on CT, do we stay on the same regimen for the next cycles or adjust the plan?",
            reason: "Clarifies next phase of treatment after encouraging scan.",
            savedForVisit: true,
          },
          {
            id: "dq_demo_5",
            question: "When will our next restaging scan be scheduled?",
            reason: "Helps the family plan appointments and travel.",
            savedForVisit: true,
          },
        ],
        urgencyNote: null,
        analyzedAt: now,
        analyzedBy: "Sample Data (Demo)",
        privacyPath: "local",
      },
    },
  ];
}
