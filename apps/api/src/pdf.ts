import { MATERIAL_LIMITS } from "@repo/config";
import { extractText, getDocumentProxy } from "unpdf";

export type PdfText =
  | { ok: true; pages: string[] }
  | { ok: false; code: "MATERIAL_UNREADABLE" | "MATERIAL_TOO_LONG" };

/** Text of every page. Broken and password-protected files are MATERIAL_UNREADABLE. */
export async function readPdf(
  bytes: Uint8Array,
  maxPages: number = MATERIAL_LIMITS.MAX_PAGES,
): Promise<PdfText> {
  try {
    const pdf = await getDocumentProxy(bytes);
    if (pdf.numPages > maxPages) return { ok: false, code: "MATERIAL_TOO_LONG" };
    const { text } = await extractText(pdf, { mergePages: false });
    return { ok: true, pages: text };
  } catch (error) {
    console.warn("pdf unreadable", { reason: error instanceof Error ? error.name : "unknown" });
    return { ok: false, code: "MATERIAL_UNREADABLE" };
  }
}
