import { GoogleGenAI } from "@google/genai";
import type { GeminiModelId, RecordAnalysis, WebCitation } from "../types";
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
  generation_config?: {
    thinking_level?: "low" | "medium" | "high" | "xhigh";
  };
  tools?: Array<{ type: "google_search" }>;
  response_format?: {
    type: "text";
    mime_type: "application/json";
    schema: Record<string, unknown>;
  };
}

interface InteractionResult {
  text: string;
  webCitations: WebCitation[];
}

function extractWebCitationsFromResponse(data: Record<string, unknown>): WebCitation[] {
  const seen = new Set<string>();
  const citations: WebCitation[] = [];

  const pushCitation = (title: unknown, url: unknown) => {
    const u = typeof url === "string" ? url.trim() : "";
    if (!u || seen.has(u)) return;
    seen.add(u);
    citations.push({
      title:
        typeof title === "string" && title.trim()
          ? title.trim()
          : u.replace(/^https?:\/\//, "").slice(0, 60),
      url: u,
    });
  };

  const steps = Array.isArray(data.steps) ? data.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    const content = Array.isArray((step as Record<string, unknown>).content)
      ? ((step as Record<string, unknown>).content as Array<Record<string, unknown>>)
      : [];
    for (const part of content) {
      const annotations = Array.isArray(part.annotations)
        ? (part.annotations as Array<Record<string, unknown>>)
        : [];
      for (const ann of annotations) {
        if (ann.type === "url_citation" || ann.url) {
          pushCitation(ann.title, ann.url);
        }
      }
    }
  }

  return citations.slice(0, 8);
}

/**
 * Calls the Gemini Interactions API for Gemini 4 models (`gemini-4-neon`, `gemini-4-carbon`, `gemini-4-hydrogen`).
 * Uses SDK `ai.interactions.create` when available (@google/genai >= 3.x), and falls back seamlessly
 * to the official v1 Interactions REST endpoint when running on @google/genai 1.x.
 */
async function createGeminiInteraction(
  apiKey: string,
  payload: InteractionCreatePayload
): Promise<InteractionResult> {
  const ai = createClient(apiKey) as unknown as {
    interactions?: {
      create: (
        body: InteractionCreatePayload
      ) => Promise<Record<string, unknown> & { output_text?: string | null }>;
    };
  };

  if (ai.interactions && typeof ai.interactions.create === "function") {
    const res = await ai.interactions.create(payload);
    return {
      text: res.output_text ?? "",
      webCitations: extractWebCitationsFromResponse(res),
    };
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

  const data = (await res.json()) as Record<string, unknown> & {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  const webCitations = extractWebCitationsFromResponse(data);

  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return { text: data.output_text, webCitations };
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
    if (texts.length > 0) return { text: texts.join(""), webCitations };
  }

  if (Array.isArray(data.outputs)) {
    const texts = data.outputs
      .filter((o) => o.type === "text" && typeof o.text === "string")
      .map((o) => o.text as string);
    if (texts.length > 0) return { text: texts.join(""), webCitations };
  }

  return { text: "", webCitations };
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
  const { text: outputText } = await createGeminiInteraction(params.apiKey, {
    model: params.model,
    system_instruction: MEDICAL_SYSTEM_INSTRUCTION,
    input: inputBlocks,
    store: false,
    generation_config: {
      thinking_level: params.model === "gemini-4-carbon" ? "medium" : "high",
    },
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
  thinkingLevel?: "medium" | "high" | "xhigh";
  enableWebSearch?: boolean;
  attachment?: { buffer: Buffer; mimeType: string; fileName: string };
}): Promise<{ answer: string; webCitations: WebCitation[] }> {
  const historySnippet = params.history
    .slice(-8)
    .map((m) => `${m.role === "user" ? "Family" : "Assistant"}: ${m.content}`)
    .join("\n\n");

  const prompt = [
    `ROLE: Multidisciplinary Oncology Tumor Board Synthesizer & Family Copilot for ${params.patientName}.`,
    `You have the COMPLETE longitudinal chart: curated Care Memories, active Care Plan & Weight/Medication logs, Master Lab Matrix across all dates, saved Longitudinal Trend Artifacts, full Document Index, and deep verbatim source excerpts.`,
    `\n${params.contextText}`,
    historySnippet ? `\n=== RECENT CONVERSATION ===\n${historySnippet}` : "",
    `\n=== FAMILY QUESTION ===\n${params.question}`,
    `\nCLINICAL SYNTHESIS & RESPONSE FRAMEWORK:
1. **Bottom-Line Takeaway First:** Start with 2–3 calm, direct sentences answering the core question clearly.
2. **Cross-Document Evidence & Longitudinal Trajectory:** Synthesize across Blood Reports, PET-CT Scans, Discharge Summaries, Pathology/NGS, Weight, and Care Memories — never analyze a single number in isolation. Cite exact sources inline as [Report Title, YYYY-MM-DD]. Use clean Markdown tables when comparing multiple dates or lab markers.
3. **Clinical Meaning & Safety Check:** Explain what is reassuring vs what warrants attention (covering immunotherapy irAEs, organ reserve/elderly renal clearance, drug-drug interactions, or tracer caveats where relevant). Clearly distinguish active cancer findings from benign reactive or age-related findings.
4. **Actionable Next Steps & Questions for the Oncologist:** Close with 2–4 specific, high-yield questions or preparation items tailored to ${params.patientName}'s exact situation (and clearly flag any red-flag symptoms that merit prompt clinic contact).
5. Honor all curated Care Memories and personal preferences above.`,
  ]
    .filter(Boolean)
    .join("\n");

  let input: string | Array<Record<string, unknown>> = prompt;
  if (params.attachment) {
    const blocks: Array<Record<string, unknown>> = [];
    if (params.attachment.mimeType === "application/pdf") {
      blocks.push({
        type: "document",
        data: params.attachment.buffer.toString("base64"),
        mime_type: "application/pdf",
      });
    } else if (params.attachment.mimeType.startsWith("image/")) {
      blocks.push({
        type: "image",
        data: params.attachment.buffer.toString("base64"),
        mime_type: params.attachment.mimeType,
      });
    }
    blocks.push({
      type: "text",
      text: `(User attached a live file in this chat turn: ${params.attachment.fileName})\n\n${prompt}`,
    });
    input = blocks;
  }

  const effectiveThinking =
    params.model === "gemini-4-carbon" && params.thinkingLevel === "xhigh"
      ? "high"
      : params.thinkingLevel ?? "high";

  const { text, webCitations } = await createGeminiInteraction(params.apiKey, {
    model: params.model,
    system_instruction: MEDICAL_SYSTEM_INSTRUCTION,
    input,
    store: false,
    generation_config: { thinking_level: effectiveThinking },
    tools: params.enableWebSearch ? [{ type: "google_search" }] : undefined,
  });

  return {
    answer:
      text.trim() ||
      "I could not generate a response right now. Please try again.",
    webCitations,
  };
}
