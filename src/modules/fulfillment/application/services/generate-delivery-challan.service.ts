import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import { format, isValid, parseISO } from "date-fns";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import {
  MM,
  renderPdfToBuffer,
  toWinAnsi,
} from "@infra/pdf/pdfmake-renderer";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import { OrderLineRecord } from "@order-management/infrastructure/persistence/order-line.model";
import {
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from "@shared/enums/domain.enums";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";

function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Derives the Payment Details Info breakdown (Royalty / Material Cost / Registration Kit Fee /
 * Others / Total) from the frozen `invoicePreview` snapshot stored on the order.
 *
 * Priority of sources (highest → lowest):
 *  1. `studentGroups[]`  — unified preview rows; each carries royalty, materialCost, kitCost.
 *  2. `startingKitGroups[]` — standalone kit rows; each carries royaltyUnit and kitUnit × qty.
 *     Legacy snapshots also carry materialUnit; read defensively with `?? 0` (post-2026, kits no longer charge materialCost).
 *  3. `students[]` (legacy flat breakdown) — older orders that stored the legacy preview shape.
 *  4. Fallback — no usable breakdown; entire order total goes to materialCost.
 *
 * "Registration Kit Fee" = sum of kitCost (student first-level) + kitUnit×qty (starting kits).
 * "Others" = any remainder between the order total and the sum of the three named components.
 */
function paymentTotalsFromInvoicePreview(
  invoicePreview: Record<string, unknown> | null | undefined,
  orderTotal: number,
): {
  royalty: number;
  materialCost: number;
  registrationKitFee: number;
  others: number;
  total: number;
} {
  const total = roundMoney(orderTotal);

  // No snapshot at all — full amount goes to materialCost
  if (!invoicePreview || typeof invoicePreview !== "object") {
    return {
      royalty: 0,
      materialCost: total,
      registrationKitFee: 0,
      others: 0,
      total,
    };
  }

  const studentGroups = Array.isArray(invoicePreview.studentGroups)
    ? (invoicePreview.studentGroups as Record<string, unknown>[])
    : [];
  const startingKitGroups = Array.isArray(invoicePreview.startingKitGroups)
    ? (invoicePreview.startingKitGroups as Record<string, unknown>[])
    : [];
  // Legacy flat student breakdown (pre-unified orders)
  const legacyStudents = Array.isArray(invoicePreview.students)
    ? (invoicePreview.students as Record<string, unknown>[])
    : [];

  const hasGroups = studentGroups.length > 0 || startingKitGroups.length > 0;
  const hasLegacy = legacyStudents.length > 0;

  // No usable breakdown in snapshot — full amount to materialCost
  if (!hasGroups && !hasLegacy) {
    const previewTotal = roundMoney(
      Number(invoicePreview.totalAmount ?? total),
    );
    return {
      royalty: 0,
      materialCost: previewTotal,
      registrationKitFee: 0,
      others: 0,
      total: previewTotal,
    };
  }

  let royalty = 0;
  let materialCost = 0;
  let kitCost = 0;

  // --- Source 1: unified studentGroups ---
  for (const g of studentGroups) {
    if (!g || typeof g !== "object") continue;
    royalty += Number(g.royalty ?? 0);
    materialCost += Number(g.materialCost ?? 0);
    kitCost += Number(g.kitCost ?? 0);
  }

  // --- Source 2: startingKitGroups (standalone kit orders) ---
  for (const g of startingKitGroups) {
    if (!g || typeof g !== "object") continue;
    const qty = Math.max(0, Number(g.quantity ?? 0));
    royalty += Number(g.royaltyUnit ?? 0) * qty;
    materialCost += Number(g.materialUnit ?? 0) * qty;
    kitCost += Number(g.kitUnit ?? 0) * qty;
  }

  // --- Source 3: legacy flat students (only when no unified groups present) ---
  if (!hasGroups && hasLegacy) {
    for (const s of legacyStudents) {
      if (!s || typeof s !== "object") continue;
      royalty += Number(s.royalty ?? 0);
      materialCost += Number(s.materialCost ?? 0);
      kitCost += Number(s.kitCost ?? 0);
    }
  }

  royalty = roundMoney(royalty);
  materialCost = roundMoney(materialCost);
  const registrationKitFee = roundMoney(kitCost);
  const subtotal = roundMoney(royalty + materialCost + registrationKitFee);
  // "Others" absorbs any rounding difference or extra charges not in the named buckets
  const others = roundMoney(Math.max(0, total - subtotal));

  return { royalty, materialCost, registrationKitFee, others, total };
}

function readAcquirerString(
  acquirerData: Record<string, unknown> | null | undefined,
  keys: string[],
): string {
  if (!acquirerData || typeof acquirerData !== "object") return "";
  for (const k of keys) {
    const v = acquirerData[k];
    if (v != null && String(v).trim() !== "") return String(v).trim();
  }
  const nested = acquirerData.razorpayAcquirerData;
  if (nested && typeof nested === "object") {
    const o = nested as Record<string, unknown>;
    for (const k of keys) {
      const v = o[k];
      if (v != null && String(v).trim() !== "") return String(v).trim();
    }
  }
  return "";
}

function formatMaybeDate(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  const d = parseISO(s);
  if (isValid(d)) return format(d, "dd/MM/yyyy");
  const d2 = new Date(s);
  if (isValid(d2)) return format(d2, "dd/MM/yyyy");
  return s;
}

const RAZORPAY_METHOD_LABEL: Record<string, string> = {
  card: "Card",
  upi: "UPI",
  netbanking: "Net Banking",
  wallet: "Wallet",
  emi: "EMI",
  paylater: "Pay Later",
  nach: "NACH",
  upi_intent: "UPI",
  upi_otm: "UPI",
  upi_papernach: "UPI",
  upi_qr: "UPI",
  app: "App",
  credit_card: "Card",
  debit_card: "Card",
  prepaid_card: "Card",
  unknown: "Other",
};

function formatCapturedPaymentMode(payment: FranchiseePayment): string {
  const raw = (payment.method ?? "").trim().toLowerCase();
  if (!raw) {
    if (payment.wallet) return "Wallet";
    if (payment.vpa) return "UPI";
    if (payment.bank) return "Net Banking";
    return "Paid";
  }
  return (
    RAZORPAY_METHOD_LABEL[raw] ??
    raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** A label/value pair rendered as one column in the payment-mode panel. */
export type PaymentPanelField = { label: string; value: string };

/**
 * Method-specific detail columns for a captured gateway payment. UPI gets its
 * VPA, net banking its bank, wallet its wallet name; every gateway payment
 * carries the Razorpay reference (RRN preferred for UPI) when present.
 */
function gatewayPaymentFields(payment: FranchiseePayment): PaymentPanelField[] {
  const raw = (payment.method ?? "").trim().toLowerCase();
  const ad = (payment.acquirerData ?? {}) as Record<string, unknown>;
  const reference =
    readAcquirerString(ad, ["rrn", "upi_transaction_id"]) ||
    (payment.razorpayPaymentId ?? "");

  const fields: PaymentPanelField[] = [];
  if (raw.startsWith("upi") && payment.vpa) {
    fields.push({ label: "UPI ID", value: payment.vpa });
  }
  if (raw === "netbanking" && payment.bank) {
    fields.push({ label: "Bank Name", value: payment.bank });
  }
  if (raw === "wallet" && payment.wallet) {
    fields.push({ label: "Wallet", value: payment.wallet });
  }
  if (reference) {
    fields.push({ label: "Reference No", value: reference });
  }
  return fields;
}

function isChequePaymentMethod(method: string | null | undefined): boolean {
  const m = (method ?? "").trim().toLowerCase();
  return m === "cheque" || m === "check" || m === "demand_draft" || m === "dd";
}

function resolveLatestCompletedOrderPayment(
  payments: FranchiseePayment[] | undefined,
): FranchiseePayment | null {
  if (!payments?.length) return null;
  const completed = payments.filter(
    (p) => p.status === PaymentRecordStatus.Completed,
  );
  if (completed.length === 0) return null;
  completed.sort((a, b) => {
    const ta = a.paidAt ? new Date(a.paidAt).getTime() : 0;
    const tb = b.paidAt ? new Date(b.paidAt).getTime() : 0;
    return tb - ta;
  });
  return completed[0] ?? null;
}

/**
 * Payment panel for the DC: mode label, method-specific detail columns, and
 * the amount. Cheque payments carry cheque columns; UPI carries the VPA and
 * reference; other modes only what applies to them — never blank cheque slots.
 */
function resolveDcPaymentPanel(
  orderPaymentStatus: OrderPaymentStatus,
  payment: FranchiseePayment | null,
  orderTotal: number,
): {
  paymentModeLabel: string;
  paymentFields: PaymentPanelField[];
  paymentAmount: string;
} {
  const unpaid = { paymentFields: [], paymentAmount: "0.00" };

  if (orderPaymentStatus === OrderPaymentStatus.FREE) {
    return { paymentModeLabel: "Free", ...unpaid };
  }
  if (orderPaymentStatus === OrderPaymentStatus.PENDING) {
    return { paymentModeLabel: "Pending", ...unpaid };
  }
  if (orderPaymentStatus === OrderPaymentStatus.FAILED) {
    return { paymentModeLabel: "Failed", ...unpaid };
  }
  if (orderPaymentStatus === OrderPaymentStatus.REFUNDED) {
    return { paymentModeLabel: "Refunded", ...unpaid };
  }

  if (orderPaymentStatus === OrderPaymentStatus.PAID) {
    if (!payment) {
      return {
        paymentModeLabel: "Cash",
        paymentFields: [],
        paymentAmount: roundMoney(orderTotal).toFixed(2),
      };
    }
    const paymentAmount = roundMoney(Number(payment.amount ?? 0)).toFixed(2);
    if (isChequePaymentMethod(payment.method)) {
      const ad = (payment.acquirerData ?? {}) as Record<string, unknown>;
      const chequeNo = readAcquirerString(ad, [
        "cheque_number",
        "chequeNumber",
        "cheque_no",
        "instrument_number",
        "instrumentNumber",
      ]);
      const chequeDateRaw = readAcquirerString(ad, [
        "cheque_date",
        "chequeDate",
        "instrument_date",
      ]);
      const bankFromAd = readAcquirerString(ad, [
        "bank_name",
        "bankName",
        "drawee_bank",
      ]);
      const bankName =
        [payment.bank, bankFromAd].find((b) => b && String(b).trim()) ?? "";
      return {
        paymentModeLabel: "Cheque",
        paymentFields: [
          { label: "Cheque No", value: chequeNo },
          {
            label: "Cheque Date",
            value: chequeDateRaw ? formatMaybeDate(chequeDateRaw) : "",
          },
          { label: "Bank Name", value: String(bankName).trim() },
        ],
        paymentAmount,
      };
    }
    return {
      paymentModeLabel: formatCapturedPaymentMode(payment),
      paymentFields: gatewayPaymentFields(payment),
      paymentAmount,
    };
  }

  return { paymentModeLabel: "—", ...unpaid };
}

/**
 * Issue number in the legacy DC format: IPA/ISU/{state}/{district}/{serial}/{fiscal-year},
 * e.g. IPA/ISU/TN/CHE/00002/26-27. Derived from the order id and date so a
 * regenerated challan for the same order keeps the same number. Missing
 * state/district codes drop out of the path rather than printing blanks.
 */
export function buildDcIssueNo(
  orderId: number,
  orderDate: Date,
  stateCode: string | null | undefined,
  districtCode: string | null | undefined,
): string {
  const y = orderDate.getFullYear() % 100;
  const fyStart = orderDate.getMonth() >= 3 ? y : y - 1; // Indian FY starts in April
  const fy = `${String(fyStart).padStart(2, "0")}-${String((fyStart + 1) % 100).padStart(2, "0")}`;
  return [
    "IPA",
    "ISU",
    stateCode,
    districtCode,
    String(orderId).padStart(5, "0"),
    fy,
  ]
    .filter(Boolean)
    .join("/");
}

export type DeliveryChallanData = {
  franchiseName: string;
  franchiseAddress: string;
  franchiseCode: string;
  issueNo: string;
  materialReqNo: string;
  materialReqDate: string;
  personName: string;
  /** Person receiving the materials at the destination centre. */
  receivedBy: string;
  courierName: string;
  /** PNG/JPEG data URL for the company logo (top-left); null renders a blank slot. */
  logoDataUrl: string | null;
  /** PNG/JPEG data URL for the "Since 2003" badge (top-right); null renders a blank slot. */
  badgeDataUrl: string | null;
  items: Array<{
    serialNo: number;
    itemCode: string;
    itemName: string;
    orderQty: number;
  }>;
  royalty: number;
  materialCost: number;
  registrationKitFee: number;
  others: number;
  total: number;
  paymentMode: string;
  /** Method-specific columns (cheque details, UPI ID, …); empty for cash/free. */
  paymentFields: PaymentPanelField[];
  paymentAmount: string;
  narration: string;
};

const COMPANY_NAME = "IDEAL PLAY ABACUS INDIA PRIVATE LTD.,";
const COMPANY_ADDRESS_LINES = [
  "#2A, First Floor, Dr. Radhakrishnan Salai 3rd Street,",
  "Mylapore, Chennai - 600 004.",
  "Ph: 044-28471141/42/43",
  "Email: contact@playabacusindia.com | Website: www.playabacusindia.com",
];

const TABLE_LAYOUT = {
  hLineWidth: () => 0.75,
  vLineWidth: () => 0.75,
  hLineColor: () => "#000000",
  vLineColor: () => "#000000",
  paddingLeft: () => 6,
  paddingRight: () => 6,
  paddingTop: () => 5,
  paddingBottom: () => 5,
};

/** Borderless label/value grid inside the despatch-details box. */
const META_GRID_LAYOUT = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 4,
  paddingTop: () => 2.5,
  paddingBottom: () => 2.5,
};

const HEADER_FILL = "#e8e8e8";

function metaRow(label: string, value: string): Content[] {
  return [{ text: label, bold: true }, { text: toWinAnsi(value) }];
}

export function buildChallanDocDefinition(
  data: DeliveryChallanData,
): TDocumentDefinitions {
  const formatQty = (qty: number): string =>
    Number.isInteger(qty) ? String(qty) : qty.toFixed(2);

  const itemRows = data.items.map((item) => [
    { text: String(item.serialNo), alignment: "center" as const },
    toWinAnsi(item.itemCode),
    toWinAnsi(item.itemName),
    { text: formatQty(item.orderQty), alignment: "center" as const },
  ]);

  const headerCell = (text: string): Content => ({
    text,
    bold: true,
    fillColor: HEADER_FILL,
    alignment: "center",
  });

  const headerImage = (dataUrl: string | null): Content =>
    dataUrl
      ? { image: dataUrl, fit: [62, 62], width: 70 }
      : { text: "", width: 70 };

  const signatureLine = (label: string, name?: string): Content => ({
    stack: [
      {
        canvas: [
          { type: "line", x1: 0, y1: 0, x2: 140, y2: 0, lineWidth: 0.75 },
        ],
        margin: [0, 30, 0, 3],
      },
      { text: label, bold: true },
      ...(name
        ? [
            {
              text: toWinAnsi(name),
              fontSize: 8.5,
              margin: [0, 2, 0, 0],
            } as Content,
          ]
        : []),
    ],
  });

  const paymentColumnCount = data.paymentFields.length + 2;

  // Full-page frame inset 6mm — inside the paper edge, outside the 10-12mm
  // content margins; drawn as background so it repeats on overflow pages.
  const BORDER_INSET = 6 * MM;

  return {
    pageSize: "A4",
    pageMargins: [12 * MM, 10 * MM, 12 * MM, 11 * MM],
    defaultStyle: { font: "Helvetica", fontSize: 9.5, lineHeight: 1.15 },
    info: { title: "Delivery Challan" },
    background: (_currentPage, pageSize) => ({
      canvas: [
        {
          type: "rect",
          x: BORDER_INSET,
          y: BORDER_INSET,
          w: pageSize.width - 2 * BORDER_INSET,
          h: pageSize.height - 2 * BORDER_INSET,
          lineWidth: 1,
        },
      ],
    }),
    content: [
      {
        columns: [
          headerImage(data.logoDataUrl),
          {
            stack: [
              { text: COMPANY_NAME, fontSize: 13, bold: true },
              ...COMPANY_ADDRESS_LINES.map(
                (line): Content => ({
                  text: line,
                  fontSize: 8.5,
                  margin: [0, 1.5, 0, 0],
                }),
              ),
            ],
            alignment: "center",
          },
          headerImage(data.badgeDataUrl),
        ],
        columnGap: 8,
        margin: [0, 0, 0, 10],
      },
      {
        canvas: [
          { type: "line", x1: 0, y1: 0, x2: 545, y2: 0, lineWidth: 1 },
        ],
        margin: [0, 0, 0, 10],
      },
      {
        text: "DELIVERY CHALLAN",
        fontSize: 12,
        bold: true,
        alignment: "center",
        decoration: "underline",
        margin: [0, 0, 0, 12],
      },
      {
        // To-address and despatch details share one bordered box, the details
        // as an aligned label/value grid — mirrors the legacy printed DC.
        table: {
          widths: ["*", 240],
          body: [
            [
              {
                margin: [4, 4, 6, 4],
                stack: [
                  { text: "To,", bold: true, margin: [0, 0, 0, 3] },
                  { text: toWinAnsi(data.franchiseName), bold: true },
                  {
                    text: toWinAnsi(data.franchiseAddress),
                    margin: [0, 3, 0, 0],
                  },
                  {
                    text: [
                      { text: "Centre Code: ", bold: true },
                      toWinAnsi(data.franchiseCode),
                    ],
                    margin: [0, 12, 0, 0],
                  },
                  {
                    text: [{ text: "Renewal Status: ", bold: true }, "Yes"],
                    margin: [0, 4, 0, 0],
                  },
                ],
              },
              {
                margin: [4, 4, 4, 4],
                table: {
                  widths: [95, "*"],
                  body: [
                    metaRow("Issue No.", data.issueNo),
                    metaRow("Date", data.materialReqDate),
                    metaRow("Your Ref.", data.materialReqNo),
                    metaRow("Mode of Delivery", "Courier/Travels/Direct"),
                    metaRow("Person Name", data.receivedBy),
                    metaRow("Courier/Trans Name", data.courierName),
                  ],
                },
                layout: META_GRID_LAYOUT,
              },
            ],
          ],
        },
        layout: TABLE_LAYOUT,
        margin: [0, 0, 0, 12],
      },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [30, 110, "*", 45],
          body: [
            [
              headerCell("S.No"),
              headerCell("Item Code"),
              headerCell("Item Name"),
              headerCell("Qty"),
            ],
            ...itemRows,
          ],
        },
        layout: TABLE_LAYOUT,
        margin: [0, 0, 0, 16],
      },
      {
        // Payment breakdown + payment panel move to the next page together.
        unbreakable: true,
        stack: [
          {
            text: "Payment Details Info",
            bold: true,
            margin: [0, 0, 0, 6],
          },
          {
            table: {
              headerRows: 1,
              widths: ["*", "*", "*", "*", "*"],
              body: [
                [
                  headerCell("Royalty"),
                  headerCell("Material Cost"),
                  headerCell("Registration Kit Fee"),
                  headerCell("Others"),
                  headerCell("Total"),
                ],
                [
                  { text: data.royalty.toFixed(2), alignment: "center" },
                  { text: data.materialCost.toFixed(2), alignment: "center" },
                  {
                    text: data.registrationKitFee.toFixed(2),
                    alignment: "center",
                  },
                  { text: data.others.toFixed(2), alignment: "center" },
                  {
                    text: data.total.toFixed(2),
                    alignment: "center",
                    bold: true,
                  },
                ],
              ],
            },
            layout: TABLE_LAYOUT,
            margin: [0, 0, 0, 14],
          },
          {
            // Columns are method-specific: cheque details for cheques, UPI ID
            // for UPI, nothing extra for cash — never blank cheque slots.
            table: {
              headerRows: 1,
              widths: Array(paymentColumnCount).fill("*"),
              body: [
                [
                  headerCell("Payment Mode"),
                  ...data.paymentFields.map((f) => headerCell(f.label)),
                  headerCell("Amount"),
                ],
                [
                  {
                    text: toWinAnsi(data.paymentMode),
                    alignment: "center",
                  },
                  ...data.paymentFields.map(
                    (f): Content => ({
                      text: toWinAnsi(f.value),
                      alignment: "center",
                    }),
                  ),
                  { text: data.paymentAmount, alignment: "center" },
                ],
              ],
            },
            layout: TABLE_LAYOUT,
            margin: [0, 0, 0, 14],
          },
          {
            text: [
              { text: "Received by: ", bold: true },
              toWinAnsi(data.receivedBy),
            ],
            margin: [0, 0, 0, 5],
          },
          {
            text: [
              { text: "Narration: ", bold: true },
              toWinAnsi(data.narration),
            ],
            margin: [0, 0, 0, 10],
          },
          {
            columns: [
              signatureLine("Verified By", data.personName),
              signatureLine("Receiver's Signature & Seal"),
              {
                stack: [
                  { text: `For ${COMPANY_NAME}`, bold: true },
                  {
                    canvas: [
                      {
                        type: "line",
                        x1: 0,
                        y1: 0,
                        x2: 140,
                        y2: 0,
                        lineWidth: 0.75,
                      },
                    ],
                    margin: [0, 17, 0, 3],
                  },
                  { text: "Authorised Signatory", bold: true },
                ],
              },
            ],
            columnGap: 16,
            margin: [0, 18, 0, 0],
          },
          {
            text: "Acknowledge a copy of this Delivery Challan for receipt of materials in good condition.",
            fontSize: 8.5,
            alignment: "center",
            margin: [0, 20, 0, 0],
          },
        ],
      },
    ],
  };
}

