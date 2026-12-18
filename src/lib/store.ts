import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AppSettings,
  CarePlanState,
  ChatMessage,
  DatabaseState,
  MedicalRecord,
  MemoryArtifact,
} from "./types";
import { MEMORY_CATEGORY_LABELS } from "./types";
import {
  gcsDeleteObject,
  gcsDownloadObject,
  gcsUploadObject,
  getConfiguredGcsBucket,
} from "./gcs";

const DATA_DIR = process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "baba-care-db.json");
const ENV_LOCAL_FILE = path.join(process.cwd(), ".env.local");

const GCS_DB_OBJECT = "db/baba-care-db.json";
const GCS_MEMORY_MD_OBJECT = "memory/care-memory.md";
const GCS_UPLOADS_PREFIX = "uploads/";

export const DEFAULT_CARE_PLAN: CarePlanState = {
  uhid: "",
  hospitalName: "Oncology Care Center",
  emergencyPhones: [],
  statusHeadline: "Active Treatment & Recovery Plan",
  activeRegimenSummary:
    "Track your active oncology regimen, weekly medication safety checks, weight & nutrition recovery, and clinic emergency numbers here.",
  regimenPills: [],
  weeklyMedicationName: "Weekly Oral Medication",
  weeklyMedicationDay: "Sunday",
  weeklySafetyNotes: [
    "Always follow your oncologist's exact weekly dosing schedule — never take weekly medications daily.",
    "Check with your oncology team before taking over-the-counter NSAIDs, antibiotics, or new supplements.",
  ],
  nutritionReminders: [
    "Small, frequent, lukewarm meals every 2–3 hours are often easier to tolerate during recovery.",
    "Prioritize gentle proteins, adequate hydration, and oral care as advised by your oncology team.",
  ],
  emergencyRedFlags: [
    "Fever above 100.4°F (38°C)",
    "New dry cough or shortness of breath",
    "Worsening mouth ulcers preventing eating or drinking",
    "Unusual bruising/bleeding or severe vomiting/diarrhea",
  ],
  weightLog: [],
  methotrexateLog: [],
};

export const DEFAULT_SETTINGS: AppSettings = {
  patientName: "Patient",
  diagnosisContext: "",
  oncologistName: "",
  nextAppointmentDate: "",
  defaultMode: "hybrid",
  geminiModel: "gemini-4-neon",
  ollamaBaseUrl: "http://localhost:11434",
  ollamaModel: "medgemma2:e4b",
  useGeminiEmbeddings: true,
};

async function ensureLocalDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export function getUploadsDir(): string {
  return UPLOADS_DIR;
}

export function generateId(prefix = "rec"): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function hydrateDatabase(parsed: Partial<DatabaseState>): DatabaseState {
  return {
    version: parsed.version ?? 1,
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    records: Array.isArray(parsed.records) ? parsed.records : [],
    chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
    carePlan: parsed.carePlan
      ? {
          ...DEFAULT_CARE_PLAN,
          ...parsed.carePlan,
          weightLog: Array.isArray(parsed.carePlan.weightLog)
            ? parsed.carePlan.weightLog
            : DEFAULT_CARE_PLAN.weightLog,
          methotrexateLog: Array.isArray(parsed.carePlan.methotrexateLog)
            ? parsed.carePlan.methotrexateLog
            : [],
        }
      : { ...DEFAULT_CARE_PLAN },
    trendsCache: parsed.trendsCache ?? {},
    memoryArtifacts: Array.isArray(parsed.memoryArtifacts)
      ? parsed.memoryArtifacts
      : [],
  };
}

function createInitialDatabase(): DatabaseState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    records: [],
    chatMessages: [],
    carePlan: { ...DEFAULT_CARE_PLAN },
    trendsCache: {},
    memoryArtifacts: [],
  };
}

