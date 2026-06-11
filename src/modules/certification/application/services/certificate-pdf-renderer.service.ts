import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { Resvg } from "@resvg/resvg-js";
import { resolveProjectRoot } from "@infra/paths/project-root";

export interface RenderCertificateOptions {
  /** Template PDF path — absolute, or relative to uploads/. */
  templatePdfPath: string;
  /** Field placement spec from certificate_template.fieldCoordinates. */
  fieldCoordinates: Record<string, any>;
  /** key -> text to draw. Keys missing from this map render as empty. */
  fields: Record<string, string>;
  /** Franchisee signature SVG path — absolute, or relative to uploads/. */
  franchiseeSignaturePath: string | null;
}

/**
 * Stateless pdf-lib renderer shared by level certificates
 * (StudentLevelProgressionService) and stream certificates
 * (StreamCertificateService). Returns null (and logs) on any failure so
 * callers decide whether that is fatal.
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
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = pdfDoc.getPages();

      const signaturePng = await this.renderFranchiseeSignaturePng(
        opts.franchiseeSignaturePath,
      );

      for (const [key, coord] of Object.entries(opts.fieldCoordinates)) {
        const rect: number[] | undefined = coord.rect;
        const size: number = coord.size ?? 13;
        const pageIndex = (coord.page ?? 1) - 1;
        const page = pages[pageIndex] ?? pages[0];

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
          const x = rectCenterX - drawW / 2;
          const y = rect[1];
          page.drawImage(png, { x, y, width: drawW, height: drawH });
          continue;
        }

        const text = opts.fields[key] ?? "";
        let x: number;
        let y: number;
        if (rect && rect.length >= 4) {
          const textWidth = font.widthOfTextAtSize(text, size);
          const rectWidth = rect[2] - rect[0];
          x = rect[0] + (rectWidth - textWidth) / 2;
          const textHeight = font.heightAtSize(size);
          const rectHeight = rect[3] - rect[1];
          y = rect[1] + (rectHeight - textHeight) / 2;
        } else {
          x = coord.x ?? 0;
          y = coord.y ?? 0;
        }
        page.drawText(text, { x, y, size, font, color: rgb(0, 0, 0) });
      }
      return await pdfDoc.save();
    } catch (e) {
      this.log.warn(`Certificate PDF render failed: ${e}`);
      return null;
    }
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
