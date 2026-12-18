import { NextRequest, NextResponse } from "next/server";
import { getGeminiApiKey, readDatabase, writeDatabase } from "@/lib/store";
import { checkOllamaHealth } from "@/lib/ai/medgemma";
import {
  MEDICAL_SYSTEM_INSTRUCTION,
  extractJsonFromText,
} from "@/lib/ai/prompts";
import type {
  GeminiModelId,
  MedicalRecord,
  TrendSynthesis,
  TrendTrack,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TREND_JSON_SCHEMA = {
  type: "object",
  properties: {
    overallTrajectory: {
      type: "string",
      description:
        "3-4 calm, plain-English sentences summarizing the overall progression across all reports in this category.",
    },
    keyShifts: {
      type: "array",
      items: { type: "string" },
      description:
        "4-6 concrete numerical or clinical changes across dates (e.g., 'Hemoglobin improved from 11.4 to 12.7 g/dL').",
    },
    incrementalTimeline: {
      type: "array",
      description:
        "Chronological step-by-step progression showing what changed at each report date compared to the prior report.",
      items: {
        type: "object",
        properties: {
          period: { type: "string", description: "Date and report label" },
          headline: { type: "string", description: "Short 1-line status headline" },
          changes: {
            type: "array",
            items: { type: "string" },
            description: "2-4 incremental updates or deltas compared to prior reports",
          },
        },
        required: ["period", "headline", "changes"],
      },
    },
    watchOuts: {
      type: "array",
      items: { type: "string" },
      description:
        "Any persistent or newly emerging values/findings worth watching with the oncology team.",
    },
    doctorQuestions: {
      type: "array",
      items: { type: "string" },
      description:
        "3-4 specific follow-up questions for the oncologist based on the longitudinal trend.",
    },
  },
  required: [
    "overallTrajectory",
    "keyShifts",
    "incrementalTimeline",
    "watchOuts",
    "doctorQuestions",
  ],
};

function buildTrackInstructions(track: TrendTrack): string {
  if (track === "lab_report") {
    return `MASTER LONGITUDINAL BLOOD REPORT TREND PROTOCOL:
Synthesize ALL chronologically ordered blood panels like a senior medical oncologist reviewing a patient's flowsheet:
- Track exact numeric trajectories across dates for:
  1. Bone marrow reserve (Hemoglobin, WBC/TLC, ANC, Platelets, NLR, Eosinophils — flag immunotherapy eosinophilia or cytopenia trends).
  2. Hepatic & nutritional synthetic reserve (ALT, AST, Bilirubin, ALP, Albumin — apply De Ritis caveat if AST & ALT are both normal).
  3. Renal & electrolyte safety (Creatinine, eGFR, Urea/BUN, Calcium, Sodium, Potassium — note elderly/low-body-weight clearance caveats).
  4. Immunotherapy irAE markers (Lipase, TSH, T3/T4 [distinguish isolated low T3 vs true hypothyroidism], Morning Cortisol) & Tumor/Iron markers (Ferritin, TSAT, CEA).
- Clearly highlight what improved, what stayed reassuringly stable, and what is drifting or persistently out of range.`;
  }
  if (track === "imaging") {
    return `MASTER LONGITUDINAL PET-CT / IMAGING TRAJECTORY PROTOCOL:
Synthesize ALL chronologically ordered PET-CT and CT scans like a Nuclear Medicine & Oncology Tumor Board:
- Respect tracer physics: never compare raw F18-FDG SUVmax directly against Ga-68 FAPI uptake; note FAPI's advantage in urothelial/pelvic evaluation.
- Trace the complete disease arc (baseline/recurrence size & avidity -> shrinkage/clearance -> duration of Complete Metabolic Response / NED).
- Track target lymph nodes, reactive chest/mediastinal nodes (size & SUV trajectory), lung parenchyma (post-infective healing vs pneumonitis watch), GI mucosa (gastritis/oral inflammation), and bone/age-related findings.`;
  }
  return `MASTER INCREMENTAL DISCHARGE SUMMARY & CLINICAL PROGRESSION PROTOCOL:
Treat every hospital/discharge summary as an incremental milestone building on the prior clinical state:
- Maintain the cumulative treatment ledger (surgeries, total cycles completed for each therapy, regimen transitions, holds/dose reductions).
- For each report in incrementalTimeline, state explicitly WHAT CHANGED since the previous summary (new toxicities/CTCAE grades, resolution of prior issues, weight trajectory, new or paused medications, updated safety guardrails & monitoring schedules).`;
}

function serializeRecordsForPrompt(records: MedicalRecord[]): string {
  const chronological = [...records].sort((a, b) =>
    a.reportDate.localeCompare(b.reportDate)
  );
  return chronological
    .map((r, i) => {
      const labs = r.analysis.labValues
        .map(
          (l) =>
            `  - ${l.name}: ${l.value}${l.unit ? ` ${l.unit}` : ""} (Ref: ${
              l.referenceRange || "N/A"
            }, Status: ${l.status}${l.note ? `, ${l.note}` : ""})`
        )
        .join("\n");
      const findings = r.analysis.keyFindings.map((f) => `  - ${f}`).join("\n");
      return [
        `--- REPORT #${i + 1}: ${r.reportDate} | ${r.title} (${r.facility || "Clinic"}) ---`,
        `Summary: ${r.analysis.plainSummary}`,
        findings ? `Key Findings:\n${findings}` : "",
        labs ? `Extracted Values:\n${labs}` : "",
        r.analysis.urgencyNote ? `Alert Note: ${r.analysis.urgencyNote}` : "",
        r.caregiverNotes ? `Family Notes: ${r.caregiverNotes}` : "",
        r.rawText ? `Source Excerpt:\n${r.rawText.slice(0, 2600)}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

async function runGeminiTrendSynthesis(params: {
  apiKey: string;
  model: GeminiModelId;
  prompt: string;
}): Promise<string> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1/interactions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        model: params.model,
        system_instruction: MEDICAL_SYSTEM_INSTRUCTION,
        input: params.prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: TREND_JSON_SCHEMA,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini Interactions API error (${res.status}): ${errText.slice(0, 240)}`
    );
  }

  const data = (await res.json()) as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.steps)) {
    return data.steps
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text as string)
      .join("");
  }
  return "";
}

