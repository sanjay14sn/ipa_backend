import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import puppeteer from "puppeteer";
import type { AgreementProps } from "@contracting/domain/entities/agreement.entity";
import { resolveProjectRoot } from "@infra/paths/project-root";
import type { AgreementScheduleBView } from "../dto/agreement-schedule-b-view.dto";
import { AgreementScheduleBDataService } from "./agreement-schedule-b-data.service";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";

type ScheduleBHtmlModel = AgreementScheduleBView & {
  signatureDataUrl: string | null;
};

function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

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
  return inclusiveGst
    ? escapeHtml(`${base} (Inclusive GST)`)
    : escapeHtml(base);
}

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
    // Read as UTF-8 text so the embedded font-face / style tag survives the
    // base64 round-trip cleanly; Chromium decodes it back to text on render.
    const svg = fs.readFileSync(full, "utf-8");
    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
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

function buildScheduleHtml(m: ScheduleBHtmlModel): string {
  const royaltyRow = (term: number, fr: number, ci: number, ipa: number) => `
    <tr>
      <td>${rsTableCell(term, m.gstRoyaltyInclusive)}</td>
      <td>${rsTableCell(fr, m.gstRoyaltyInclusive)}</td>
      <td>${rsTableCell(ci, m.gstRoyaltyInclusive)}</td>
      <td>${rsTableCell(ipa, m.gstRoyaltyInclusive)}</td>
    </tr>`;

  const royaltyTable = (term: number, fr: number, ci: number, ipa: number) => `
    <table class="royalty-four">
      <thead>
        <tr>
          <th>TERM FEES</th>
          <th>FRANCHISEE SHARE</th>
          <th>CI SHARE</th>
          <th>IPA SHARE (ROYALTY)</th>
        </tr>
      </thead>
      <tbody>
        ${royaltyRow(term, fr, ci, ipa)}
      </tbody>
    </table>`;

  const franchiseeSig = m.signatureDataUrl
    ? `<div class="sig-franchisee"><img class="sig-img" src="${m.signatureDataUrl}" alt="" /></div>`
    : `<p class="sig-blank">_________________________________________________</p>`;

  const item = (label: string, value: string) =>
    `<p class="sched-item"><span class="sched-lbl">${label}</span> ${escapeHtml(value)}</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Schedule B</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 12pt;
      line-height: 1.32;
      color: #000;
      background: #fff;
      margin: 0;
      padding: 0;
    }
    h1.sched-title {
      text-align: center;
      font-size: 15.5pt;
      font-weight: bold;
      margin: 0 0 14pt 0;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      text-decoration: underline;
      text-underline-offset: 3pt;
    }
    .sched-item {
      margin: 0 0 7pt 0;
      text-align: justify;
    }
    .sched-lbl {
      font-weight: bold;
      text-transform: uppercase;
    }
    p.sched-sub {
      margin: -2pt 0 7pt 0;
      padding-left: 0;
      text-align: justify;
    }
    h2.sec-royalty {
      font-size: 12pt;
      font-weight: bold;
      margin: 12pt 0 7pt 0;
      text-transform: uppercase;
      border: none;
      padding: 0;
    }
    h3.lev {
      font-size: 12pt;
      font-weight: bold;
      margin: 10pt 0 5pt 0;
      text-transform: uppercase;
      break-after: avoid-page;
      page-break-after: avoid;
    }
    table.royalty-four {
      width: 100%;
      border-collapse: collapse;
      margin: 0 0 10pt 0;
      table-layout: fixed;
      font-size: 10.75pt;
      break-inside: avoid-page;
      page-break-inside: avoid;
    }
    table.royalty-four th,
    table.royalty-four td {
      border: 1px solid #000;
      padding: 6pt 5pt;
      text-align: center;
      vertical-align: middle;
    }
    table.royalty-four th {
      font-weight: bold;
      text-transform: uppercase;
    }
    p.revision {
      margin: 10pt 0;
      font-size: 12pt;
    }
    h2.test-title {
      font-size: 12pt;
      font-weight: bold;
      margin: 12pt 0 6pt 0;
      text-transform: uppercase;
    }
    .test-body {
      font-size: 12pt;
      text-transform: uppercase;
      line-height: 1.34;
      margin: 0 0 12pt 0;
    }
    table.sign-grid {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6pt;
      font-size: 11pt;
    }
    table.sign-grid td {
      width: 50%;
      vertical-align: top;
      padding: 4pt 8pt 4pt 0;
    }
    table.sign-grid td:last-child {
      padding-right: 0;
      padding-left: 8pt;
    }
    .sign-col p {
      margin: 0 0 5pt 0;
    }
    .name-ul {
      font-weight: bold;
      text-decoration: underline;
      text-underline-offset: 2pt;
    }
    .sig-franchisee {
      min-height: 30pt;
      margin: 3pt 0 3pt 0;
    }
    .sig-img {
      max-height: 46pt;
      max-width: 200pt;
      object-fit: contain;
    }
    .sig-blank {
      margin: 4pt 0 6pt 0;
      letter-spacing: 0.05em;
    }
    .sign-name-line {
      margin: 0 0 0 0;
    }
    .sign-divider {
      border: none;
      border-top: 1px solid #000;
      margin: 7pt 0 5pt 0;
    }
    .witness-block {
      margin-top: 0;
    }
    .witness-block p {
      margin: 2pt 0;
    }
  </style>
</head>
<body>
  <h1 class="sched-title">Schedule B</h1>

  <br/>

  ${item("1. DATE (SHALL BE KNOWN AS AN EFFECTIVE DATE):", m.effectiveDate)}
  ${item("2. NAME:", m.franchiseeName)}
  ${item("3. ADDRESS:", m.franchiseeAddress)}
  ${item("4. CENTRE NAME:", m.centreName)}
  <p class="sched-item sched-sub"><span class="sched-lbl">CENTRE ADDRESS:</span> ${escapeHtml(m.centreAddress)}</p>
  ${item("5. FRANCHISE FEES:", lineRsInclusive(m.franchiseFee, m.gstFranchiseFee))}
  ${item("6. TENURE OF AGREEMENT:", `${m.tenureMonths} MONTHS`)}
  ${item("7. REGISTRATION CHARGES:", lineRsInclusive(m.kitCost, m.gstFranchiseFee))}
  ${item("8. COURSE MATERIAL CHARGES PER LEVEL (FROM LEVEL 2 ONWARDS):", lineRsInclusive(m.materialCost, m.gstMaterialCost))}

  <h2 class="sec-royalty">9. ROYALTY BREAK UP</h2>

  <h3 class="lev">a. LEVEL 1</h3>
  ${royaltyTable(m.level1.termFees, m.level1.franchiseShare, m.level1.ciShare, m.level1.ipaShare)}

  <h3 class="lev">b. LEVEL 2 ONWARDS</h3>
  ${royaltyTable(m.level2.termFees, m.level2.franchiseShare, m.level2.ciShare, m.level2.ipaShare)}

  <p class="revision">The fee shall be subject to revision by the Franchisor from time to time.</p>

  <h2 class="test-title">TESTIMONIUM</h2>
  <p class="test-body">IN WITNESS whereof the Parties hereto have hereunto set their respective hands on the day, month and the year hereinabove written.</p>

  <table class="sign-grid">
    <tr>
      <td class="sign-col">
        <p>Signed and delivered On behalf of the Franchisor</p>
        <p><strong>Signature:</strong></p>
        <p class="sig-blank">_________________________________________________</p>
        <p class="sign-name-line"><strong>Name:</strong> <span class="name-ul">${escapeHtml(m.franchisorSignatory)}</span></p>
        <hr class="sign-divider" />
        <div class="witness-block">
          <p><strong>In the presence of: -</strong></p>
          <p>1. Signature</p>
          <p>2. Name: <strong>${escapeHtml(m.presenceWitnessName)}</strong></p>
          <p>3. Address: ${escapeHtml(m.presenceWitnessAddress)}</p>
        </div>
      </td>
      <td class="sign-col">
        <p>Signed and delivered on behalf of the Franchisee</p>
        <p><strong>Signature:</strong></p>
        ${franchiseeSig}
        <p class="sign-name-line"><strong>Name:</strong> <span class="name-ul">${escapeHtml(m.franchiseeName)}</span></p>
        <hr class="sign-divider" />
        <div class="witness-block">
          <p><strong>WITNESS OF: -</strong></p>
          <p>1. Signature:</p>
          <p>2. Name:</p>
          <p>3. Address:</p>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

@Injectable()
export class AgreementScheduleBPdfService {
  constructor(
    private readonly scheduleB: AgreementScheduleBDataService,
    private readonly franchiseeRepo: FranchiseeRepository,
  ) {}

  async buildBuffer(agreement: AgreementProps): Promise<Uint8Array> {
    const franchisee = await this.franchiseeRepo.findById(
      agreement.franchiseeId,
    );
    const model: ScheduleBHtmlModel = {
      ...(await this.scheduleB.build(agreement)),
      signatureDataUrl: signatureToDataUrl(franchisee?.franchiseeSignature),
    };

    const html = buildScheduleHtml(model);
    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: "load" });
      return await page.pdf({
        format: "A4",
        printBackground: false,
        margin: {
          top: "11mm",
          right: "11mm",
          bottom: "11mm",
          left: "11mm",
        },
      });
    } finally {
      await browser.close();
    }
  }
}
