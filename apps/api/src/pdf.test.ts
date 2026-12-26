import { describe, expect, it } from "vitest";
import { readPdf } from "./pdf";

/** A minimal valid PDF with one line of text per page. */
export function tinyPdf(pages: string[]): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((text, i) => {
      const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
    }),
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(body);
}

describe("readPdf", () => {
  it("returns the text of each page", async () => {
    const result = await readPdf(tinyPdf(["Chapter 1 Limits", "Chapter 2 Integrals"]));
    expect(result).toEqual({ ok: true, pages: ["Chapter 1 Limits", "Chapter 2 Integrals"] });
  });

  it("refuses files that are not readable PDFs or have too many pages", async () => {
    expect(await readPdf(new TextEncoder().encode("not a pdf"))).toEqual({
      ok: false,
      code: "MATERIAL_UNREADABLE",
    });
    expect(await readPdf(tinyPdf(["a", "b", "c"]), 2)).toEqual({
      ok: false,
      code: "MATERIAL_TOO_LONG",
    });
  });
});
