import { NextRequest, NextResponse } from "next/server";
import {
  appendChatMessages,
  clearChatMessages,
  generateId,
  getGeminiApiKey,
  readDatabase,
  syncMemoryMarkdownArtifact,
  writeDatabase,
} from "@/lib/store";
import { rankRecordsForQuery } from "@/lib/ai/retrieval";
import { answerCareQuestion } from "@/lib/ai/orchestrator";
import { learnMemoriesFromChatTurn } from "@/lib/ai/memory";
import type {
  ChatCitation,
  ChatMessage,
  MemoryCategory,
  PrivacyMode,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = await readDatabase();
  return NextResponse.json({ messages: db.chatMessages });
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let question = "";
    let modeInput: PrivacyMode | undefined;
    let recordId: string | undefined;
    let thinkingLevel: "medium" | "high" | "xhigh" = "high";
    let enableWebSearch = false;
    let autoLearnMemory = true;
    let attachment:
      | { buffer: Buffer; mimeType: string; fileName: string }
      | undefined;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      question = String(fd.get("question") ?? "").trim();
      modeInput = (String(fd.get("mode") ?? "").trim() as PrivacyMode) || undefined;
      recordId = String(fd.get("recordId") ?? "").trim() || undefined;
      const rawThink = String(fd.get("thinkingLevel") ?? "high").trim();
      if (rawThink === "medium" || rawThink === "high" || rawThink === "xhigh") {
        thinkingLevel = rawThink;
      }
      enableWebSearch = String(fd.get("enableWebSearch") ?? "false") === "true";
      autoLearnMemory = String(fd.get("autoLearnMemory") ?? "true") !== "false";

      const file = fd.get("file");
      if (file && file instanceof File && file.size > 0) {
        if (file.size > 20 * 1024 * 1024) {
          return NextResponse.json(
            { error: "Chat attachment must be smaller than 20 MB." },
            { status: 400 }
          );
        }
        const buf = Buffer.from(await file.arrayBuffer());
        let mime = file.type || "application/octet-stream";
        if (mime === "application/octet-stream" && /\.pdf$/i.test(file.name)) {
          mime = "application/pdf";
        } else if (mime === "application/octet-stream" && /\.png$/i.test(file.name)) {
          mime = "image/png";
        } else if (mime === "application/octet-stream" && /\.jpe?g$/i.test(file.name)) {
          mime = "image/jpeg";
        }
        attachment = { buffer: buf, mimeType: mime, fileName: file.name };
      }
    } else {
      const body = (await req.json()) as {
        question?: string;
        mode?: PrivacyMode;
        recordId?: string;
        thinkingLevel?: "medium" | "high" | "xhigh";
        enableWebSearch?: boolean;
        autoLearnMemory?: boolean;
      };
      question = String(body.question ?? "").trim();
      modeInput = body.mode;
      recordId = body.recordId;
      if (
        body.thinkingLevel === "medium" ||
        body.thinkingLevel === "high" ||
        body.thinkingLevel === "xhigh"
      ) {
        thinkingLevel = body.thinkingLevel;
      }
      enableWebSearch = Boolean(body.enableWebSearch);
      autoLearnMemory = body.autoLearnMemory !== false;
    }

    if (!question && !attachment) {
      return NextResponse.json(
        { error: "Please enter a question or attach a report/photo." },
        { status: 400 }
      );
    }
    const effectiveQuestion =
      question || `Please analyze the attached file (${attachment?.fileName}) in context of all our uploaded medical records.`;

    const db = await readDatabase();
    const mode: PrivacyMode = modeInput || db.settings.defaultMode;
    const apiKey = await getGeminiApiKey();

    let scopedRecords = db.records;
    if (recordId) {
      const target = db.records.find((r) => r.id === recordId);
      if (target) scopedRecords = [target];
    }

    const ranked = await rankRecordsForQuery({
      query: effectiveQuestion,
      records: scopedRecords,
      apiKey,
      useSemantic: mode !== "local_medgemma" && db.settings.useGeminiEmbeddings,
      topK: 8,
    });

    const history = db.chatMessages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const { answer, modelUsed, privacyPath, webCitations, contextSummary } =
      await answerCareQuestion({
        db,
        settings: db.settings,
        mode,
        question: effectiveQuestion,
        rankedRecords: ranked,
        scopedRecordId: recordId,
        history,
        thinkingLevel,
        enableWebSearch,
        attachment,
      });

    const citations: ChatCitation[] = ranked.slice(0, 6).map((r) => ({
      recordId: r.record.id,
      title: r.record.title,
      reportDate: r.record.reportDate,
      category: r.record.category,
      score: r.score,
    }));

    // Auto-learn durable care memories from this conversation turn when enabled
    let learnedSummaries:
      | Array<{ id: string; title: string; category: MemoryCategory }>
      | undefined;

    if (autoLearnMemory && apiKey && privacyPath === "cloud") {
      try {
        const newlyLearned = await learnMemoriesFromChatTurn({
          apiKey,
          patientName: db.settings.patientName,
          userMessage: effectiveQuestion,
          assistantMessage: answer,
          existingMemories: db.memoryArtifacts ?? [],
        });
        if (newlyLearned.length > 0) {
          const latestDb = await readDatabase();
          latestDb.memoryArtifacts = [
            ...newlyLearned,
            ...(latestDb.memoryArtifacts ?? []),
          ];
          await writeDatabase(latestDb);
          await syncMemoryMarkdownArtifact(latestDb);
          learnedSummaries = newlyLearned.map((m) => ({
            id: m.id,
            title: m.title,
            category: m.category,
          }));
        }
      } catch (memErr) {
        console.warn("Auto-learn memory skipped:", memErr);
      }
    }

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: generateId("msg"),
      role: "user",
      content: effectiveQuestion,
      createdAt: now,
      attachmentName: attachment?.fileName,
    };
    const assistantMsg: ChatMessage = {
      id: generateId("msg"),
      role: "assistant",
      content: answer,
      createdAt: new Date().toISOString(),
      modelUsed,
      privacyPath,
      thinkingLevel: privacyPath === "cloud" ? thinkingLevel : undefined,
      searchGrounded: privacyPath === "cloud" ? enableWebSearch : false,
      contextSummary,
      learnedMemories: learnedSummaries,
      citations,
      webCitations: webCitations.length > 0 ? webCitations : undefined,
    };

    const allMessages = await appendChatMessages([userMsg, assistantMsg]);
    const refreshedDb = await readDatabase();

    return NextResponse.json({
      message: assistantMsg,
      messages: allMessages,
      memories: refreshedDb.memoryArtifacts ?? [],
    });
  } catch (err) {
    console.error("POST /api/chat failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not answer your question right now.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  await clearChatMessages();
  return NextResponse.json({ cleared: true });
}
