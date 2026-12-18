import { NextRequest, NextResponse } from "next/server";
import {
  generateId,
  readDatabase,
  readUploadedFile,
  removeRecord,
  updateRecord,
} from "@/lib/store";
import { extractTextFromPdf } from "@/lib/pdf";
import { analyzeRecordHybrid } from "@/lib/ai/orchestrator";
import type { MedicalRecord, PrivacyMode, RecordCategory } from "@/lib/types";

export const runtime = "nodejs";

function serializeRecord(rec: MedicalRecord) {
  const { embedding, ...rest } = rec;
  return {
    ...rest,
    hasEmbedding: Array.isArray(embedding) && embedding.length > 0,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const { id } = context.params;
  const db = await readDatabase();
  const record = db.records.find((r) => r.id === id);
  if (!record) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }
  return NextResponse.json({ record: serializeRecord(record) });
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const { id } = context.params;
    const body = (await req.json()) as Record<string, unknown>;
    const db = await readDatabase();
    const existing = db.records.find((r) => r.id === id);
    if (!existing) {
      return NextResponse.json({ error: "Record not found." }, { status: 404 });
    }

    if (body.action === "reanalyze") {
      const mode = (body.mode as PrivacyMode) || db.settings.defaultMode;
      let fileBuffer: Buffer | undefined;
      let pdfPageCount: number | undefined;
      if (existing.storedFileName) {
        try {
          fileBuffer = await readUploadedFile(existing.storedFileName);
          if (existing.mimeType === "application/pdf") {
            const pdfRes = await extractTextFromPdf(fileBuffer);
            pdfPageCount = pdfRes.pageCount;
          }
        } catch {
          fileBuffer = undefined;
        }
      }

      const { analysis, finalRawText, embedding, embeddingModel, warning } =
        await analyzeRecordHybrid({
          settings: db.settings,
          mode,
          title: existing.title,
          category: existing.category,
          reportDate: existing.reportDate,
          mimeType: existing.mimeType,
          fileBuffer,
          rawText: existing.rawText,
          pdfPageCount,
        });

      // Preserve user's previously saved doctor questions
      const savedExisting = existing.analysis.doctorQuestions.filter(
        (q) => q.savedForVisit
      );
      const mergedQuestions = [
        ...savedExisting,
        ...analysis.doctorQuestions.filter(
          (nq) =>
            !savedExisting.some(
              (sq) => sq.question.toLowerCase() === nq.question.toLowerCase()
            )
        ),
      ];
      analysis.doctorQuestions = mergedQuestions;

      const updated = await updateRecord(id, (rec) => ({
        ...rec,
        rawText: finalRawText || rec.rawText,
        analysis,
        embedding: embedding ?? rec.embedding,
        embeddingModel: embeddingModel ?? rec.embeddingModel,
      }));

      return NextResponse.json({
        record: updated ? serializeRecord(updated) : null,
        warning,
      });
    }

    if (body.action === "toggle_question" && typeof body.questionId === "string") {
      const qId = body.questionId;
      const field = body.field === "asked" ? "asked" : "savedForVisit";
      const updated = await updateRecord(id, (rec) => ({
        ...rec,
        analysis: {
          ...rec.analysis,
          doctorQuestions: rec.analysis.doctorQuestions.map((q) =>
            q.id === qId ? { ...q, [field]: !q[field] } : q
          ),
        },
      }));
      return NextResponse.json({
        record: updated ? serializeRecord(updated) : null,
      });
    }

    if (body.action === "add_question" && typeof body.question === "string") {
      const qText = body.question.trim();
      if (!qText) {
        return NextResponse.json(
          { error: "Question cannot be empty." },
          { status: 400 }
        );
      }
      const updated = await updateRecord(id, (rec) => ({
        ...rec,
        analysis: {
          ...rec.analysis,
          doctorQuestions: [
            {
              id: generateId("dq"),
              question: qText,
              reason:
                typeof body.reason === "string" && body.reason.trim()
                  ? body.reason.trim()
                  : "Added by family",
              savedForVisit: true,
            },
            ...rec.analysis.doctorQuestions,
          ],
        },
      }));
      return NextResponse.json({
        record: updated ? serializeRecord(updated) : null,
      });
    }

    // General metadata edit
    const updated = await updateRecord(id, (rec) => ({
      ...rec,
      title:
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : rec.title,
      category:
        typeof body.category === "string"
          ? (body.category as RecordCategory)
          : rec.category,
      reportDate:
        typeof body.reportDate === "string" && body.reportDate.trim()
          ? body.reportDate.trim()
          : rec.reportDate,
      facility:
        typeof body.facility === "string" ? body.facility.trim() : rec.facility,
      doctorName:
        typeof body.doctorName === "string"
          ? body.doctorName.trim()
          : rec.doctorName,
      caregiverNotes:
        typeof body.caregiverNotes === "string"
          ? body.caregiverNotes.trim()
          : rec.caregiverNotes,
    }));

    return NextResponse.json({
      record: updated ? serializeRecord(updated) : null,
    });
  } catch (err) {
    console.error("PATCH /api/records/[id] failed:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to update record.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const { id } = context.params;
  const ok = await removeRecord(id);
  if (!ok) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
