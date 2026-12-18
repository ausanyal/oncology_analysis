import { GoogleGenAI } from "@google/genai";
import type { GeminiModelId, RecordAnalysis } from "../types";
import {
  ANALYSIS_JSON_SCHEMA,
  MEDICAL_SYSTEM_INSTRUCTION,
  buildDocumentAnalysisPrompt,
  extractJsonFromText,
  normalizeParsedAnalysis,
} from "./prompts";

export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 768;

const INTERACTIONS_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1/interactions";

function createClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

interface InteractionCreatePayload {
  model: GeminiModelId;
  system_instruction: string;
  input: string | Array<Record<string, unknown>>;
  store: boolean;
  response_format?: {
    type: "text";
    mime_type: "application/json";
    schema: Record<string, unknown>;
  };
}

/**
 * Calls the Gemini Interactions API for Gemini 4 models (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`).
 * Uses SDK `ai.interactions.create` when available (@google/genai >= 3.x), and falls back seamlessly
 * to the official v1 Interactions REST endpoint when running on @google/genai 1.x.
 */
async function createGeminiInteraction(
  apiKey: string,
  payload: InteractionCreatePayload
): Promise<string> {
  const ai = createClient(apiKey) as unknown as {
    interactions?: {
      create: (
        body: InteractionCreatePayload
      ) => Promise<{ output_text?: string | null }>;
    };
  };

  if (ai.interactions && typeof ai.interactions.create === "function") {
    const res = await ai.interactions.create(payload);
    return res.output_text ?? "";
  }

  const res = await fetch(INTERACTIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini Interactions API error (${res.status}): ${errText.slice(0, 260)}`
    );
  }

  const data = (await res.json()) as {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }

  if (Array.isArray(data.steps)) {
    const texts: string[] = [];
    for (const step of data.steps) {
      if (step.type === "model_output" && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item.type === "text" && typeof item.text === "string") {
            texts.push(item.text);
          }
        }
      }
    }
    if (texts.length > 0) return texts.join("");
  }

  if (Array.isArray(data.outputs)) {
    const texts = data.outputs
      .filter((o) => o.type === "text" && typeof o.text === "string")
      .map((o) => o.text as string);
    if (texts.length > 0) return texts.join("");
  }

  return "";
}

export async function analyzeDocumentWithGemini(params: {
  apiKey: string;
  model: GeminiModelId;
  patientName: string;
  diagnosisContext?: string;
  title: string;
  category: string;
  reportDate: string;
  mimeType: string;
  fileBuffer?: Buffer;
  rawText?: string;
}): Promise<{
  analysis: RecordAnalysis;
  extractedText?: string;
  extractedReportDate?: string;
  extractedFacility?: string;
}> {
  const promptText = buildDocumentAnalysisPrompt({
    patientName: params.patientName,
    title: params.title,
    category: params.category,
    reportDate: params.reportDate,
    diagnosisContext: params.diagnosisContext,
    rawText: params.fileBuffer ? undefined : params.rawText,
  });

  const inputBlocks: Array<Record<string, unknown>> = [];

  if (params.fileBuffer && params.mimeType === "application/pdf") {
    inputBlocks.push({
      type: "document",
      data: params.fileBuffer.toString("base64"),
      mime_type: "application/pdf",
    });
  } else if (params.fileBuffer && params.mimeType.startsWith("image/")) {
    inputBlocks.push({
      type: "image",
      data: params.fileBuffer.toString("base64"),
      mime_type: params.mimeType,
    });
  }

  inputBlocks.push({
    type: "text",
    text:
      params.fileBuffer && params.rawText
        ? `${promptText}\n\n(Supplemental extracted text if needed):\n${params.rawText.slice(0, 12000)}`
        : promptText,
  });

  // Always pass store: false so sensitive medical documents are not retained server-side
  const outputText = await createGeminiInteraction(params.apiKey, {
    model: params.model,
    system_instruction: MEDICAL_SYSTEM_INSTRUCTION,
    input: inputBlocks,
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: ANALYSIS_JSON_SCHEMA,
    },
  });

  const parsed = extractJsonFromText(outputText);
  if (!parsed) {
    return {
      analysis: {
        plainSummary:
          outputText.trim() ||
          "Gemini analyzed the document but returned an unexpected format.",
        keyFindings: [],
        labValues: [],
        glossary: [],
        doctorQuestions: [],
        urgencyNote: null,
        analyzedAt: new Date().toISOString(),
        analyzedBy: params.model,
        privacyPath: "cloud",
      },
    };
  }

  return normalizeParsedAnalysis(parsed, params.model, "cloud");
}

/**
 * Generates a 768-dim Matryoshka multimodal embedding with `gemini-embedding-2`.
 * Supports images and <= 6 page PDFs natively alongside text, and uses the recommended
 * `title: {title} | text: {content}` asymmetric format for text-only documents.
 */
export async function embedRecordWithGemini(params: {
  apiKey: string;
  title: string;
  textContent: string;
  mimeType?: string;
  fileBuffer?: Buffer;
  pdfPageCount?: number;
}): Promise<number[] | undefined> {
  const ai = createClient(params.apiKey);

  const canAttachImage =
    params.fileBuffer &&
    params.mimeType &&
    (params.mimeType === "image/png" || params.mimeType === "image/jpeg") &&
    params.fileBuffer.length <= 15 * 1024 * 1024;

  const canAttachPdf =
    params.fileBuffer &&
    params.mimeType === "application/pdf" &&
    (params.pdfPageCount ?? 99) > 0 &&
    (params.pdfPageCount ?? 99) <= 6 &&
    params.fileBuffer.length <= 15 * 1024 * 1024;

  const trimmedText = params.textContent.trim().slice(0, 16000);

  let contents: unknown;
  if (canAttachImage || canAttachPdf) {
    const parts: unknown[] = [];
    if (trimmedText) {
      parts.push(`${params.title}\n${trimmedText.slice(0, 6000)}`);
    } else {
      parts.push(params.title);
    }
    parts.push({
      inlineData: {
        mimeType: params.mimeType!,
        data: params.fileBuffer!.toString("base64"),
      },
    });
    contents = parts;
  } else {
    contents = `title: ${params.title || "none"} | text: ${trimmedText || params.title}`;
  }

  const response = await ai.models.embedContent({
    model: GEMINI_EMBEDDING_MODEL,
    contents: contents as never,
    config: {
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  });

  const values = response.embeddings?.[0]?.values;
  return Array.isArray(values) && values.length > 0 ? values : undefined;
}

export async function embedQueryWithGemini(params: {
  apiKey: string;
  query: string;
}): Promise<number[] | undefined> {
  const ai = createClient(params.apiKey);
  const formattedQuery = `task: search result | query: ${params.query.trim()}`;

  const response = await ai.models.embedContent({
    model: GEMINI_EMBEDDING_MODEL,
    contents: formattedQuery,
    config: {
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  });

  const values = response.embeddings?.[0]?.values;
  return Array.isArray(values) && values.length > 0 ? values : undefined;
}

export async function answerQuestionWithGemini(params: {
  apiKey: string;
  model: GeminiModelId;
  patientName: string;
  diagnosisContext?: string;
  question: string;
  contextText: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<string> {
  const historySnippet = params.history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Family" : "Assistant"}: ${m.content}`)
    .join("\n\n");

  const prompt = [
    `Patient: ${params.patientName}`,
    params.diagnosisContext?.trim()
      ? `Care Context: ${params.diagnosisContext.trim()}`
      : "",
    `\n--- RELEVANT MEDICAL RECORDS (GROUND TRUTH) ---\n${params.contextText}`,
    historySnippet ? `\n--- RECENT CONVERSATION ---\n${historySnippet}` : "",
    `\n--- FAMILY QUESTION ---\n${params.question}`,
    `\nAnswer warmly, clearly, and accurately based strictly on the records above. Cite specific report titles and dates inline (e.g., [Report Title, YYYY-MM-DD]). If the records do not contain enough information to answer part of the question, state that clearly and suggest what to ask ${params.patientName}'s oncologist.`,
  ]
    .filter(Boolean)
    .join("\n");

  const outputText = await createGeminiInteraction(params.apiKey, {
    model: params.model,
    system_instruction: MEDICAL_SYSTEM_INSTRUCTION,
    input: prompt,
    store: false,
  });

  return (
    outputText.trim() ||
    "I could not generate a response right now. Please try again."
  );
}
