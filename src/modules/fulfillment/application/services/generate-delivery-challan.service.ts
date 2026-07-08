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
  const base =
    RAZORPAY_METHOD_LABEL[raw] ??
    raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  if (raw === "netbanking" && payment.bank) {
    return `${base} (${payment.bank})`;
  }
  if (raw === "wallet" && payment.wallet) {
    return `${base} (${payment.wallet})`;
  }
  if (raw === "upi" && payment.vpa) {
    return `${base} (${payment.vpa})`;
  }
  return base;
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

function resolveDcPaymentPanel(
  orderPaymentStatus: OrderPaymentStatus,
  payment: FranchiseePayment | null,
): {
  paymentModeLabel: string;
  chequeNo: string;
  chequeDate: string;
  bankName: string;
  chequeAmount: string;
} {
  const emptyCheque = {
    chequeNo: "",
    chequeDate: "",
    bankName: "",
    chequeAmount: "0.00",
  };

  if (orderPaymentStatus === OrderPaymentStatus.FREE) {
    return { paymentModeLabel: "Free", ...emptyCheque };
  }
  if (orderPaymentStatus === OrderPaymentStatus.PENDING) {
    return { paymentModeLabel: "Pending", ...emptyCheque };
  }
  if (orderPaymentStatus === OrderPaymentStatus.FAILED) {
    return { paymentModeLabel: "Failed", ...emptyCheque };
  }
  if (orderPaymentStatus === OrderPaymentStatus.REFUNDED) {
    return { paymentModeLabel: "Refunded", ...emptyCheque };
  }

  if (orderPaymentStatus === OrderPaymentStatus.PAID) {
    if (!payment) {
      return { paymentModeLabel: "Cash", ...emptyCheque };
    }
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
        chequeNo,
        chequeDate: chequeDateRaw ? formatMaybeDate(chequeDateRaw) : "",
        bankName: String(bankName).trim(),
        chequeAmount: roundMoney(Number(payment.amount ?? 0)).toFixed(2),
      };
    }
    return {
      paymentModeLabel: formatCapturedPaymentMode(payment),
      ...emptyCheque,
    };
  }

  return { paymentModeLabel: "—", ...emptyCheque };
}

export type DeliveryChallanData = {
  franchiseName: string;
  franchiseAddress: string;
  franchiseCode: string;
  materialReqNo: string;
  materialReqDate: string;
  personName: string;
  courierName: string;
  /** PNG/JPEG data URL for the company logo; null renders a blank slot. */
  logoDataUrl: string | null;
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
  chequeNo: string;
  chequeDate: string;
  bankName: string;
  chequeAmount: string;
  narration: string;
};

