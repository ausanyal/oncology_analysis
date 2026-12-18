export type RecordCategory =
  | "lab_report"
  | "pathology"
  | "imaging"
  | "prescription"
  | "visit_summary"
  | "other";

export type PrivacyMode = "hybrid" | "local_medgemma" | "cloud_gemini";

export type GeminiModelId =
  | "gemini-4-hydrogen"
  | "gemini-4-neon"
  | "gemini-4-carbon";

export type LabStatus = "normal" | "high" | "low" | "critical" | "watch" | "unknown";

export interface LabMetric {
  name: string;
  value: string;
  numericValue?: number | null;
  unit?: string;
  referenceRange?: string;
  status: LabStatus;
  note?: string;
}

export interface GlossaryItem {
  term: string;
  explanation: string;
}

export interface DoctorQuestion {
  id: string;
  question: string;
  reason?: string;
  savedForVisit: boolean;
  asked?: boolean;
}

export interface RecordAnalysis {
  plainSummary: string;
  keyFindings: string[];
  labValues: LabMetric[];
  glossary: GlossaryItem[];
  doctorQuestions: DoctorQuestion[];
  urgencyNote?: string | null;
  analyzedAt: string;
  analyzedBy: string;
  privacyPath: "local" | "cloud" | "fallback";
}

export interface MedicalRecord {
  id: string;
  title: string;
  category: RecordCategory;
  reportDate: string; // YYYY-MM-DD
  facility?: string;
  doctorName?: string;
  uploadedAt: string;
  fileName?: string;
  mimeType: string;
  fileSize?: number;
  storedFileName?: string;
  rawText: string;
  caregiverNotes?: string;
  isDemo?: boolean;
  analysis: RecordAnalysis;
  embedding?: number[];
  embeddingModel?: string;
}

export interface ChatCitation {
  recordId: string;
  title: string;
  reportDate: string;
  category: RecordCategory;
  score: number;
}

export interface WebCitation {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  modelUsed?: string;
  privacyPath?: "local" | "cloud";
  thinkingLevel?: "medium" | "high" | "xhigh";
  searchGrounded?: boolean;
  contextSummary?: string;
  attachmentName?: string;
  learnedMemories?: Array<{ id: string; title: string; category: MemoryCategory }>;
  citations?: ChatCitation[];
  webCitations?: WebCitation[];
}

export interface AppSettings {
  patientName: string;
  diagnosisContext: string;
  oncologistName: string;
  nextAppointmentDate: string;
  defaultMode: PrivacyMode;
  geminiModel: GeminiModelId;
  ollamaBaseUrl: string;
  ollamaModel: string;
  useGeminiEmbeddings: boolean;
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  appetiteNote?: string;
  mouthComfort?: "good" | "mild_soreness" | "painful";
}

export interface MethotrexateLog {
  id: string;
  sundayDate: string; // YYYY-MM-DD
  doseMg: number;
  mouthCheckedClear: boolean;
  takenAt: string;
  note?: string;
}

export interface CarePlanState {
  uhid: string;
  hospitalName: string;
  emergencyPhones: string[];
  statusHeadline?: string;
  activeRegimenSummary?: string;
  regimenPills?: string[];
  weeklyMedicationName?: string;
  weeklyMedicationDay?: string;
  weeklySafetyNotes?: string[];
  nutritionReminders?: string[];
  emergencyRedFlags?: string[];
  weightLog: WeightEntry[];
  methotrexateLog: MethotrexateLog[];
}

export type TrendTrack = "lab_report" | "imaging" | "visit_summary";

export interface TrendDeltaItem {
  period: string;
  headline: string;
  changes: string[];
}

export interface TrendSynthesis {
  track: TrendTrack;
  overallTrajectory: string;
  keyShifts: string[];
  incrementalTimeline: TrendDeltaItem[];
  watchOuts: string[];
  doctorQuestions: string[];
  recordIds: string[];
  generatedAt: string;
  modelUsed: string;
  privacyPath: "local" | "cloud";
}

export type MemoryCategory =
  | "clinical_decision"
  | "symptom_tolerance"
  | "nutrition_comfort"
  | "medication_safety"
  | "care_preference";

export interface MemoryArtifact {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  source: "chat_learned" | "curated_synthesis" | "manual";
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  clinical_decision: "Doctor Decisions & Protocol",
  symptom_tolerance: "Symptoms & Side Effects",
  nutrition_comfort: "Nutrition & Daily Comfort",
  medication_safety: "Medication Safety & Interactions",
  care_preference: "Family & Care Preferences",
};

export interface DatabaseState {
  version: number;
  settings: AppSettings;
  records: MedicalRecord[];
  chatMessages: ChatMessage[];
  carePlan?: CarePlanState;
  trendsCache?: Partial<Record<TrendTrack, TrendSynthesis>>;
  memoryArtifacts?: MemoryArtifact[];
}

export interface SystemHealth {
  gemini: {
    configured: boolean;
    maskedKey: string | null;
    model: GeminiModelId;
    embeddingModel: string;
  };
  ollama: {
    reachable: boolean;
    baseUrl: string;
    configuredModel: string;
    modelInstalled: boolean;
    availableModels: string[];
    error?: string;
  };
  storage: {
    mode: "gcs" | "local";
    bucket: string | null;
    reachable: boolean;
    isCloudRun: boolean;
    error?: string;
  };
}

export const CATEGORY_LABELS: Record<RecordCategory, string> = {
  lab_report: "Blood Report",
  imaging: "PET-CT / Imaging Scan",
  visit_summary: "Discharge Summary",
  pathology: "Pathology & Biopsy",
  prescription: "Prescription / Regimen",
  other: "Other Record",
};
