import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { Resvg } from "@resvg/resvg-js";
import { resolveProjectRoot } from "@infra/paths/project-root";

export interface RenderCertificateOptions {
  /** Template PDF path — absolute, or relative to uploads/. */
  templatePdfPath: string;
  /**
   * Field placement spec from certificate_template.fieldCoordinates.
   * Per key: { rect: [x1,y1,x2,y2] (PDF points, bottom-left origin),
   * size?: number (pt), font?: keyof FONT_MAP, hidden?: boolean, page?: number }.
   * Text is always centered inside rect.
   */
  fieldCoordinates: Record<string, any>;
  /** key -> text to draw. Keys missing from this map render as empty. */
  fields: Record<string, string>;
  /** Franchisee signature SVG path — absolute, or relative to uploads/. */
  franchiseeSignaturePath: string | null;
}

/**
 * Per-field font keys saved by the template editor. Defaults to
 * helvetica-bold for templates saved before fonts were configurable.
 */
const FONT_MAP: Record<string, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  "helvetica-bold": StandardFonts.HelveticaBold,
  times: StandardFonts.TimesRoman,
  "times-bold": StandardFonts.TimesRomanBold,
  "times-italic": StandardFonts.TimesRomanItalic,
  courier: StandardFonts.Courier,
};

/**
 * Stateless pdf-lib renderer for certificate pages (level certificate and the
 * stream completion page appended by StudentLevelProgressionService). Returns
 * null (and logs) on any failure so callers decide whether that is fatal.
 */
@Injectable()
export class CertificatePdfRendererService {
  private readonly log = new Logger(CertificatePdfRendererService.name);

  async render(opts: RenderCertificateOptions): Promise<Uint8Array | null> {
    try {
      const templatePath = path.isAbsolute(opts.templatePdfPath)
        ? opts.templatePdfPath
        : path.join(resolveProjectRoot(), "uploads", opts.templatePdfPath);
      const basePdfBytes = fs.readFileSync(templatePath);
      const pdfDoc = await PDFDocument.load(basePdfBytes);
      // Fonts are embedded lazily — most templates use one or two.
      const embeddedFonts = new Map<StandardFonts, any>();
      const getFont = async (fontKey: string | undefined) => {
        const std = FONT_MAP[fontKey ?? ""] ?? StandardFonts.HelveticaBold;
        let embedded = embeddedFonts.get(std);
        if (!embedded) {
          embedded = await pdfDoc.embedFont(std);
          embeddedFonts.set(std, embedded);
        }
        return embedded;
      };
      const pages = pdfDoc.getPages();

      const signaturePng = await this.renderFranchiseeSignaturePng(
        opts.franchiseeSignaturePath,
      );

      for (const [key, coord] of Object.entries(opts.fieldCoordinates)) {
        if (coord.hidden === true) continue;
        const rect: number[] | undefined = coord.rect;
        const size: number = coord.size ?? 13;
        const pageIndex = (coord.page ?? 1) - 1;
        const page = pages[pageIndex] ?? pages[0];

        // Saved coordinates are relative to the visible page (pdf.js view
        // space, origin at the crop/media box corner). pdf-lib draws in raw
        // user space, so pages whose box origin isn't (0,0) — scanner output
        // commonly starts at a small y offset — need translating, or every
        // field prints shifted by that origin.
        const box =
          typeof (page as any).getCropBox === "function"
            ? page.getCropBox()
            : page.getMediaBox();
        const offX = box.x ?? 0;
        const offY = box.y ?? 0;

        if (key === "franchisee") {
          if (!signaturePng || !rect || rect.length < 4) continue;
          const rectWidth = rect[2] - rect[0];
          const rectHeight = rect[3] - rect[1];
          const png = await pdfDoc.embedPng(signaturePng);
          const aspect = png.width / png.height;
          const targetHeight = Math.max(rectHeight * 3, 36);
          const maxWidth = Math.max(rectWidth * 2.5, 180);
          let drawH = targetHeight;
          let drawW = drawH * aspect;
          if (drawW > maxWidth) {
            drawW = maxWidth;
            drawH = drawW / aspect;
          }
          const rectCenterX = (rect[0] + rect[2]) / 2;
          const x = offX + rectCenterX - drawW / 2;
          const y = offY + rect[1];
          page.drawImage(png, { x, y, width: drawW, height: drawH });
          continue;
        }

        // Certificates always print text in caps, whatever case the data
        // is stored in. Uppercase before measuring so centering stays true.
        const text = (opts.fields[key] ?? "").toUpperCase();
        const font = await getFont(coord.font);
        let x: number;
        let y: number;
        if (rect && rect.length >= 4) {
          const textWidth = font.widthOfTextAtSize(text, size);
          const rectWidth = rect[2] - rect[0];
          x = rect[0] + (rectWidth - textWidth) / 2;
          // drawText's y is the BASELINE. Centering with the full glyph
          // height (ascender + descender) pushes the baseline too low and
          // prints text below the box center — center the ascender height
          // instead so glyphs land optically centered, matching the editor.
          const ascenderHeight = font.heightAtSize(size, { descender: false });
          const rectHeight = rect[3] - rect[1];
          y = rect[1] + (rectHeight - ascenderHeight) / 2;
        } else {
          x = coord.x ?? 0;
          y = coord.y ?? 0;
        }
        page.drawText(text, {
          x: offX + x,
          y: offY + y,
          size,
          font,
          color: rgb(0, 0, 0),
        });
      }
      return await pdfDoc.save();
    } catch (e) {
      this.log.warn(`Certificate PDF render failed: ${e}`);
      return null;
    }
  }

  /** Concatenate rendered PDFs into one document, pages in caller order. */
  async concat(docs: Uint8Array[]): Promise<Uint8Array> {
    const merged = await PDFDocument.create();
    for (const bytes of docs) {
      const src = await PDFDocument.load(bytes);
      const pages = await merged.copyPages(src, src.getPageIndices());
      for (const p of pages) merged.addPage(p);
    }
    return merged.save();
  }

  private async renderFranchiseeSignaturePng(
    relPath: string | null,
  ): Promise<Buffer | null> {
    if (!relPath) return null;
    const abs = path.isAbsolute(relPath)
      ? relPath
      : path.join(resolveProjectRoot(), "uploads", relPath);
    try {
      if (!fs.existsSync(abs)) return null;
      const svg = fs.readFileSync(abs, "utf-8");
      const png = new Resvg(svg, { fitTo: { mode: "width", value: 512 } })
        .render()
        .asPng();
      return Buffer.from(png);
    } catch (e) {
      this.log.warn(`Signature rasterization failed (${abs}): ${e}`);
      return null;
    }
  }
}
