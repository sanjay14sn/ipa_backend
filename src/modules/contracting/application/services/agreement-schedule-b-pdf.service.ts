import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import { Resvg } from "@resvg/resvg-js";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import type { AgreementRecord } from "@contracting/infrastructure/mappers/agreement.mapper";
import {
  MM,
  renderPdfToBuffer,
  toWinAnsi,
} from "@infra/pdf/pdfmake-renderer";
import { resolveProjectRoot } from "@infra/paths/project-root";
import type { AgreementScheduleBView } from "../dto/agreement-schedule-b-view.dto";
import { AgreementScheduleBDataService } from "./agreement-schedule-b-data.service";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";

type ScheduleBPdfModel = AgreementScheduleBView & {
  signatureDataUrl: string | null;
};

function fmtMoney(n: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}

function lineRsInclusive(amount: number, inclusiveOfGst: boolean): string {
  const base = `Rs. ${fmtMoney(amount)} /-`;
  return inclusiveOfGst ? `${base} (Inclusive of GST)` : base;
}

function rsTableCell(n: number, inclusiveGst: boolean): string {
  const base = `Rs. ${fmtMoney(n)} /-`;
  return inclusiveGst ? `${base} (Inclusive GST)` : base;
}

/**
 * Resolve the franchisee's on-file signature to a PNG data URL for embedding.
 * Sanitized signatures are SVGs — typed ones carry an embedded @font-face,
 * which pdfmake's svg node (svg-to-pdfkit) does not honor — so SVGs are
 * rasterized with resvg (same approach as the certificate renderer). Legacy
 * PNG/JPEG files pass through unchanged.
 */
