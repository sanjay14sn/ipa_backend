import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { FranchiseePaymentRepository } from "../../infrastructure/repositories/franchisee-payment.repository";
import { PaymentType } from "@shared/enums/domain.enums";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { BillingPaymentListQueryDto } from "../dto/billing-payment-list-query.dto";

/** Full payment detail returned for order detail responses and stored in the payment map. */
export interface PaymentDetail {
  id: number;
  status: string;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  bank: string | null;
  wallet: string | null;
  vpa: string | null;
  email: string | null;
  contact: string | null;
  fee: number | null;
  /** @deprecated Razorpay processing-fee tax. Use `gatewayFeeTaxAmount`. */
  tax: number | null;
  /** Razorpay's tax on the gateway processing fee. */
  gatewayFeeTaxAmount: number | null;
  /** Goods/services GST (18%) on what the franchisee paid for. */
  goodsGstAmount: number | null;
  acquirerData: Record<string, unknown> | null;
}

/** Lean payment row surfaced alongside an agreement detail view. */
export interface AgreementLinkedPaymentDetail {
  id: number;
  amount: number;
  paidAt: string | null;
  method: string | null;
  /** Free-text reference; stored at `acquirerData.reference` for admin-recorded payments. */
  reference: string | null;
  type: string;
  status: string;
  razorpayPaymentId: string | null;
}

@Injectable()
export class BillingReadFacade {
  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  findPaymentById(id: number) {
    return this.payments.findById(id);
  }

  /**
   * Recovery snapshot for the orphan-order-payment listener / reconciler (F1):
   * everything order-management needs to rebuild the order from the stored
   * cart, or decide the row is no longer an orphan.
   */
  async getOrderPaymentForRecovery(paymentId: number): Promise<{
    id: number;
    status: string;
    orderId: number | null;
    type: string;
    franchiseId: string | null;
    franchiseeId: number | null;
    amount: number;
    acquirerData: Record<string, unknown> | null;
  } | null> {
    const row = await this.payments.findById(paymentId);
    if (!row) return null;
    return {
      id: row.id,
      status: String(row.status),
      orderId: row.orderId ?? null,
      type: String(row.type),
      franchiseId: row.franchiseId ?? null,
      franchiseeId: row.franchiseeId ?? null,
      amount: Number(row.amount),
      acquirerData: row.acquirerData ?? null,
    };
  }

  /**
   * Completed ORDER_PAYMENTs with no order, untouched for at least the given
   * window — the orphan reconciler's sweep source (F1).
   */
  async listOrphanCompletedOrderPayments(
    olderThan: Date,
    limit: number,
  ): Promise<Array<{ paymentId: number }>> {
    const rows = await this.payments.findOrphanCompletedOrderPayments(
      olderThan,
      limit,
    );
    return rows.map((row) => ({ paymentId: row.id }));
  }

  /** All completed payments linked to an agreement, newest first. */
  async findPaymentsForAgreement(
    agreementId: number,
  ): Promise<AgreementLinkedPaymentDetail[]> {
    const rows = await this.payments.findCompletedByAgreementId(agreementId);
    return rows.map((row) => {
      const reference = (row.acquirerData as { reference?: unknown } | null)
        ?.reference;
      return {
        id: row.id,
        amount: Number(row.amount),
        paidAt: row.paidAt ? row.paidAt.toISOString() : null,
        method: row.method ?? null,
        reference: typeof reference === "string" ? reference : null,
        type: String(row.type),
        status: String(row.status),
        razorpayPaymentId: row.razorpayPaymentId ?? null,
      };
    });
  }

  async listAdminPayments(
    query: BillingPaymentListQueryDto,
    admin?: AdminJwtPayload,
  ) {
    // Payments are oversight, not order handling: a super admin sees ALL
    // regions' payments; a staff admin stays scoped to their own franchises.
    const visible =
      await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findAdminPaymentsPaginated(
      query,
      visible ?? undefined,
    );
  }

  async listFranchisePaymentSummaries(
    query: ListQueryDto,
    admin?: AdminJwtPayload,
  ) {
    const visible =
      await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findFranchisePaymentSummaries(
      query,
      visible ?? undefined,
    );
  }

  async findCompletedPaymentForAgreement(
    franchiseId: string,
    agreementId: number,
  ) {
    const types = [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ];
    const rows = await this.payments.findCompletedFeesForAgreementResolution(
      franchiseId,
      types,
    );
    for (const row of rows) {
      if (row.agreementId === agreementId) return row;
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return row;
    }
    return null;
  }

  /**
   * Returns the most recent completed-family payment for each orderId.
   * Returns an empty Map (no DB call) when orderIds is empty.
   * Map keys are always a subset of the input orderIds.
   */
  async findCompletedPaymentsByOrderIds(
    orderIds: number[],
  ): Promise<Map<number, PaymentDetail>> {
    if (!orderIds.length) return new Map();
    const rows = await this.payments.findByOrderIds(orderIds);
    const map = new Map<number, PaymentDetail>();
    for (const row of rows) {
      const orderId = row.orderId;
      if (orderId == null) continue;
      if (!map.has(orderId)) {
        // rows are sorted DESC by paidAt — first occurrence is most recent
        map.set(orderId, {
          id: row.id,
          status: String(row.status),
          method: row.method ?? null,
          amount: Number(row.amount),
          currency: row.currency,
          paidAt: row.paidAt ? row.paidAt.toISOString() : null,
          razorpayOrderId: row.razorpayOrderId,
          razorpayPaymentId: row.razorpayPaymentId ?? null,
          bank: row.bank ?? null,
          wallet: row.wallet ?? null,
          vpa: row.vpa ?? null,
          email: row.email ?? null,
          contact: row.contact ?? null,
          fee: row.fee != null ? Number(row.fee) : null,
          tax: row.tax != null ? Number(row.tax) : null,
          gatewayFeeTaxAmount:
            row.gatewayFeeTaxAmount != null
              ? Number(row.gatewayFeeTaxAmount)
              : row.tax != null
                ? Number(row.tax)
                : null,
          goodsGstAmount:
            row.goodsGstAmount != null ? Number(row.goodsGstAmount) : null,
          acquirerData: row.acquirerData ?? null,
        });
      }
    }
    return map;
  }
}