const TABLE_LAYOUT = {
  hLineWidth: () => 0.75,
  vLineWidth: () => 0.75,
  hLineColor: () => "#000000",
  vLineColor: () => "#000000",
  paddingLeft: () => 5,
  paddingRight: () => 5,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

const HEADER_FILL = "#e8e8e8";

function metaCell(label: string, value: string): Content {
  return {
    text: [{ text: `${label}: `, bold: true }, toWinAnsi(value)],
    margin: [0, 1, 0, 1],
  };
}

export function buildChallanDocDefinition(
  data: DeliveryChallanData,
): TDocumentDefinitions {
  const itemRows = data.items.map((item) => [
    { text: String(item.serialNo), alignment: "center" as const },
    toWinAnsi(item.itemCode),
    toWinAnsi(item.itemName),
    { text: item.orderQty.toFixed(2), alignment: "center" as const },
  ]);

  const headerCell = (text: string): Content => ({
    text,
    bold: true,
    fillColor: HEADER_FILL,
    alignment: "center",
  });

  const logo: Content = data.logoDataUrl
    ? { image: data.logoDataUrl, fit: [80, 50], width: 90 }
    : { text: "", width: 90 };

  const signatureLine = (label: string): Content => ({
    stack: [
      {
        canvas: [
          { type: "line", x1: 0, y1: 0, x2: 150, y2: 0, lineWidth: 0.75 },
        ],
        margin: [0, 28, 0, 3],
      },
      { text: label, bold: true },
    ],
  });

  return {
    pageSize: "A4",
    pageMargins: [10 * MM, 10 * MM, 10 * MM, 10 * MM],
    defaultStyle: { font: "Helvetica", fontSize: 9.5 },
    info: { title: "Delivery Challan" },
    content: [
      {
        columns: [
          logo,
          {
            stack: [
              {
                text: "INDIAN PROFESSIONALS ACADEMY",
                fontSize: 14,
                bold: true,
              },
              { text: "Abacus Education Centre", margin: [0, 2, 0, 0] },
            ],
            alignment: "center",
            margin: [0, 6, 0, 0],
          },
          { text: "", width: 90 },
        ],
        margin: [0, 0, 0, 10],
      },
      {
        text: "DELIVERY CHALLAN",
        fontSize: 12,
        bold: true,
        alignment: "center",
        decoration: "underline",
        margin: [0, 0, 0, 10],
      },
      {
        columns: [
          {
            width: "*",
            stack: [
              { text: "To,", bold: true, margin: [0, 0, 0, 2] },
              { text: toWinAnsi(data.franchiseName), bold: true },
              { text: toWinAnsi(data.franchiseAddress), margin: [0, 1, 0, 4] },
              metaCell("Centre Code", data.franchiseCode),
              metaCell("Renewal Status", "Yes"),
            ],
          },
          {
            width: "*",
            stack: [
              metaCell("Date", data.materialReqDate),
              metaCell("Your Ref", data.materialReqNo),
              metaCell("Issue No", ""),
              metaCell("Mode of Delivery", "Courier/Travels/Direct"),
              metaCell("Verified By", data.personName),
              metaCell("Courier", data.courierName),
            ],
          },
        ],
        columnGap: 16,
        margin: [0, 0, 0, 10],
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
        margin: [0, 0, 0, 12],
      },
      {
        // Payment breakdown + payment panel move to the next page together.
        unbreakable: true,
        stack: [
          {
            text: "Payment Details Info",
            bold: true,
            margin: [0, 0, 0, 4],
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
            margin: [0, 0, 0, 12],
          },
          {
            table: {
              headerRows: 1,
              widths: ["*", "*", "*", "*", "*"],
              body: [
                [
                  headerCell("Payment Mode"),
                  headerCell("Cheque No"),
                  headerCell("Cheque Date"),
                  headerCell("Bank Name"),
                  headerCell("Amount"),
                ],
                [
                  {
                    text: toWinAnsi(data.paymentMode),
                    alignment: "center",
                  },
                  { text: toWinAnsi(data.chequeNo), alignment: "center" },
                  { text: toWinAnsi(data.chequeDate), alignment: "center" },
                  { text: toWinAnsi(data.bankName), alignment: "center" },
                  { text: data.chequeAmount, alignment: "center" },
                ],
              ],
            },
            layout: TABLE_LAYOUT,
            margin: [0, 0, 0, 12],
          },
          {
            text: [
              { text: "Narration: ", bold: true },
              toWinAnsi(data.narration),
            ],
            margin: [0, 0, 0, 8],
          },
          {
            columns: [
              signatureLine("Verified By"),
              { text: "", width: "*" },
              signatureLine("Receiver's Signature & Seal"),
            ],
            margin: [0, 20, 0, 0],
          },
        ],
      },
    ],
  };
}

/** Company logo slot: `uploads/dc-logo.png` when present (added by ops later). */
function loadLogoDataUrl(root: string): string | null {
  const logoPath = path.join(root, "uploads", "dc-logo.png");
  if (!fs.existsSync(logoPath)) return null;
  const buf = fs.readFileSync(logoPath);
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
    const franchiseAddress = [
      franchise.address,
      franchise.city,
      franchise.state,
      franchise.pincode,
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
    const panel = resolveDcPaymentPanel(order.paymentStatus, latestPayment);

    const docDefinition = buildChallanDocDefinition({
      franchiseName: franchise.name,
      franchiseAddress,
      franchiseCode: `IPA/AN/ITM/OIL/${franchise.id}/884`,
      materialReqNo: order.referenceId,
      materialReqDate: format(
        (order as any).createdAt ?? new Date(),
        "dd/MM/yyyy",
      ),
      personName: verifiedBy ?? "Admin",
      courierName: carrier ?? "",
      logoDataUrl: loadLogoDataUrl(resolveProjectRoot()),
      items,
      royalty: totals.royalty,
      materialCost: totals.materialCost,
      registrationKitFee: totals.registrationKitFee,
      others: totals.others,
      total: totals.total,
      paymentMode: panel.paymentModeLabel,
      chequeNo: panel.chequeNo,
      chequeDate: panel.chequeDate,
      bankName: panel.bankName,
      chequeAmount: panel.chequeAmount,
      narration: order.notes ?? "",
    });

    const filename = `${orderId}-${Date.now()}.pdf`;
    const filePath = path.join(this.outputDir, filename);
    const pdf = await renderPdfToBuffer(docDefinition);
    fs.writeFileSync(filePath, pdf);

    return `delivery-challans/${filename}`;
  }
}
