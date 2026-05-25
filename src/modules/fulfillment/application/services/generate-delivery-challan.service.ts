import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import puppeteer from "puppeteer";
import { format, isValid, parseISO } from "date-fns";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import { OrderLineRecord } from "@order-management/infrastructure/persistence/order-line.model";
import {
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from "@shared/enums/domain.enums";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";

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
  return escapeHtml(s);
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

@Injectable()
export class GenerateDeliveryChallanService {
  private readonly templatePath: string;
  private readonly outputDir: string;

  constructor() {
    const root = resolveProjectRoot();
    this.templatePath = path.join(root, "uploads", "dc.html");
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

    const html = this.buildHtml({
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

    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: "load" });
      await page.pdf({
        path: filePath,
        format: "A4",
        printBackground: true,
        margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
      });
    } finally {
      await browser.close();
    }

    return `delivery-challans/${filename}`;
  }

  private buildHtml(data: {
    franchiseName: string;
    franchiseAddress: string;
    franchiseCode: string;
    materialReqNo: string;
    materialReqDate: string;
    personName: string;
    courierName: string;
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
  }): string {
    if (!fs.existsSync(this.templatePath)) {
      throw new Error(`DC template not found at: ${this.templatePath}`);
    }

    let html = fs.readFileSync(this.templatePath, "utf-8");

    html = html.replace("{{FRANCHISE_NAME}}", escapeHtml(data.franchiseName));
    html = html.replace(
      "{{FRANCHISE_ADDRESS}}",
      escapeHtml(data.franchiseAddress),
    );
    html = html.replace("{{CENTRE_CODE}}", escapeHtml(data.franchiseCode));
    html = html.replace("{{RENEWAL_STATUS}}", "Yes");
    html = html.replace("{{ISSUE_NO}}", "");
    html = html.replace("{{DATE}}", escapeHtml(data.materialReqDate));
    html = html.replace("{{YOUR_REF}}", escapeHtml(data.materialReqNo));
    html = html.replace("{{MODE_OF_DELIVERY}}", "Courier/Travels/Direct");
    html = html.replace("{{PERSON_NAME}}", escapeHtml(data.personName));
    html = html.replace("{{COURIER_NAME}}", escapeHtml(data.courierName));

    const itemRows = data.items
      .map(
        (item) =>
          `<tr>
            <td style="text-align: center;">${item.serialNo}</td>
            <td>${escapeHtml(item.itemCode)}</td>
            <td>${escapeHtml(item.itemName)}</td>
            <td style="text-align: center;">${item.orderQty.toFixed(2)}</td>
          </tr>`,
      )
      .join("");

    html = html.replace(
      /(<th[^>]*>Item Code<\/th>[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>)/,
      `$1${itemRows}$2`,
    );

    html = html.replace("{{ROYALTY}}", data.royalty.toFixed(2));
    html = html.replace("{{MATERIAL_COST}}", data.materialCost.toFixed(2));
    html = html.replace("{{REG_KIT_FEE}}", data.registrationKitFee.toFixed(2));
    html = html.replace("{{OTHERS}}", data.others.toFixed(2));
    html = html.replace("{{TOTAL}}", data.total.toFixed(2));
    html = html.replace("{{PAYMENT_MODE}}", escapeHtml(data.paymentMode));
    html = html.replace("{{CHEQUE_NO}}", escapeHtml(data.chequeNo));
    html = html.replace("{{CHEQUE_DATE}}", escapeHtml(data.chequeDate));
    html = html.replace("{{BANK_NAME}}", escapeHtml(data.bankName));
    html = html.replace("{{CHEQUE_AMOUNT}}", data.chequeAmount);
    html = html.replace("{{NARRATION}}", escapeHtml(data.narration));

    return html;
  }
}
