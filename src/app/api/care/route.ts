import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_CARE_PLAN,
  generateId,
  readDatabase,
  writeDatabase,
} from "@/lib/store";
import type { MethotrexateLog, WeightEntry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = await readDatabase();
  return NextResponse.json({
    carePlan: db.carePlan ?? DEFAULT_CARE_PLAN,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const db = await readDatabase();
    const carePlan = db.carePlan ?? { ...DEFAULT_CARE_PLAN };

    if (body.action === "add_weight") {
      const weightKg = Number(body.weightKg);
      if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 150) {
        return NextResponse.json(
          { error: "Please enter a valid weight in kg (e.g., 40.5)." },
          { status: 400 }
        );
      }
      const date =
        typeof body.date === "string" && body.date.trim()
          ? body.date.trim()
          : new Date().toISOString().slice(0, 10);

      const entry: WeightEntry = {
        id: generateId("wt"),
        date,
        weightKg: Number(weightKg.toFixed(1)),
        appetiteNote:
          typeof body.appetiteNote === "string"
            ? body.appetiteNote.trim()
            : undefined,
        mouthComfort:
          body.mouthComfort === "mild_soreness" || body.mouthComfort === "painful"
            ? body.mouthComfort
            : "good",
      };

      carePlan.weightLog = [...carePlan.weightLog, entry].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      db.carePlan = carePlan;
      await writeDatabase(db);
      return NextResponse.json({ carePlan });
    }

    if (body.action === "delete_weight" && typeof body.id === "string") {
      carePlan.weightLog = carePlan.weightLog.filter((w) => w.id !== body.id);
      db.carePlan = carePlan;
      await writeDatabase(db);
      return NextResponse.json({ carePlan });
    }

    if (body.action === "log_methotrexate") {
      const sundayDate =
        typeof body.sundayDate === "string" && body.sundayDate.trim()
          ? body.sundayDate.trim()
          : new Date().toISOString().slice(0, 10);

      // Guardrail: warn if already logged within the last 5 days
      const targetTime = new Date(`${sundayDate}T12:00:00Z`).getTime();
      const recentDuplicate = carePlan.methotrexateLog.find((entry) => {
        const diffDays =
          Math.abs(
            targetTime - new Date(`${entry.sundayDate}T12:00:00Z`).getTime()
          ) /
          (1000 * 60 * 60 * 24);
        return diffDays < 5;
      });

      if (recentDuplicate) {
        return NextResponse.json(
          {
            error: `SAFETY STOP: A weekly dose was already logged on ${recentDuplicate.sundayDate}. Weekly oral medication must NEVER be taken more than once a week. Contact your oncology team if unsure.`,
          },
          { status: 400 }
        );
      }

      const log: MethotrexateLog = {
        id: generateId("mtx"),
        sundayDate,
        doseMg: Number(body.doseMg) || 15,
        mouthCheckedClear: Boolean(body.mouthCheckedClear),
        takenAt: new Date().toISOString(),
        note: typeof body.note === "string" ? body.note.trim() : undefined,
      };
      carePlan.methotrexateLog = [log, ...carePlan.methotrexateLog];
      db.carePlan = carePlan;
      await writeDatabase(db);
      return NextResponse.json({ carePlan });
    }

    if (body.action === "delete_methotrexate" && typeof body.id === "string") {
      carePlan.methotrexateLog = carePlan.methotrexateLog.filter(
        (m) => m.id !== body.id
      );
      db.carePlan = carePlan;
      await writeDatabase(db);
      return NextResponse.json({ carePlan });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/care failed:", err);
    return NextResponse.json(
      { error: "Failed to update care plan." },
      { status: 500 }
    );
  }
}