function signatureToDataUrl(stored: string | null | undefined): string | null {
  if (!stored || stored.startsWith("http") || stored.startsWith("data:")) {
    return null;
  }
  const rel = stored.replace(/^\/+/, "");
  if (!rel.startsWith("agreement-signatures/")) {
    return null;
  }
  const full = path.join(resolveProjectRoot(), "uploads", rel);
  if (!fs.existsSync(full)) {
    return null;
  }
  const ext = path.extname(full).toLowerCase();
  if (ext === ".svg") {
    try {
      const svg = fs.readFileSync(full, "utf-8");
      const png = new Resvg(svg, { fitTo: { mode: "width", value: 512 } })
        .render()
        .asPng();
      return `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
    } catch {
      return null;
    }
  }
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : null;
  if (!mime) {
    return null;
  }
  const buf = fs.readFileSync(full);
  return `data:${mime};base64,${buf.toString("base64")}`;
}

const BLANK_SIGNATURE_LINE = "_________________________________________________";

export function buildScheduleBDocDefinition(
  m: ScheduleBPdfModel,
): TDocumentDefinitions {
  const item = (label: string, value: string): Content => ({
    text: [{ text: `${label} `, bold: true }, toWinAnsi(value)],
    alignment: "justify",
    margin: [0, 0, 0, 7],
  });

  const royaltySection = (
    heading: string,
    r: { termFees: number; franchiseShare: number; ciShare: number; ipaShare: number },
  ): Content => ({
    // Heading + table move to the next page together.
    unbreakable: true,
    stack: [
      { text: heading, bold: true, margin: [0, 10, 0, 5] },
      {
        table: {
          headerRows: 1,
          widths: ["*", "*", "*", "*"],
          body: [
            [
              { text: "TERM FEES", bold: true },
              { text: "FRANCHISEE SHARE", bold: true },
              { text: "CI SHARE", bold: true },
              { text: "IPA SHARE (ROYALTY)", bold: true },
            ],
            [
              rsTableCell(r.termFees, m.gstRoyaltyInclusive),
              rsTableCell(r.franchiseShare, m.gstRoyaltyInclusive),
              rsTableCell(r.ciShare, m.gstRoyaltyInclusive),
              rsTableCell(r.ipaShare, m.gstRoyaltyInclusive),
            ],
          ],
        },
        layout: {
          hLineWidth: () => 1,
          vLineWidth: () => 1,
          hLineColor: () => "#000000",
          vLineColor: () => "#000000",
          paddingLeft: () => 5,
          paddingRight: () => 5,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        fontSize: 10.75,
        alignment: "center",
        margin: [0, 0, 0, 10],
      },
    ],
  });

  const franchiseeSig: Content = m.signatureDataUrl
    ? {
        image: m.signatureDataUrl,
        fit: [200, 46],
        margin: [0, 3, 0, 3],
      }
    : { text: BLANK_SIGNATURE_LINE, margin: [0, 4, 0, 6] };

  const signDivider: Content = {
    canvas: [
      { type: "line", x1: 0, y1: 0, x2: 240, y2: 0, lineWidth: 1 },
    ],
    margin: [0, 7, 0, 5],
  };

  return {
    pageSize: "A4",
    pageMargins: [11 * MM, 11 * MM, 11 * MM, 11 * MM],
    defaultStyle: { font: "Times", fontSize: 12, lineHeight: 1.15 },
    info: { title: "Schedule B" },
    content: [
      {
        text: "SCHEDULE B",
        fontSize: 15.5,
        bold: true,
        alignment: "center",
        decoration: "underline",
        characterSpacing: 0.5,
        margin: [0, 0, 0, 26],
      },
      item("1. DATE (SHALL BE KNOWN AS AN EFFECTIVE DATE):", m.effectiveDate),
      item("2. NAME:", m.franchiseeName),
      item("3. ADDRESS:", m.franchiseeAddress),
      item("4. CENTRE NAME:", m.centreName),
      item("CENTRE ADDRESS:", m.centreAddress),
      item(
        "5. FRANCHISE FEES:",
        lineRsInclusive(m.franchiseFee, m.gstFranchiseFee),
      ),
      item("6. TENURE OF AGREEMENT:", `${m.tenureMonths} MONTHS`),
      item(
        "7. REGISTRATION CHARGES:",
        lineRsInclusive(m.kitCost, m.gstFranchiseFee),
      ),
      item(
        "8. COURSE MATERIAL CHARGES PER LEVEL (FROM LEVEL 2 ONWARDS):",
        lineRsInclusive(m.materialCost, m.gstMaterialCost),
      ),
      { text: "9. ROYALTY BREAK UP", bold: true, margin: [0, 12, 0, 7] },
      royaltySection("a. LEVEL 1", m.level1),
      royaltySection("b. LEVEL 2 ONWARDS", m.level2),
      {
        text: "The fee shall be subject to revision by the Franchisor from time to time.",
        margin: [0, 10, 0, 10],
      },
      { text: "TESTIMONIUM", bold: true, margin: [0, 12, 0, 6] },
      {
        text: "IN WITNESS WHEREOF THE PARTIES HERETO HAVE HEREUNTO SET THEIR RESPECTIVE HANDS ON THE DAY, MONTH AND THE YEAR HEREINABOVE WRITTEN.",
        margin: [0, 0, 0, 12],
      },
      {
        columns: [
          {
            width: "*",
            stack: [
              {
                text: "Signed and delivered On behalf of the Franchisor",
                margin: [0, 0, 0, 5],
              },
              { text: "Signature:", bold: true, margin: [0, 0, 0, 5] },
              // Franchisor facsimile signature ("Sd/-" convention): the
              // franchisor signs by hardcoded business intent — no
              // counter-signing flow exists — so the sealed/hashed PDF must
              // not carry a blank line in this block (audit F9).
              {
                text: toWinAnsi(`Sd/- ${m.franchisorSignatory}`),
                italics: true,
                fontSize: 14,
                margin: [0, 6, 0, 8],
              },
              {
                text: [
                  { text: "Name: ", bold: true },
                  {
                    text: toWinAnsi(m.franchisorSignatory),
                    bold: true,
                    decoration: "underline",
                  },
                ],
              },
              signDivider,
              { text: "In the presence of: -", bold: true, margin: [0, 0, 0, 2] },
              { text: "1. Signature", margin: [0, 2, 0, 2] },
              {
                text: [
                  "2. Name: ",
                  { text: toWinAnsi(m.presenceWitnessName), bold: true },
                ],
                margin: [0, 2, 0, 2],
              },
              {
                text: `3. Address: ${toWinAnsi(m.presenceWitnessAddress)}`,
                margin: [0, 2, 0, 2],
              },
            ],
            margin: [0, 4, 8, 4],
          },
          {
            width: "*",
            stack: [
              {
                text: "Signed and delivered on behalf of the Franchisee",
                margin: [0, 0, 0, 5],
              },
              { text: "Signature:", bold: true, margin: [0, 0, 0, 5] },
              franchiseeSig,
              {
                text: [
                  { text: "Name: ", bold: true },
                  {
                    text: toWinAnsi(m.franchiseeName),
                    bold: true,
                    decoration: "underline",
                  },
                ],
              },
              signDivider,
              { text: "WITNESS OF: -", bold: true, margin: [0, 0, 0, 2] },
              { text: "1. Signature:", margin: [0, 2, 0, 2] },
              { text: "2. Name:", margin: [0, 2, 0, 2] },
              { text: "3. Address:", margin: [0, 2, 0, 2] },
            ],
            margin: [8, 4, 0, 4],
          },
        ],
        fontSize: 11,
      },
    ],
  };
}

@Injectable()
export class AgreementScheduleBPdfService {
  constructor(
    private readonly scheduleB: AgreementScheduleBDataService,
    private readonly franchiseeRepo: FranchiseeRepository,
  ) {}

  async buildBuffer(agreement: AgreementRecord): Promise<Uint8Array> {
    const franchisee = await this.franchiseeRepo.findById(
      agreement.franchiseeId,
    );
    const model: ScheduleBPdfModel = {
      ...(await this.scheduleB.build(agreement)),
      signatureDataUrl: signatureToDataUrl(franchisee?.franchiseeSignature),
    };
    return renderPdfToBuffer(buildScheduleBDocDefinition(model));
  }

  /**
   * Bytes for the download endpoints: the stored signed PDF when one was
   * persisted at signing time (the canonical artifact whose hash is in the
   * signature audit), otherwise a live render — pre-signing previews and
   * agreements signed before PDFs were persisted.
   */
  async resolvePdf(agreement: AgreementRecord): Promise<Uint8Array> {
    if (agreement.signedPdfPath) {
      const full = path.join(
        resolveProjectRoot(),
        "uploads",
        agreement.signedPdfPath,
      );
      if (fs.existsSync(full)) {
        return fs.readFileSync(full);
      }
    }
    return this.buildBuffer(agreement);
  }
}