async function runLocalTrendSynthesis(params: {
  baseUrl: string;
  model: string;
  prompt: string;
}): Promise<string> {
  const url = params.baseUrl.replace(/\/+$/, "");
  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      stream: false,
      format: "json",
      options: { temperature: 0.2 },
      messages: [
        { role: "system", content: MEDICAL_SYSTEM_INSTRUCTION },
        { role: "user", content: params.prompt },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Local MedGemma error (${res.status}): ${text.slice(0, 180)}`);
  }
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}

export async function GET() {
  const db = await readDatabase();
  return NextResponse.json({
    trendsCache: db.trendsCache ?? {},
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { track?: TrendTrack };
    const track: TrendTrack =
      body.track === "imaging" || body.track === "visit_summary"
        ? body.track
        : "lab_report";

    const db = await readDatabase();
    const matching = db.records.filter((r) => r.category === track);

    if (matching.length === 0) {
      return NextResponse.json(
        { error: "Upload at least one report in this category first." },
        { status: 400 }
      );
    }

    const prompt = [
      buildTrackInstructions(track),
      `Patient: ${db.settings.patientName}`,
      db.settings.diagnosisContext
        ? `Care Context: ${db.settings.diagnosisContext}`
        : "",
      `\nReturn strict JSON matching keys: overallTrajectory, keyShifts, incrementalTimeline ([{ period, headline, changes }]), watchOuts, doctorQuestions.`,
      `\n=== CHRONOLOGICAL REPORTS (${matching.length}) ===\n${serializeRecordsForPrompt(matching)}`,
    ]
      .filter(Boolean)
      .join("\n");

    const apiKey = await getGeminiApiKey();
    const isCloudRun = Boolean(process.env.K_SERVICE);
    const ollama = isCloudRun
      ? { reachable: false, modelInstalled: false }
      : await checkOllamaHealth(
          db.settings.ollamaBaseUrl,
          db.settings.ollamaModel
        );

    let rawOutput = "";
    let modelUsed = "";
    let privacyPath: "local" | "cloud" = "cloud";

    if (apiKey) {
      rawOutput = await runGeminiTrendSynthesis({
        apiKey,
        model: db.settings.geminiModel,
        prompt,
      });
      modelUsed = db.settings.geminiModel;
      privacyPath = "cloud";
    } else if (ollama.reachable && ollama.modelInstalled) {
      rawOutput = await runLocalTrendSynthesis({
        baseUrl: db.settings.ollamaBaseUrl,
        model: db.settings.ollamaModel,
        prompt,
      });
      modelUsed = `Local ${db.settings.ollamaModel}`;
      privacyPath = "local";
    } else {
      return NextResponse.json(
        {
          error:
            "Connect your Gemini API key (or local MedGemma 2) in Settings to generate longitudinal AI synthesis.",
        },
        { status: 400 }
      );
    }

    const parsed = extractJsonFromText(rawOutput);
    const synthesis: TrendSynthesis = {
      track,
      overallTrajectory:
        typeof parsed?.overallTrajectory === "string"
          ? parsed.overallTrajectory
          : rawOutput.trim() || "Synthesis generated.",
      keyShifts: Array.isArray(parsed?.keyShifts)
        ? parsed.keyShifts.filter((x): x is string => typeof x === "string")
        : [],
      incrementalTimeline: Array.isArray(parsed?.incrementalTimeline)
        ? parsed.incrementalTimeline
            .filter(
              (x): x is Record<string, unknown> =>
                Boolean(x && typeof x === "object")
            )
            .map((item) => ({
              period: String(item.period ?? ""),
              headline: String(item.headline ?? ""),
              changes: Array.isArray(item.changes)
                ? item.changes.filter((c): c is string => typeof c === "string")
                : [],
            }))
            .filter((item) => item.period || item.headline)
        : [],
      watchOuts: Array.isArray(parsed?.watchOuts)
        ? parsed.watchOuts.filter((x): x is string => typeof x === "string")
        : [],
      doctorQuestions: Array.isArray(parsed?.doctorQuestions)
        ? parsed.doctorQuestions.filter((x): x is string => typeof x === "string")
        : [],
      recordIds: matching.map((r) => r.id),
      generatedAt: new Date().toISOString(),
      modelUsed,
      privacyPath,
    };

    db.trendsCache = { ...(db.trendsCache ?? {}), [track]: synthesis };
    await writeDatabase(db);

    return NextResponse.json({
      synthesis,
      trendsCache: db.trendsCache,
    });
  } catch (err) {
    console.error("POST /api/trends failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate trend synthesis.",
      },
      { status: 500 }
    );
  }
}
