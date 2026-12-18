import { generateId } from "../store";
import type {
  DatabaseState,
  GeminiModelId,
  MemoryArtifact,
  MemoryCategory,
} from "../types";
import { extractJsonFromText } from "./prompts";

const VALID_MEMORY_CATEGORIES = new Set<MemoryCategory>([
  "clinical_decision",
  "symptom_tolerance",
  "nutrition_comfort",
  "medication_safety",
  "care_preference",
]);

const MEMORY_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    newMemories: {
      type: "array",
      description:
        "ONLY genuinely new, durable, concrete personalized care facts not already captured in existing memories. Return an empty array [] if nothing new/durable was stated.",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: [
              "clinical_decision",
              "symptom_tolerance",
              "nutrition_comfort",
              "medication_safety",
              "care_preference",
            ],
          },
          title: {
            type: "string",
            description: "Concise 3-7 word title for this memory.",
          },
          content: {
            type: "string",
            description:
              "Clear 1-2 sentence factual memory specific to this patient/family.",
          },
          pinned: {
            type: "boolean",
            description:
              "True ONLY for high-priority safety rules, active doctor protocol decisions, or allergies.",
          },
        },
        required: ["category", "title", "content"],
      },
    },
  },
  required: ["newMemories"],
};

async function callGeminiMemoryJson(params: {
  apiKey: string;
  model: GeminiModelId;
  prompt: string;
}): Promise<Array<{
  category: MemoryCategory;
  title: string;
  content: string;
  pinned?: boolean;
}>> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1/interactions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        model: params.model,
        system_instruction:
          "You curate concise, accurate, non-redundant long-term care memory artifacts for an oncology patient's family hub. Never fabricate facts. Only record concrete, durable preferences, doctor instructions, symptoms/triggers, medication safety rules, or personal context explicitly shared by the family or present in medical records.",
        input: params.prompt,
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: MEMORY_EXTRACTION_SCHEMA,
        },
      }),
    }
  );

  if (!res.ok) return [];
  const data = (await res.json()) as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  let rawText = data.output_text ?? "";
  if (!rawText && Array.isArray(data.steps)) {
    rawText = data.steps
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text as string)
      .join("");
  }

  const parsed = extractJsonFromText(rawText);
  if (!parsed || !Array.isArray(parsed.newMemories)) return [];

  return parsed.newMemories
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((item) => {
      const cat = String(item.category ?? "care_preference") as MemoryCategory;
      return {
        category: VALID_MEMORY_CATEGORIES.has(cat) ? cat : "care_preference",
        title: String(item.title ?? "").trim().slice(0, 90),
        content: String(item.content ?? "").trim().slice(0, 420),
        pinned: Boolean(item.pinned),
      };
    })
    .filter((m) => m.title.length >= 3 && m.content.length >= 10);
}

function deduplicateNewMemories(
  existing: MemoryArtifact[],
  candidates: Array<{
    category: MemoryCategory;
    title: string;
    content: string;
    pinned?: boolean;
  }>,
  source: MemoryArtifact["source"]
): MemoryArtifact[] {
  const existingTitles = new Set(
    existing.map((m) => m.title.toLowerCase().replace(/[^a-z0-9]+/g, ""))
  );
  const now = new Date().toISOString();
  const added: MemoryArtifact[] = [];

  for (const c of candidates) {
    const norm = c.title.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (!norm || existingTitles.has(norm)) continue;
    existingTitles.add(norm);
    added.push({
      id: generateId("mem"),
      category: c.category,
      title: c.title,
      content: c.content,
      source,
      pinned: Boolean(c.pinned),
      createdAt: now,
      updatedAt: now,
    });
  }

  return added;
}

/**
 * Lightweight post-turn memory extractor: learns durable family/clinical facts
 * from the latest Neon Copilot conversation turn without slowing down chat.
 */
export async function learnMemoriesFromChatTurn(params: {
  apiKey: string;
  patientName: string;
  userMessage: string;
  assistantMessage: string;
  existingMemories: MemoryArtifact[];
}): Promise<MemoryArtifact[]> {
  // Skip trivial/very short prompts that clearly don't assert personal facts
  if (params.userMessage.trim().length < 18) return [];

  const existingDigest = params.existingMemories
    .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
    .join("\n");

  const prompt = `Inspect this single chat exchange for ${params.patientName}.
Extract ONLY genuinely NEW, durable, concrete facts shared by the family (e.g., doctor decisions confirmed at a visit, food/nutrition likes & dislikes, symptoms/side-effect triggers, medication rules/schedules, caregiver routines, or communication preferences).
Do NOT repeat generic medical advice or facts already listed under EXISTING MEMORIES.
If the user only asked a question without sharing any new durable fact or preference, return {"newMemories": []}.

=== EXISTING MEMORIES ===
${existingDigest || "(None yet)"}

=== LATEST EXCHANGE ===
Family: ${params.userMessage}
Copilot: ${params.assistantMessage.slice(0, 2200)}`;

  const candidates = await callGeminiMemoryJson({
    apiKey: params.apiKey,
    model: "gemini-4-hydrogen",
    prompt,
  });

  return deduplicateNewMemories(
    params.existingMemories,
    candidates.slice(0, 3),
    "chat_learned"
  );
}

/**
 * Deeper on-demand curator: synthesizes personalized memory artifacts across
 * uploaded records, care plan, and recent chat history using the configured flagship model.
 */
export async function curateMemoriesFromHistory(params: {
  apiKey: string;
  db: DatabaseState;
}): Promise<MemoryArtifact[]> {
  const existing = params.db.memoryArtifacts ?? [];
  const existingDigest = existing
    .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
    .join("\n");

  const recordDigest = params.db.records
    .slice(0, 15)
    .map(
      (r) =>
        `[${r.reportDate}] ${r.title}: ${r.analysis.plainSummary}${
          r.analysis.urgencyNote ? ` | ALERT: ${r.analysis.urgencyNote}` : ""
        }${r.caregiverNotes ? ` | Family note: ${r.caregiverNotes}` : ""}`
    )
    .join("\n");

  const chatDigest = params.db.chatMessages
    .slice(-24)
    .map((m) => `${m.role === "user" ? "Family" : "Copilot"}: ${m.content.slice(0, 600)}`)
    .join("\n");

  const prompt = `Curate up to 6 high-value, durable Care Memory artifacts for ${params.db.settings.patientName} from the records and discussions below.
Focus on actionable, personalized facts that should ALWAYS be remembered across future chats and report analyses:
- Confirmed oncologist protocol rules & active regimen decisions
- Medication safety guardrails & interactions
- Recurring symptom/side-effect patterns or sensitivities
- Nutrition, weight, and daily comfort preferences
- Caregiver preferences & key clinical context

Skip anything already captured in EXISTING MEMORIES.

=== EXISTING MEMORIES ===
${existingDigest || "(None yet)"}

=== UPLOADED RECORDS ===
${recordDigest || "(None yet)"}

=== RECENT CHAT DISCUSSIONS ===
${chatDigest || "(None yet)"}`;

  const candidates = await callGeminiMemoryJson({
    apiKey: params.apiKey,
    model: params.db.settings.geminiModel,
    prompt,
  });

  return deduplicateNewMemories(
    existing,
    candidates.slice(0, 6),
    "curated_synthesis"
  );
}
