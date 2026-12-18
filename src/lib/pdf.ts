/**
 * Pure-JS PDF text extraction using `unpdf` so PDFs work even in 100% offline/local MedGemma mode.
 */
export async function extractTextFromPdf(
  buffer: Buffer
): Promise<{ text: string; pageCount: number }> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const uint8 = new Uint8Array(buffer);
    const pdf = await getDocumentProxy(uint8);
    const pageCount = pdf.numPages ?? 0;
    const result = await extractText(pdf, { mergePages: true });
    const text =
      typeof result.text === "string"
        ? result.text.trim()
        : Array.isArray(result.text)
          ? (result.text as string[]).join("\n\n").trim()
          : "";
    return { text, pageCount };
  } catch (err) {
    console.warn("Local PDF text extraction warning:", err);
    return { text: "", pageCount: 0 };
  }
}
