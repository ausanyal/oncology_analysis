import { NextRequest, NextResponse } from "next/server";
import { readDatabase, readUploadedFile } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const { id } = context.params;
  const db = await readDatabase();
  const record = db.records.find((r) => r.id === id);

  if (!record || !record.storedFileName) {
    return NextResponse.json({ error: "Original file not found." }, { status: 404 });
  }

  try {
    const buf = await readUploadedFile(record.storedFileName);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": record.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(
          record.fileName || "record"
        )}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Stored file missing on disk." }, { status: 404 });
  }
}
