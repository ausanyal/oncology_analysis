import { NextRequest, NextResponse } from "next/server";
import {
  appendChatMessages,
  clearChatMessages,
  generateId,
  getGeminiApiKey,
  readDatabase,
} from "@/lib/store";
import { rankRecordsForQuery } from "@/lib/ai/retrieval";
import { answerCareQuestion } from "@/lib/ai/orchestrator";
import type { ChatCitation, ChatMessage, PrivacyMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = await readDatabase();
  return NextResponse.json({ messages: db.chatMessages });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      question?: string;
      mode?: PrivacyMode;
      recordId?: string;
    };
    const question = String(body.question ?? "").trim();
    if (!question) {
      return NextResponse.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const db = await readDatabase();
    const mode: PrivacyMode = body.mode || db.settings.defaultMode;
    const apiKey = await getGeminiApiKey();

    let scopedRecords = db.records;
    if (body.recordId) {
      const target = db.records.find((r) => r.id === body.recordId);
      if (target) scopedRecords = [target];
    }

    const ranked = await rankRecordsForQuery({
      query: question,
      records: scopedRecords,
      apiKey,
      useSemantic: mode !== "local_medgemma" && db.settings.useGeminiEmbeddings,
      topK: 6,
    });

    const history = db.chatMessages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const { answer, modelUsed, privacyPath } = await answerCareQuestion({
      settings: db.settings,
      mode,
      question,
      rankedRecords: ranked,
      history,
    });

    const citations: ChatCitation[] = ranked.map((r) => ({
      recordId: r.record.id,
      title: r.record.title,
      reportDate: r.record.reportDate,
      category: r.record.category,
      score: r.score,
    }));

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: generateId("msg"),
      role: "user",
      content: question,
      createdAt: now,
    };
    const assistantMsg: ChatMessage = {
      id: generateId("msg"),
      role: "assistant",
      content: answer,
      createdAt: new Date().toISOString(),
      modelUsed,
      privacyPath,
      citations,
    };

    const allMessages = await appendChatMessages([userMsg, assistantMsg]);

    return NextResponse.json({
      message: assistantMsg,
      messages: allMessages,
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
