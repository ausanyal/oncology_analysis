import type {
  AppSettings,
  DatabaseState,
  PrivacyMode,
  RecordAnalysis,
  WebCitation,
} from "../types";
import { getGeminiApiKey } from "../store";
import {
  GEMINI_EMBEDDING_MODEL,
  analyzeDocumentWithGemini,
  answerQuestionWithGemini,
  embedRecordWithGemini,
} from "./gemini";
import {
  analyzeDocumentWithMedGemma,
  answerQuestionWithMedGemma,
  checkOllamaHealth,
} from "./medgemma";
import type { RankedRecord } from "./retrieval";
import { buildFullChartContext, buildGroundedContext } from "./retrieval";

function buildFallbackAnalysis(rawText: string, reason: string): RecordAnalysis {
  const preview = rawText.trim().slice(0, 420);
  return {
    plainSummary: preview
      ? `Record saved locally. Connect local MedGemma 2 (Ollama) or add a Gemini API key in Settings to generate a full clinical summary. (${reason})`
      : `File saved locally. Connect local MedGemma 2 (Ollama) or add a Gemini API key in Settings to analyze this document. (${reason})`,
    keyFindings: preview
      ? [
          "Document text was extracted and indexed for local keyword search.",
          "Click 'Re-analyze' once MedGemma 2 or Gemini 4 is connected.",
        ]
      : ["Original file is safely stored on your Mac and ready to analyze once a model is connected."],
    labValues: [],
    glossary: [],
    doctorQuestions: [
      {
        id: `dq_fb_${Date.now()}`,
        question: "Could you walk us through the most important results in this report and how they affect the next step of treatment?",
        reason: "General starter question while AI analysis is pending.",
        savedForVisit: false,
      },
    ],
    urgencyNote: null,
    analyzedAt: new Date().toISOString(),
    analyzedBy: "Stored Offline (Pending AI)",
    privacyPath: "fallback",
  };
}

