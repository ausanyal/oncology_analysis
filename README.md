# BabaCare — Oncology Record Hub & Care Companion

A private, local-first web application built to help organize cancer treatment records, translate medical jargon into plain English, track lab & tumor-marker trends, and prepare questions for oncology visits.

> **Safety Notice:** BabaCare is an organizational and educational companion for patients and families. It never diagnoses, prescribes, or replaces clinical guidance from your father's oncology team.

## Hybrid AI Architecture

- **Private Local Mode (`MedGemma 2 E4B` via Ollama):** Runs 100% locally on your Apple Silicon Mac (~4–5 GB RAM quantized). Medical files and questions never leave your device.
- **Cloud Frontier Mode (`Gemini 4` + `gemini-embedding-2`):** Uses `gemini-4-hydrogen` / `gemini-4-neon` / `gemini-4-carbon` via the Interactions API (with `store: false` so medical records are not retained server-side) and `gemini-embedding-2` (768-dim Matryoshka vectors) for multimodal semantic search across PDFs, images, and text.
- **Hybrid Mode (Default):** Uses local MedGemma 2 for private text/image analysis when available, Gemini 4 for scanned/dense multi-page PDFs, and `gemini-embedding-2` + local keyword matching for hybrid search.

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Connecting Models (in-app Settings or CLI)

### 1. Local MedGemma 2 E4B (Private, Offline)
1. Install Ollama for macOS from https://ollama.com/download and open the app.
2. Pull MedGemma 2 E4B:
   ```bash
   ollama pull medgemma2:e4b
   ```
3. Click **MedGemma 2: Setup** (top right in BabaCare) → **Test Connections**.

### 2. Gemini 4 & `gemini-embedding-2`
1. Create a Gemini API key at https://aistudio.google.com/apikey.
2. Open **Settings** inside BabaCare and paste your `GEMINI_API_KEY` (saved locally to `.env.local`, gitignored).

## Data & Privacy
All uploaded PDFs, images, extracted summaries, embeddings, and chat history are stored strictly inside the local `data/` directory on your Mac (`data/` and `.env.local` are excluded in `.gitignore`).
