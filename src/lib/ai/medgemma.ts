import type { RecordAnalysis } from "../types";
import {
  MEDICAL_SYSTEM_INSTRUCTION,
  buildDocumentAnalysisPrompt,
  extractJsonFromText,
  normalizeParsedAnalysis,
} from "./prompts";

export interface OllamaHealth {
  reachable: boolean;
  baseUrl: string;
  configuredModel: string;
  modelInstalled: boolean;
  availableModels: string[];
  error?: string;
}

function cleanBaseUrl(url: string): string {
  return (url || "http://localhost:11434").replace(/\/+$/, "");
}

export async function checkOllamaHealth(
  baseUrl: string,
  configuredModel: string
): Promise<OllamaHealth> {
  const url = cleanBaseUrl(baseUrl);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${url}/api/tags`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        reachable: false,
        baseUrl: url,
        configuredModel,
        modelInstalled: false,
        availableModels: [],
        error: `Ollama returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      models?: Array<{ name?: string; model?: string }>;
    };
    const availableModels = (data.models ?? [])
      .map((m) => m.name || m.model || "")
      .filter(Boolean);

    const targetLower = configuredModel.toLowerCase();
    const targetBase = targetLower.split(":")[0];
    const modelInstalled = availableModels.some((m) => {
      const lower = m.toLowerCase();
      return (
        lower === targetLower ||
        lower.startsWith(`${targetBase}:`) ||
        lower === targetBase
      );
    });

    return {
      reachable: true,
      baseUrl: url,
      configuredModel,
      modelInstalled,
      availableModels,
    };
  } catch (err) {
    return {
      reachable: false,
      baseUrl: url,
      configuredModel,
      modelInstalled: false,
      availableModels: [],
      error:
        err instanceof Error
          ? "Ollama is not running locally on this Mac yet."
          : "Unable to reach Ollama.",
    };
  }
}

export async function analyzeDocumentWithMedGemma(params: {
  baseUrl: string;
  model: string;
  patientName: string;
  diagnosisContext?: string;
  title: string;
  category: string;
  reportDate: string;
  mimeType: string;
  fileBuffer?: Buffer;
  rawText: string;
}): Promise<{
  analysis: RecordAnalysis;
  extractedText?: string;
  extractedReportDate?: string;
  extractedFacility?: string;
}> {
  const url = cleanBaseUrl(params.baseUrl);
  const isImage = Boolean(params.fileBuffer && params.mimeType.startsWith("image/"));

  const prompt = `${buildDocumentAnalysisPrompt({
    patientName: params.patientName,
    title: params.title,
    category: params.category,
    reportDate: params.reportDate,
    diagnosisContext: params.diagnosisContext,
    rawText: params.rawText,
  })}

Output strict JSON with this exact structure (no markdown fences):
{
  "plainSummary": "2-4 plain English sentences",
  "keyFindings": ["bullet 1", "bullet 2"],
  "labValues": [
    {
      "name": "Hemoglobin",
      "value": "11.4",
      "numericValue": 11.4,
      "unit": "g/dL",
      "referenceRange": "13.0-17.0",
      "status": "normal|high|low|critical|watch|unknown",
      "note": "optional brief note"
    }
  ],
  "glossary": [{ "term": "Medical Term", "explanation": "Plain English explanation" }],
  "doctorQuestions": [{ "question": "Question for oncologist?", "reason": "Why it helps" }],
  "urgencyNote": null,
  "extractedText": "clean extracted text from image or document"
}`;

  const userMessage: Record<string, unknown> = {
    role: "user",
    content: prompt,
  };
  if (isImage && params.fileBuffer) {
    userMessage.images = [params.fileBuffer.toString("base64")];
  }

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
        userMessage,
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Local MedGemma (${params.model}) failed (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const data = (await res.json()) as {
    message?: { content?: string };
  };
  const content = data.message?.content ?? "";
  const parsed = extractJsonFromText(content);

  if (!parsed) {
    return {
      analysis: {
        plainSummary:
          content.trim() ||
          "Local MedGemma 2 completed analysis without structured JSON.",
        keyFindings: [],
        labValues: [],
        glossary: [],
        doctorQuestions: [],
        urgencyNote: null,
        analyzedAt: new Date().toISOString(),
        analyzedBy: `Local ${params.model}`,
        privacyPath: "local",
      },
    };
  }

  return normalizeParsedAnalysis(parsed, `Local ${params.model}`, "local");
}

export async function answerQuestionWithMedGemma(params: {
  baseUrl: string;
  model: string;
  patientName: string;
  diagnosisContext?: string;
  question: string;
  contextText: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<string> {
  const url = cleanBaseUrl(params.baseUrl);

  const messages: Array<{ role: string; content: string }> = [
    {
      role: "system",
      content: `${MEDICAL_SYSTEM_INSTRUCTION}\n\nPatient: ${params.patientName}${
        params.diagnosisContext?.trim()
          ? `\nCare Context: ${params.diagnosisContext.trim()}`
          : ""
      }\n\nUse ONLY the medical records provided below. Always cite report titles and dates inline like [Report Title, YYYY-MM-DD].`,
    },
    ...params.history.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    {
      role: "user",
      content: `--- RELEVANT MEDICAL RECORDS ---\n${params.contextText}\n\n--- QUESTION ---\n${params.question}`,
    },
  ];

  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      stream: false,
      options: { temperature: 0.25 },
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Local MedGemma (${params.model}) error (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const data = (await res.json()) as { message?: { content?: string } };
  return (
    data.message?.content?.trim() ||
    "Local MedGemma did not return a response. Please verify the model is loaded."
  );
}
