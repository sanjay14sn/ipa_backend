import pdfmake from "pdfmake";
import type { TDocumentDefinitions } from "pdfmake/interfaces";

/**
 * Server-side pdfmake configured with the 14 standard PDF fonts, so no font
 * files ship with the app and every viewer renders them natively. Standard
 * fonts are WinAnsi (Latin-1) only — pass user-supplied text through
 * {@link toWinAnsi} before putting it in a doc definition.
 */
pdfmake.setFonts({
  Times: {
    normal: "Times-Roman",
    bold: "Times-Bold",
    italics: "Times-Italic",
    bolditalics: "Times-BoldItalic",
  },
  Helvetica: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italics: "Helvetica-Oblique",
    bolditalics: "Helvetica-BoldOblique",
  },
});

// Standard font names resolve through the local access policy, so allow
// exactly those; images are embedded as data URLs, so everything else —
// arbitrary file paths and all URLs — stays denied.
const STANDARD_FONT_NAMES = new Set([
  "Times-Roman",
  "Times-Bold",
  "Times-Italic",
  "Times-BoldItalic",
  "Helvetica",
  "Helvetica-Bold",
  "Helvetica-Oblique",
  "Helvetica-BoldOblique",
]);
pdfmake.setLocalAccessPolicy((p) => STANDARD_FONT_NAMES.has(p));
pdfmake.setUrlAccessPolicy(() => false);

/** Millimetres → PDF points (1 pt = 1/72 in, 1 in = 25.4 mm). */
export const MM = 72 / 25.4;

export async function renderPdfToBuffer(
  docDefinition: TDocumentDefinitions,
): Promise<Buffer> {
  return pdfmake.createPdf(docDefinition).getBuffer();
}

/**
 * Coerce text to what the standard fonts can encode. Chromium rendered any
 * Unicode; the standard 14 fonts cannot, and pdfkit throws on characters
 * outside WinAnsi. Maps the common offenders to ASCII equivalents and drops
 * the rest.
 */
export function toWinAnsi(text: string): string {
  return text
    .replace(/₹/g, "Rs.")
    .replace(/[‘’‚]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\n\t\x20-\xff]/g, "");
}
