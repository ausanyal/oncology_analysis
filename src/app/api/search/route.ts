import { NextRequest, NextResponse } from "next/server";
import { getGeminiApiKey, readDatabase } from "@/lib/store";
import { rankRecordsForQuery } from "@/lib/ai/retrieval";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const category = req.nextUrl.searchParams.get("category") ?? "all";
    const db = await readDatabase();
    const apiKey = await getGeminiApiKey();

    const filtered =
      category && category !== "all"
        ? db.records.filter((r) => r.category === category)
        : db.records;

    const ranked = await rankRecordsForQuery({
      query: q,
      records: filtered,
      apiKey,
      useSemantic: db.settings.useGeminiEmbeddings,
      topK: 20,
    });

    return NextResponse.json({
      results: ranked.map(({ record, score, matchType }) => {
        const { embedding, ...rest } = record;
        return {
          record: {
            ...rest,
            hasEmbedding: Array.isArray(embedding) && embedding.length > 0,
          },
          score,
          matchType,
        };
      }),
    });
  } catch (err) {
    console.error("GET /api/search failed:", err);
    return NextResponse.json(
      { error: "Search failed." },
      { status: 500 }
    );
  }
}
