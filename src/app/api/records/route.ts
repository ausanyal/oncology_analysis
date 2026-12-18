import { NextRequest, NextResponse } from "next/server";
import {
  addRecord,
  generateId,
  readDatabase,
  saveUploadedFile,
} from "@/lib/store";
import { extractTextFromPdf } from "@/lib/pdf";
import { analyzeRecordHybrid } from "@/lib/ai/orchestrator";
import type { MedicalRecord, PrivacyMode, RecordCategory } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serializeRecord(rec: MedicalRecord) {
  const { embedding, ...rest } = rec;
  return {
    ...rest,
    hasEmbedding: Array.isArray(embedding) && embedding.length > 0,
  };
}

export async function GET() {
  try {
    const db = await readDatabase();
    return NextResponse.json({
      records: db.records.map(serializeRecord),
    });
  } catch (err) {
    console.error("GET /api/records failed:", err);
    return NextResponse.json(
      { error: "Failed to read medical records." },
      { status: 500 }
    );
  }
}

const VALID_CATEGORIES = new Set<RecordCategory>([
  "lab_report",
  "pathology",
  "imaging",
  "prescription",
  "visit_summary",
  "other",
]);

const VALID_MODES = new Set<PrivacyMode>([
  "hybrid",
  "local_medgemma",
  "cloud_gemini",
]);

export async function POST(req: NextRequest) {
  try {
    const db = await readDatabase();
    const formData = await req.formData();

    const file = formData.get("file");
    const rawTitle = String(formData.get("title") ?? "").trim();
    const rawCategory = String(formData.get("category") ?? "lab_report") as RecordCategory;
    const rawDateInput = String(formData.get("reportDate") ?? "").trim();
    const reportDate = rawDateInput || new Date().toISOString().slice(0, 10);
    const dateWasAutoDefault = String(formData.get("autoDetectDate") ?? "false") === "true";
    const facility = String(formData.get("facility") ?? "").trim();
    const doctorName = String(formData.get("doctorName") ?? "").trim();
    const caregiverNotes = String(formData.get("caregiverNotes") ?? "").trim();
    const pastedText = String(formData.get("pastedText") ?? "").trim();
    const rawMode = String(formData.get("mode") ?? db.settings.defaultMode) as PrivacyMode;

    const category: RecordCategory = VALID_CATEGORIES.has(rawCategory)
      ? rawCategory
      : "other";
    const mode: PrivacyMode = VALID_MODES.has(rawMode)
      ? rawMode
      : db.settings.defaultMode;

    let fileBuffer: Buffer | undefined;
    let fileName: string | undefined;
    let storedFileName: string | undefined;
    let mimeType = "text/plain";
    let fileSize: number | undefined;
    let extractedPdfText = "";
    let pdfPageCount: number | undefined;

    if (file && file instanceof File && file.size > 0) {
      if (file.size > 28 * 1024 * 1024) {
        return NextResponse.json(
          { error: "File is larger than 28 MB. Please upload a smaller PDF or image." },
          { status: 400 }
        );
      }
      const arrayBuf = await file.arrayBuffer();
      fileBuffer = Buffer.from(arrayBuf);
      fileName = file.name;
      fileSize = file.size;
      mimeType = file.type || "application/octet-stream";

      if (
        mimeType === "application/octet-stream" &&
        fileName.toLowerCase().endsWith(".pdf")
      ) {
        mimeType = "application/pdf";
      } else if (
        mimeType === "application/octet-stream" &&
        /\.(png)$/i.test(fileName)
      ) {
        mimeType = "image/png";
      } else if (
        mimeType === "application/octet-stream" &&
        /\.(jpe?g)$/i.test(fileName)
      ) {
        mimeType = "image/jpeg";
      }

      storedFileName = await saveUploadedFile(fileName, fileBuffer, mimeType);

      if (mimeType === "application/pdf") {
        const pdfRes = await extractTextFromPdf(fileBuffer);
        extractedPdfText = pdfRes.text;
        pdfPageCount = pdfRes.pageCount;
      } else if (mimeType.startsWith("text/")) {
        extractedPdfText = fileBuffer.toString("utf-8");
      }
    }

    const combinedRawText = [extractedPdfText, pastedText]
      .filter(Boolean)
      .join("\n\n")
      .trim();

    if (!fileBuffer && !combinedRawText) {
      return NextResponse.json(
        { error: "Please attach a PDF/image or paste report text to upload." },
        { status: 400 }
      );
    }

    const title =
      rawTitle ||
      (fileName ? fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ") : "Medical Report");

    const pinnedMemories = (db.memoryArtifacts ?? [])
      .filter((m) => m.pinned)
      .slice(0, 8)
      .map((m) => `${m.title}: ${m.content}`)
      .join(" | ");
    const enrichedSettings = pinnedMemories
      ? {
          ...db.settings,
          diagnosisContext: [
            db.settings.diagnosisContext,
            `Pinned Care Memories: ${pinnedMemories}`,
          ]
            .filter(Boolean)
            .join("\n"),
        }
      : db.settings;

    const {
      analysis,
      finalRawText,
      extractedReportDate,
      extractedFacility,
      embedding,
      embeddingModel,
      warning,
    } = await analyzeRecordHybrid({
      settings: enrichedSettings,
      mode,
      title,
      category,
      reportDate,
      mimeType,
      fileBuffer,
      rawText: combinedRawText,
      pdfPageCount,
    });

    const finalReportDate =
      (dateWasAutoDefault || !rawDateInput) && extractedReportDate
        ? extractedReportDate
        : reportDate;

    const record: MedicalRecord = {
      id: generateId("rec"),
      title,
      category,
      reportDate: finalReportDate,
      facility: facility || extractedFacility || undefined,
      doctorName: doctorName || undefined,
      uploadedAt: new Date().toISOString(),
      fileName,
      mimeType,
      fileSize,
      storedFileName,
      rawText: finalRawText,
      caregiverNotes: caregiverNotes || undefined,
      analysis,
      embedding,
      embeddingModel,
    };

    await addRecord(record);

    return NextResponse.json(
      {
        record: serializeRecord(record),
        warning,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/records failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process and save record.",
      },
      { status: 500 }
    );
  }
}
