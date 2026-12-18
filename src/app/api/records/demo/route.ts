import { NextRequest, NextResponse } from "next/server";
import { readDatabase, writeDatabase } from "@/lib/store";
import { buildDemoRecords } from "@/lib/demo-data";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { action?: "load" | "clear" };
    const db = await readDatabase();

    if (body.action === "clear") {
      db.records = db.records.filter((r) => !r.isDemo);
      await writeDatabase(db);
      return NextResponse.json({ ok: true, count: db.records.length });
    }

    const demoRecords = buildDemoRecords();
    const existingIds = new Set(db.records.map((r) => r.id));
    for (const demo of demoRecords) {
      if (!existingIds.has(demo.id)) {
        db.records.push(demo);
      }
    }
    db.records.sort((a, b) => b.reportDate.localeCompare(a.reportDate));
    await writeDatabase(db);

    return NextResponse.json({ ok: true, count: db.records.length });
  } catch (err) {
    console.error("POST /api/records/demo failed:", err);
    return NextResponse.json(
      { error: "Failed to update sample records." },
      { status: 500 }
    );
  }
}