export async function analyzeRecordHybrid(params: {
  settings: AppSettings;
  mode: PrivacyMode;
  title: string;
  category: string;
  reportDate: string;
  mimeType: string;
  fileBuffer?: Buffer;
  rawText: string;
  pdfPageCount?: number;
}): Promise<{
  analysis: RecordAnalysis;
  finalRawText: string;
  extractedReportDate?: string;
  extractedFacility?: string;
  embedding?: number[];
  embeddingModel?: string;
  warning?: string;
}> {
  const apiKey = await getGeminiApiKey();
  const isCloudRun = Boolean(process.env.K_SERVICE);
  const ollamaHealth = isCloudRun
    ? {
        reachable: false,
        baseUrl: params.settings.ollamaBaseUrl,
        configuredModel: params.settings.ollamaModel,
        modelInstalled: false,
        availableModels: [],
      }
    : await checkOllamaHealth(
        params.settings.ollamaBaseUrl,
        params.settings.ollamaModel
      );
  const ollamaReady = ollamaHealth.reachable && ollamaHealth.modelInstalled;
  const geminiReady = Boolean(apiKey);

  let analysis: RecordAnalysis | null = null;
  let extractedText: string | undefined;
  let extractedReportDate: string | undefined;
  let extractedFacility: string | undefined;
  let warning: string | undefined;

  const isPdf = params.mimeType === "application/pdf";

  const tryLocal = async () => {
    const res = await analyzeDocumentWithMedGemma({
      baseUrl: params.settings.ollamaBaseUrl,
      model: params.settings.ollamaModel,
      patientName: params.settings.patientName,
      diagnosisContext: params.settings.diagnosisContext,
      title: params.title,
      category: params.category,
      reportDate: params.reportDate,
      mimeType: params.mimeType,
      fileBuffer: params.fileBuffer,
      rawText: params.rawText,
    });
    analysis = res.analysis;
    extractedText = res.extractedText;
    extractedReportDate = res.extractedReportDate;
    extractedFacility = res.extractedFacility;
  };

  const tryCloud = async () => {
    if (!apiKey) throw new Error("Gemini API key is not configured.");
    const res = await analyzeDocumentWithGemini({
      apiKey,
      model: params.settings.geminiModel,
      patientName: params.settings.patientName,
      diagnosisContext: params.settings.diagnosisContext,
      title: params.title,
      category: params.category,
      reportDate: params.reportDate,
      mimeType: params.mimeType,
      fileBuffer: params.fileBuffer,
      rawText: params.rawText,
    });
    analysis = res.analysis;
    extractedText = res.extractedText;
    extractedReportDate = res.extractedReportDate;
    extractedFacility = res.extractedFacility;
  };

  if (params.mode === "local_medgemma") {
    if (ollamaReady) {
      try {
        await tryLocal();
      } catch (err) {
        warning = err instanceof Error ? err.message : "Local MedGemma 2 failed.";
      }
    } else {
      warning = ollamaHealth.reachable
        ? `Model '${params.settings.ollamaModel}' is not pulled in Ollama yet. Run: ollama pull ${params.settings.ollamaModel}`
        : "Ollama is not running locally. Record was saved privately on disk.";
    }
  } else if (params.mode === "cloud_gemini") {
    if (geminiReady) {
      try {
        await tryCloud();
      } catch (err) {
        warning = err instanceof Error ? err.message : "Gemini 4 API call failed.";
      }
    } else {
      warning = "GEMINI_API_KEY is not set yet. Open Settings to add your key.";
    }
  } else {
    // Hybrid mode:
    // - Prefer local MedGemma 2 for text & images when available (private!)
    // - Prefer Gemini 4 for scanned/dense PDFs without extracted text, or if Ollama isn't running yet
    const needsCloudPdfVision = isPdf && params.rawText.trim().length < 80;
    if (ollamaReady && !needsCloudPdfVision) {
      try {
        await tryLocal();
      } catch (err) {
        if (geminiReady) {
          warning = `Local MedGemma had an issue; fell back to ${params.settings.geminiModel}.`;
          try {
            await tryCloud();
          } catch (cloudErr) {
            warning =
              cloudErr instanceof Error ? cloudErr.message : "Both local and cloud analysis failed.";
          }
        } else {
          warning = err instanceof Error ? err.message : "Local MedGemma failed.";
        }
      }
    } else if (geminiReady) {
      try {
        await tryCloud();
      } catch (err) {
        if (ollamaReady) {
          warning = `Gemini API error; fell back to local ${params.settings.ollamaModel}.`;
          try {
            await tryLocal();
          } catch (localErr) {
            warning =
              localErr instanceof Error ? localErr.message : "Both cloud and local analysis failed.";
          }
        } else {
          warning = err instanceof Error ? err.message : "Gemini API call failed.";
        }
      }
    } else {
      warning =
        "No AI model connected yet — record saved locally. Connect Ollama (MedGemma 2) or add a Gemini API key in Settings.";
    }
  }

  const finalRawText =
    params.rawText.trim().length >= 30
      ? params.rawText.trim()
      : extractedText?.trim() || params.rawText.trim();

  if (!analysis) {
    analysis = buildFallbackAnalysis(finalRawText, warning || "AI offline");
  }

  // Generate `gemini-embedding-2` vector when allowed (hybrid or cloud_gemini, never local_medgemma)
  let embedding: number[] | undefined;
  let embeddingModel: string | undefined;
  const allowCloudEmbedding =
    params.mode !== "local_medgemma" &&
    params.settings.useGeminiEmbeddings &&
    Boolean(apiKey);

  if (allowCloudEmbedding && apiKey) {
    try {
      const textForEmbed = [
        params.title,
        analysis.plainSummary,
        analysis.keyFindings.join(" "),
        analysis.labValues
          .map((l) => `${l.name} ${l.value} ${l.unit ?? ""} ${l.status}`)
          .join(" "),
        finalRawText,
      ]
        .filter(Boolean)
        .join("\n");

      embedding = await embedRecordWithGemini({
        apiKey,
        title: params.title,
        textContent: textForEmbed,
        mimeType: params.mimeType,
        fileBuffer: params.fileBuffer,
        pdfPageCount: params.pdfPageCount,
      });
      if (embedding) {
        embeddingModel = GEMINI_EMBEDDING_MODEL;
      }
    } catch (err) {
      console.warn("Embedding generation skipped:", err);
    }
  }

  return {
    analysis,
    finalRawText,
    extractedReportDate,
    extractedFacility,
    embedding,
    embeddingModel,
    warning,
  };
}