export function renderCareMemoryMarkdown(
  patientName: string,
  memories: MemoryArtifact[]
): string {
  const lines: string[] = [
    `# Curated Care Memory — ${patientName}`,
    `_Last updated: ${new Date().toISOString()}_`,
    "",
  ];
  if (memories.length === 0) {
    lines.push("No curated memories saved yet.");
    return lines.join("\n");
  }

  const ordered = [...memories].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const grouped = new Map<string, MemoryArtifact[]>();
  for (const m of ordered) {
    const label = MEMORY_CATEGORY_LABELS[m.category] || m.category;
    const list = grouped.get(label) ?? [];
    list.push(m);
    grouped.set(label, list);
  }

  for (const [groupLabel, items] of grouped.entries()) {
    lines.push(`## ${groupLabel}`);
    lines.push("");
    for (const item of items) {
      lines.push(
        `- ${item.pinned ? "**[PINNED]** " : ""}**${item.title}:** ${item.content} _(source: ${item.source}, updated ${item.updatedAt.slice(0, 10)})_`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

export async function syncMemoryMarkdownArtifact(
  state: DatabaseState
): Promise<void> {
  const md = renderCareMemoryMarkdown(
    state.settings.patientName,
    state.memoryArtifacts ?? []
  );
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    try {
      await gcsUploadObject(bucket, GCS_MEMORY_MD_OBJECT, md, "text/markdown");
    } catch (err) {
      console.warn("Memory markdown sync warning:", err);
    }
    return;
  }

  try {
    const memDir = path.join(DATA_DIR, "memory");
    await fs.mkdir(memDir, { recursive: true });
    await fs.writeFile(path.join(memDir, "care-memory.md"), md, "utf-8");
  } catch {
    // Ignore local write issues in read-only runtimes
  }
}

export async function readDatabase(): Promise<DatabaseState> {
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    const buf = await gcsDownloadObject(bucket, GCS_DB_OBJECT);
    if (!buf) {
      const initial = createInitialDatabase();
      await writeDatabase(initial);
      return initial;
    }
    const parsed = JSON.parse(buf.toString("utf-8")) as Partial<DatabaseState>;
    return hydrateDatabase(parsed);
  }

  await ensureLocalDirs();
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    return hydrateDatabase(parsed);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const initial = createInitialDatabase();
      await writeDatabase(initial);
      return initial;
    }
    throw err;
  }
}

export async function writeDatabase(state: DatabaseState): Promise<void> {
  const payload = JSON.stringify(state, null, 2);
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    await gcsUploadObject(bucket, GCS_DB_OBJECT, payload, "application/json");
    return;
  }

  await ensureLocalDirs();
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpFile, payload, "utf-8");
  await fs.rename(tmpFile, DB_FILE);
}

export async function saveUploadedFile(
  originalName: string,
  buffer: Buffer,
  mimeType = "application/octet-stream"
): Promise<string> {
  const ext = path
    .extname(originalName)
    .replace(/[^a-zA-Z0-9.]/g, "")
    .slice(0, 12);
  const safeStoredName = `${Date.now()}_${crypto
    .randomBytes(5)
    .toString("hex")}${ext || ".bin"}`;

  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    await gcsUploadObject(
      bucket,
      `${GCS_UPLOADS_PREFIX}${safeStoredName}`,
      buffer,
      mimeType
    );
    return safeStoredName;
  }

  await ensureLocalDirs();
  const targetPath = path.join(UPLOADS_DIR, safeStoredName);
  await fs.writeFile(targetPath, buffer);
  return safeStoredName;
}

export async function readUploadedFile(storedFileName: string): Promise<Buffer> {
  const safeBase = path.basename(storedFileName);
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    const buf = await gcsDownloadObject(bucket, `${GCS_UPLOADS_PREFIX}${safeBase}`);
    if (!buf) {
      throw new Error("Stored file not found in Cloud Storage.");
    }
    return buf;
  }

  return fs.readFile(path.join(UPLOADS_DIR, safeBase));
}

