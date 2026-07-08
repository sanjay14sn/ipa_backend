import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as crypto from "crypto";
import Razorpay from "razorpay";
import { ErrorException } from "@shared/errors/error-exception";
import { CapturedPaymentDetails } from "../../domain/entities/franchisee-payment.entity";

function razorpayErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const e = err as Record<string, unknown>;
    const nested = e.error as Record<string, unknown> | undefined;
    if (nested && typeof nested.description === "string") {
      return nested.description;
    }
    if (typeof e.description === "string") return e.description;
    if (typeof e.message === "string") return e.message;
    try {
      return JSON.stringify(err);
    } catch {
      return "Razorpay request failed";
    }
  }
  return String(err);
}

export interface IPaymentGateway {
  verifySignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean;
  fetchPayment(
    paymentId: string,
  ): Promise<CapturedPaymentDetails & { status: string }>;
  /** Null in mock/dev (client unset) — inconclusive, never terminal. */
  fetchPaymentsForOrder(
    razorpayOrderId: string,
  ): Promise<Array<{ id: string; status: string }> | null>;
  /** Null in mock/dev (client unset) — inconclusive, never terminal. */
  fetchRefund(
    refundId: string,
  ): Promise<{ id: string; status: string; amount?: number } | null>;
  refundPayment(
    paymentId: string,
    amountPaise: number,
    notes?: Record<string, string>,
    options?: { idempotencyKey?: string },
  ): Promise<{ id: string; status?: string; amount?: number }>;
  createOrder(
    amountPaise: number,
    currency: string,
    receipt: string,
    notes?: Record<string, string>,
  ): Promise<{ id: string }>;
}

@Injectable()
export class RazorpayGateway implements IPaymentGateway {
  private client: Razorpay;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>("razorpay.keyId");
    const secret = this.config.get<string>("razorpay.keySecret");
    if (key && secret) {
      this.client = new Razorpay({ key_id: key, key_secret: secret });
    }
  }

  /** Publishable key for Checkout (safe to send to the client). */
  getKeyId(): string {
    return this.config.get<string>("razorpay.keyId") ?? "";
  }

  verifySignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean {
    const secret = this.config.get<string>("razorpay.keySecret") || "";
    if (!secret) return false;
    const body = `${orderId}|${paymentId}`;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(body)
      .digest("hex");
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected, "hex"),
        Buffer.from(signature, "hex"),
      );
    } catch {
      return false;
    }
  }

  async fetchPayment(
    paymentId: string,
  ): Promise<CapturedPaymentDetails & { status: string }> {
    if (!this.client) return { status: "failed" };
    const p = (await this.client.payments.fetch(paymentId)) as any;
    return {
      status: p.status,
      method: p.method,
      email: p.email,
      contact: p.contact,
      fee: p.fee,
      tax: p.tax,
      bank: p.bank ?? undefined,
      wallet: p.wallet ?? undefined,
      vpa: p.vpa ?? undefined,
      card: p.card ?? undefined,
      acquirer_data: p.acquirer_data ?? undefined,
    };
  }

  /**
   * All gateway payment attempts recorded against a Razorpay order.
   * Returns `null` when the SDK client is not configured (mock/dev):
   * inconclusive — callers must never treat null as a terminal outcome.
   */
  async fetchPaymentsForOrder(
    razorpayOrderId: string,
  ): Promise<Array<{ id: string; status: string }> | null> {
    if (!this.client) return null;
    try {
      const res = (await this.client.orders.fetchPayments(
        razorpayOrderId,
      )) as any;
      const items = Array.isArray(res?.items) ? res.items : [];
      return items.map((p: any) => ({
        id: String(p.id),
        status: String(p.status),
      }));
    } catch (err) {
      throw new ErrorException("BAD_REQUEST", razorpayErrorMessage(err));
    }
  }

  /**
   * Current gateway state of a refund. Returns `null` when the SDK client is
   * not configured (mock/dev) — inconclusive, never terminal.
   */
  async fetchRefund(
    refundId: string,
  ): Promise<{ id: string; status: string; amount?: number } | null> {
    if (!this.client) return null;
    try {
      const r = (await this.client.refunds.fetch(refundId)) as any;
      return {
        id: String(r.id),
        status: String(r.status),
        amount: r.amount != null ? Number(r.amount) : undefined,
      };
    } catch (err) {
      throw new ErrorException("BAD_REQUEST", razorpayErrorMessage(err));
    }
  }

  async refundPayment(
    paymentId: string,
    amountPaise: number,
    notes?: Record<string, string>,
    options?: { idempotencyKey?: string },
  ): Promise<{ id: string; status?: string; amount?: number }> {
    if (!paymentId?.trim()) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Razorpay payment id is required for refund",
      );
    }
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Refund amount must be greater than zero",
      );
    }
    if (!this.client) {
      return {
        id: `mock_refund_${paymentId}`,
        status: "processed",
        amount: amountPaise,
      };
    }
    try {
      const refund = (await (this.client.payments as any).refund(
        paymentId,
        {
          amount: amountPaise,
          notes: notes,
        },
        {
          headers: options?.idempotencyKey
            ? { "X-Razorpay-Idempotency-Key": options.idempotencyKey }
            : {},
        },
      )) as any;
      return {
        id: refund.id,
        status: refund.status,
        amount: refund.amount,
      };
    } catch (err) {
      throw new ErrorException("BAD_REQUEST", razorpayErrorMessage(err));
    }
  }

  async createOrder(
    amountPaise: number,
    currency: string,
    receipt: string,
    notes?: Record<string, string>,
  ): Promise<{ id: string }> {
    if (!this.client) {
      return { id: `mock_${receipt}` };
    }
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Invalid payment amount for Razorpay (paise): ${amountPaise}. Minimum is 100 (1.00 INR).`,
      );
    }
    try {
      const o = await this.client.orders.create({
        amount: amountPaise,
        currency,
        receipt,
        notes,
      } as any);
      return { id: o.id };
    } catch (err) {
      throw new ErrorException("BAD_REQUEST", razorpayErrorMessage(err));
    }
  }
}