export async function answerCareQuestion(params: {
  db: DatabaseState;
  settings: AppSettings;
  mode: PrivacyMode;
  question: string;
  rankedRecords: RankedRecord[];
  scopedRecordId?: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  thinkingLevel?: "medium" | "high" | "xhigh";
  enableWebSearch?: boolean;
  attachment?: { buffer: Buffer; mimeType: string; fileName: string };
}): Promise<{
  answer: string;
  modelUsed: string;
  privacyPath: "local" | "cloud";
  webCitations: WebCitation[];
  contextSummary: string;
}> {
  const apiKey = await getGeminiApiKey();
  const isCloudRun = Boolean(process.env.K_SERVICE);
  const ollamaHealth = isCloudRun
    ? { reachable: false, modelInstalled: false }
    : await checkOllamaHealth(
        params.settings.ollamaBaseUrl,
        params.settings.ollamaModel
      );
  const ollamaReady = ollamaHealth.reachable && ollamaHealth.modelInstalled;

  const { contextText: fullChartContext, contextSummary } =
    buildFullChartContext({
      db: params.db,
      rankedRecords: params.rankedRecords,
      scopedRecordId: params.scopedRecordId,
    });

  const localContextText = buildGroundedContext(params.rankedRecords);

  const runLocal = async () => {
    const answer = await answerQuestionWithMedGemma({
      baseUrl: params.settings.ollamaBaseUrl,
      model: params.settings.ollamaModel,
      patientName: params.settings.patientName,
      diagnosisContext: params.settings.diagnosisContext,
      question: params.question,
      contextText: localContextText,
      history: params.history,
    });
    return {
      answer,
      modelUsed: `Local ${params.settings.ollamaModel}`,
      privacyPath: "local" as const,
      webCitations: [] as WebCitation[],
      contextSummary: `Local RAG (${params.rankedRecords.length} matched reports)`,
    };
  };

  const runCloud = async () => {
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured. Add it in Settings.");
    }
    const { answer, webCitations } = await answerQuestionWithGemini({
      apiKey,
      model: params.settings.geminiModel,
      patientName: params.settings.patientName,
      diagnosisContext: params.settings.diagnosisContext,
      question: params.question,
      contextText: fullChartContext,
      history: params.history,
      thinkingLevel: params.thinkingLevel ?? "high",
      enableWebSearch: params.enableWebSearch,
      attachment: params.attachment,
    });
    return {
      answer,
      modelUsed: params.settings.geminiModel,
      privacyPath: "cloud" as const,
      webCitations,
      contextSummary,
    };
  };

  if (params.mode === "local_medgemma") {
    if (!ollamaReady) {
      throw new Error(
        ollamaHealth.reachable
          ? `MedGemma 2 ('${params.settings.ollamaModel}') is not installed in Ollama yet. Run: ollama pull ${params.settings.ollamaModel}`
          : "Ollama is not running locally. Switch to Gemini 4 Neon for Full-Chart Q&A."
      );
    }
    return runLocal();
  }

  if (params.mode === "cloud_gemini") {
    return runCloud();
  }

  // Hybrid: on Cloud Run or when Web Search / xHigh / Attachment is requested, use Gemini 4 Neon Full-Chart directly
  if (
    apiKey &&
    (isCloudRun ||
      params.enableWebSearch ||
      params.thinkingLevel === "xhigh" ||
      Boolean(params.attachment))
  ) {
    return runCloud();
  }

  if (apiKey) {
    // Prefer Gemini 4 Neon Full-Chart in hybrid mode for cross-document synthesis; fall back to local if cloud fails
    try {
      return await runCloud();
    } catch (err) {
      if (ollamaReady) return runLocal();
      throw err;
    }
  }

  if (ollamaReady) {
    return runLocal();
  }

  throw new Error(
    "Neither a Gemini API key nor local MedGemma 2 (Ollama) is configured yet. Open Settings (top right) to connect one."
  );
}