export async function deleteUploadedFile(storedFileName?: string): Promise<void> {
  if (!storedFileName) return;
  const safeBase = path.basename(storedFileName);
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    try {
      await gcsDeleteObject(bucket, `${GCS_UPLOADS_PREFIX}${safeBase}`);
    } catch {
      // Ignore delete error if already absent
    }
    return;
  }

  try {
    await fs.unlink(path.join(UPLOADS_DIR, safeBase));
  } catch {
    // Ignore if already removed
  }
}

export async function addRecord(record: MedicalRecord): Promise<MedicalRecord> {
  const db = await readDatabase();
  db.records.unshift(record);
  db.records.sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  await writeDatabase(db);
  return record;
}

export async function updateRecord(
  id: string,
  updater: (rec: MedicalRecord) => MedicalRecord
): Promise<MedicalRecord | null> {
  const db = await readDatabase();
  const idx = db.records.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  db.records[idx] = updater(db.records[idx]);
  db.records.sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  await writeDatabase(db);
  return db.records[idx];
}

export async function removeRecord(id: string): Promise<boolean> {
  const db = await readDatabase();
  const target = db.records.find((r) => r.id === id);
  if (!target) return false;
  db.records = db.records.filter((r) => r.id !== id);
  await writeDatabase(db);
  await deleteUploadedFile(target.storedFileName);
  return true;
}

export async function appendChatMessages(
  messages: ChatMessage[]
): Promise<ChatMessage[]> {
  const db = await readDatabase();
  db.chatMessages.push(...messages);
  if (db.chatMessages.length > 100) {
    db.chatMessages = db.chatMessages.slice(-100);
  }
  await writeDatabase(db);
  return db.chatMessages;
}

export async function clearChatMessages(): Promise<void> {
  const db = await readDatabase();
  db.chatMessages = [];
  await writeDatabase(db);
}

export async function updateSettings(
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  const db = await readDatabase();
  db.settings = { ...db.settings, ...patch };
  await writeDatabase(db);
  return db.settings;
}

/**
 * Reads GEMINI_API_KEY from process.env (Cloud Run env/secrets) or local .env.local.
 */
export async function getGeminiApiKey(): Promise<string | null> {
  try {
    const content = await fs.readFile(ENV_LOCAL_FILE, "utf-8");
    const match = content.match(/^GEMINI_API_KEY=(.+)$/m);
    if (match?.[1]) {
      const cleaned = match[1].trim().replace(/^["']|["']$/g, "");
      if (cleaned) return cleaned;
    }
  } catch {
    // .env.local doesn't exist (normal on Cloud Run)
  }
  const envVal = process.env.GEMINI_API_KEY?.trim();
  return envVal || null;
}

export async function saveGeminiApiKey(apiKey: string): Promise<void> {
  const cleaned = apiKey.trim();
  if (cleaned) {
    process.env.GEMINI_API_KEY = cleaned;
  } else {
    delete process.env.GEMINI_API_KEY;
  }

  // On Cloud Run, .env.local persistence is ephemeral; still write locally when writable
  try {
    let existing = "";
    try {
      existing = await fs.readFile(ENV_LOCAL_FILE, "utf-8");
    } catch {
      existing = "";
    }

    const lines = existing
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "" && !line.startsWith("GEMINI_API_KEY="));

    if (cleaned) {
      lines.push(`GEMINI_API_KEY=${cleaned}`);
    }

    await fs.writeFile(
      ENV_LOCAL_FILE,
      lines.length ? `${lines.join("\n")}\n` : "",
      { encoding: "utf-8", mode: 0o600 }
    );
  } catch {
    // Ignore read-only filesystem errors in containerized cloud runtimes
  }
}

export function maskApiKey(key: string | null): string | null {
  if (!key) return null;
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 4)}••••••${key.slice(-4)}`;
}
