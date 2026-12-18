import { NextRequest, NextResponse } from "next/server";
import {
  generateId,
  getGeminiApiKey,
  readDatabase,
  renderCareMemoryMarkdown,
  syncMemoryMarkdownArtifact,
  writeDatabase,
} from "@/lib/store";
import { curateMemoriesFromHistory } from "@/lib/ai/memory";
import type { MemoryArtifact, MemoryCategory } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_CATEGORIES = new Set<MemoryCategory>([
  "clinical_decision",
  "symptom_tolerance",
  "nutrition_comfort",
  "medication_safety",
  "care_preference",
]);

function sortMemories(list: MemoryArtifact[]): MemoryArtifact[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function GET(req: NextRequest) {
  const db = await readDatabase();
  const memories = sortMemories(db.memoryArtifacts ?? []);
  const markdown = renderCareMemoryMarkdown(db.settings.patientName, memories);

  if (req.nextUrl.searchParams.get("format") === "md") {
    return new NextResponse(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": 'attachment; filename="care-memory.md"',
      },
    });
  }

  return NextResponse.json({ memories, markdown });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const db = await readDatabase();
    const memories = db.memoryArtifacts ?? [];

    if (body.action === "add") {
      const title = String(body.title ?? "").trim();
      const content = String(body.content ?? "").trim();
      const rawCat = String(body.category ?? "care_preference") as MemoryCategory;
      if (!title || !content) {
        return NextResponse.json(
          { error: "Please provide both a title and memory detail." },
          { status: 400 }
        );
      }
      const now = new Date().toISOString();
      const item: MemoryArtifact = {
        id: generateId("mem"),
        category: VALID_CATEGORIES.has(rawCat) ? rawCat : "care_preference",
        title: title.slice(0, 100),
        content: content.slice(0, 600),
        source: "manual",
        pinned: Boolean(body.pinned),
        createdAt: now,
        updatedAt: now,
      };
      db.memoryArtifacts = sortMemories([item, ...memories]);
      await writeDatabase(db);
      await syncMemoryMarkdownArtifact(db);
      return NextResponse.json({
        memories: db.memoryArtifacts,
        markdown: renderCareMemoryMarkdown(
          db.settings.patientName,
          db.memoryArtifacts
        ),
      });
    }

    if (body.action === "update" && typeof body.id === "string") {
      const id = body.id;
      const now = new Date().toISOString();
      db.memoryArtifacts = sortMemories(
        memories.map((m) => {
          if (m.id !== id) return m;
          const nextCat =
            typeof body.category === "string" &&
            VALID_CATEGORIES.has(body.category as MemoryCategory)
              ? (body.category as MemoryCategory)
              : m.category;
          return {
            ...m,
            title:
              typeof body.title === "string" && body.title.trim()
                ? body.title.trim().slice(0, 100)
                : m.title,
            content:
              typeof body.content === "string" && body.content.trim()
                ? body.content.trim().slice(0, 600)
                : m.content,
            category: nextCat,
            pinned:
              typeof body.pinned === "boolean" ? body.pinned : m.pinned,
            updatedAt: now,
          };
        })
      );
      await writeDatabase(db);
      await syncMemoryMarkdownArtifact(db);
      return NextResponse.json({
        memories: db.memoryArtifacts,
        markdown: renderCareMemoryMarkdown(
          db.settings.patientName,
          db.memoryArtifacts
        ),
      });
    }

    if (body.action === "delete" && typeof body.id === "string") {
      db.memoryArtifacts = memories.filter((m) => m.id !== body.id);
      await writeDatabase(db);
      await syncMemoryMarkdownArtifact(db);
      return NextResponse.json({
        memories: db.memoryArtifacts,
        markdown: renderCareMemoryMarkdown(
          db.settings.patientName,
          db.memoryArtifacts
        ),
      });
    }

    if (body.action === "curate") {
      const apiKey = await getGeminiApiKey();
      if (!apiKey) {
        return NextResponse.json(
          { error: "Configure GEMINI_API_KEY first to curate memories automatically." },
          { status: 400 }
        );
      }
      const added = await curateMemoriesFromHistory({ apiKey, db });
      db.memoryArtifacts = sortMemories([...added, ...memories]);
      await writeDatabase(db);
      await syncMemoryMarkdownArtifact(db);
      return NextResponse.json({
        addedCount: added.length,
        memories: db.memoryArtifacts,
        markdown: renderCareMemoryMarkdown(
          db.settings.patientName,
          db.memoryArtifacts
        ),
      });
    }

    return NextResponse.json({ error: "Unknown memory action." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/memory failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update care memory.",
      },
      { status: 500 }
    );
  }
}