/**
 * Header images ship with the repo under `assets/dc/` (uploads/ is gitignored,
 * so a logo dropped there never reaches deployments). Missing file → blank slot.
 */
function loadDcAssetDataUrl(root: string, filename: string): string | null {
  const assetPath = path.join(root, "assets", "dc", filename);
  if (!fs.existsSync(assetPath)) return null;
  const buf = fs.readFileSync(assetPath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

@Injectable()
export class GenerateDeliveryChallanService {
  private readonly outputDir: string;

  constructor() {
    const root = resolveProjectRoot();
    this.outputDir = path.join(root, "uploads", "delivery-challans");
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  async execute(
    orderId: number,
    verifiedBy?: string,
    carrier?: string,
  ): Promise<string> {
    const order = await OrderRecord.findByPk(orderId, {
      include: [
        { association: "franchise" },
        { association: "franchisee", required: false },
        {
          association: "items",
          include: [
            { association: "inventoryItem" },
            { association: "student" },
          ],
        },
        { association: "dispatchItems", required: false },
        { association: "payments", required: false },
      ],
    });

    if (!order) {
      throw new Error(`Order ${orderId} not found for challan generation`);
    }

    const franchise = order.franchise!;
    // Street addresses often already end with the city/pincode — don't repeat them
    const addressLower = (franchise.address ?? "").toLowerCase();
    const franchiseAddress = [
      franchise.address,
      ...[franchise.city, franchise.state, franchise.pincode].filter(
        (part) => part && !addressLower.includes(String(part).toLowerCase()),
      ),
    ]
      .filter(Boolean)
      .join(", ");

    let items: Array<{
      serialNo: number;
      itemCode: string;
      itemName: string;
      orderQty: number;
    }>;

    if (
      order.orderType === OrderType.CERTIFICATE_DISPATCH ||
      order.orderType === OrderType.ID_CARD_DISPATCH
    ) {
      const dispatchRows = ((order as any).dispatchItems ?? []) as Array<{
        itemType: string;
        studentId: number;
        studentName: string;
        rollNo: string;
        levelId: number | null;
        progressionId: number | null;
      }>;
      items = dispatchRows.map((item, idx) => {
        const isCert = item.itemType === "CERTIFICATE";
        return {
          serialNo: idx + 1,
          itemCode: isCert
            ? `CERT/${item.progressionId ?? ""}`
            : `IDCARD/${item.studentId}`,
          itemName: isCert
            ? `Certificate – ${item.studentName} (Level ${item.levelId ?? "—"})`
            : `ID Card – ${item.studentName}`,
          orderQty: 1,
        };
      });
    } else {
      // Consolidate items by inventoryItemId, summing quantities
      const itemsMap = new Map<
        number,
        { itemCode: string; itemName: string; orderQty: number }
      >();
      for (const line of (order.items ?? []) as OrderLineRecord[]) {
        const inv = line.inventoryItem!;
        const existing = itemsMap.get(line.inventoryItemId);
        if (existing) {
          existing.orderQty += line.quantity;
        } else {
          itemsMap.set(line.inventoryItemId, {
            itemCode: `IPA/ITM/${String(line.inventoryItemId).padStart(5, "0")}/11-12`,
            itemName: inv.name,
            orderQty: line.quantity,
          });
        }
      }

      items = Array.from(itemsMap.values()).map((item, idx) => ({
        serialNo: idx + 1,
        ...item,
      }));
    }

    const invoicePreview = (order as any).invoicePreview as
      | Record<string, unknown>
      | null
      | undefined;
    const totals = paymentTotalsFromInvoicePreview(
      invoicePreview,
      Number(order.totalAmount ?? 0),
    );
    const latestPayment = resolveLatestCompletedOrderPayment(
      (order as any).payments as FranchiseePayment[] | undefined,
    );
    const panel = resolveDcPaymentPanel(
      order.paymentStatus,
      latestPayment,
      totals.total,
    );
    const root = resolveProjectRoot();

    const orderDate = ((order as any).createdAt as Date) ?? new Date();

    const docDefinition = buildChallanDocDefinition({
      franchiseName: franchise.name,
      franchiseAddress,
      franchiseCode: franchise.code ?? "",
      issueNo: buildDcIssueNo(
        orderId,
        orderDate,
        franchise.stateCode,
        franchise.districtCode,
      ),
      materialReqNo: order.referenceId,
      materialReqDate: format(orderDate, "dd/MM/yyyy"),
      personName: verifiedBy ?? "Admin",
      receivedBy: order.franchisee?.name ?? "",
      courierName: carrier ?? "",
      logoDataUrl: loadDcAssetDataUrl(root, "ipa-logo.png"),
      badgeDataUrl: loadDcAssetDataUrl(root, "since-2003.png"),
      items,
      royalty: totals.royalty,
      materialCost: totals.materialCost,
      registrationKitFee: totals.registrationKitFee,
      others: totals.others,
      total: totals.total,
      paymentMode: panel.paymentModeLabel,
      paymentFields: panel.paymentFields,
      paymentAmount: panel.paymentAmount,
      narration: order.notes ?? "",
    });

    const filename = `${orderId}-${Date.now()}.pdf`;
    const filePath = path.join(this.outputDir, filename);
    const pdf = await renderPdfToBuffer(docDefinition);
    fs.writeFileSync(filePath, pdf);

    return `delivery-challans/${filename}`;
  }
}
