import { NextRequest, NextResponse } from "next/server";
import {
  getGeminiApiKey,
  maskApiKey,
  readDatabase,
  readUploadedFile,
  saveGeminiApiKey,
  updateSettings,
  writeDatabase,
} from "@/lib/store";
import { checkOllamaHealth } from "@/lib/ai/medgemma";
import {
  GEMINI_EMBEDDING_MODEL,
  embedRecordWithGemini,
} from "@/lib/ai/gemini";
import {
  checkGcsBucketAccess,
  getConfiguredGcsBucket,
} from "@/lib/gcs";
import type { AppSettings, SystemHealth } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function buildHealth(settings: AppSettings): Promise<SystemHealth> {
  const apiKey = await getGeminiApiKey();
  const isCloudRun = Boolean(process.env.K_SERVICE);
  const ollama = isCloudRun
    ? {
        reachable: false,
        baseUrl: settings.ollamaBaseUrl,
        configuredModel: settings.ollamaModel,
        modelInstalled: false,
        availableModels: [],
        error: "Local Ollama is only available when running on your Mac.",
      }
    : await checkOllamaHealth(settings.ollamaBaseUrl, settings.ollamaModel);

  const bucket = getConfiguredGcsBucket();
  let storage: SystemHealth["storage"];
  if (bucket) {
    const check = await checkGcsBucketAccess(bucket);
    storage = {
      mode: "gcs",
      bucket,
      reachable: check.reachable,
      isCloudRun,
      error: check.error,
    };
  } else {
    storage = {
      mode: "local",
      bucket: null,
      reachable: true,
      isCloudRun,
    };
  }

  return {
    gemini: {
      configured: Boolean(apiKey),
      maskedKey: maskApiKey(apiKey),
      model: settings.geminiModel,
      embeddingModel: GEMINI_EMBEDDING_MODEL,
    },
    ollama,
    storage,
  };
}

export async function GET() {
  const db = await readDatabase();
  const health = await buildHealth(db.settings);
  return NextResponse.json({
    settings: db.settings,
    health,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      settings?: Partial<AppSettings>;
      geminiApiKey?: string;
      clearGeminiApiKey?: boolean;
      action?: "reindex";
    };

    if (body.action === "reindex") {
      const apiKey = await getGeminiApiKey();
      if (!apiKey) {
        return NextResponse.json(
          { error: "Add your Gemini API key first to index records with gemini-embedding-2." },
          { status: 400 }
        );
      }
      const db = await readDatabase();
      let indexed = 0;
      for (const rec of db.records) {
        let fileBuffer: Buffer | undefined;
        if (rec.storedFileName && rec.mimeType.startsWith("image/")) {
          try {
            fileBuffer = await readUploadedFile(rec.storedFileName);
          } catch {
            fileBuffer = undefined;
          }
        }
        const textForEmbed = [
          rec.title,
          rec.analysis.plainSummary,
          rec.analysis.keyFindings.join(" "),
          rec.analysis.labValues
            .map((l) => `${l.name} ${l.value} ${l.unit ?? ""} ${l.status}`)
            .join(" "),
          rec.rawText,
        ]
          .filter(Boolean)
          .join("\n");

        const vec = await embedRecordWithGemini({
          apiKey,
          title: rec.title,
          textContent: textForEmbed,
          mimeType: rec.mimeType,
          fileBuffer,
        });
        if (vec) {
          rec.embedding = vec;
          rec.embeddingModel = GEMINI_EMBEDDING_MODEL;
          indexed += 1;
        }
      }
      await writeDatabase(db);
      const health = await buildHealth(db.settings);
      return NextResponse.json({
        indexed,
        settings: db.settings,
        health,
      });
    }

    if (body.clearGeminiApiKey) {
      await saveGeminiApiKey("");
    } else if (typeof body.geminiApiKey === "string" && body.geminiApiKey.trim()) {
      await saveGeminiApiKey(body.geminiApiKey.trim());
    }

    const updated = body.settings
      ? await updateSettings(body.settings)
      : (await readDatabase()).settings;

    const health = await buildHealth(updated);
    return NextResponse.json({
      settings: updated,
      health,
    });
  } catch (err) {
    console.error("POST /api/settings failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update settings.",
      },
      { status: 500 }
    );
  }
}
