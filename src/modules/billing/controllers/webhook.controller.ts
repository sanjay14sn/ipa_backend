import {
  Controller,
  Headers,
  Logger,
  Post,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import * as crypto from "crypto";
import { ErrorException } from "@shared/errors/error-exception";
import { PaymentService } from "../application/services/payment.service";

type RazorpayWebhookEvent = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string } };
    refund?: { entity?: { id?: string; payment_id?: string } };
  };
};

/**
 * Razorpay webhook — the server-to-server payment truth channel (F22).
 * Deliberately unguarded: authenticity comes from the HMAC signature over the
 * raw body, not from a session. Handler errors propagate as 5xx so Razorpay
 * redelivers; idempotence comes from the completion path's row lock (no
 * webhook-event tombstone by design).
 */
@Controller("billing/webhook")
export class BillingWebhookController {
  private readonly logger = new Logger(BillingWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly payments: PaymentService,
  ) {}

  @Post("razorpay")
  async razorpay(
    @Headers("x-razorpay-signature") signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const secret = this.config.get<string>("razorpay.webhookSecret") || "";
    if (!secret) {
      // Not configured yet — tell Razorpay to keep retrying rather than
      // acknowledging events we cannot authenticate.
      throw new ServiceUnavailableException(
        "Razorpay webhook secret is not configured",
      );
    }

    const rawBody = req.rawBody?.toString("utf8");
    if (!rawBody || !signature) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Missing webhook signature or body",
      );
    }

    // Computed here rather than via the SDK's validateWebhookSignature, which
    // compares with `===` and leaks a timing signal. The project's own
    // RazorpayGateway.verifySignature already uses timingSafeEqual; this keeps
    // the webhook path consistent with it.
    let valid = false;
    try {
      const expected = crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex");
      const expectedBuf = Buffer.from(expected, "hex");
      const providedBuf = Buffer.from(signature, "hex");
      valid =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);
    } catch {
      valid = false;
    }
    if (!valid) {
      this.logger.warn("Razorpay webhook rejected: invalid signature");
      throw new ErrorException("BAD_REQUEST", "Invalid webhook signature");
    }

    const event = (req.body ?? {}) as RazorpayWebhookEvent;
    const eventName = typeof event.event === "string" ? event.event : "";

    switch (eventName) {
      case "payment.captured": {
        const entity = event.payload?.payment?.entity;
        const razorpayOrderId =
          typeof entity?.order_id === "string" ? entity.order_id : "";
        const razorpayPaymentId =
          typeof entity?.id === "string" ? entity.id : "";
        if (!razorpayOrderId || !razorpayPaymentId) {
          throw new ErrorException(
            "BAD_REQUEST",
            "Malformed payment.captured payload",
          );
        }
        await this.payments.applyGatewayCapture({
          razorpayOrderId,
          razorpayPaymentId,
        });
        return { ok: true };
      }
      case "refund.processed":
      case "refund.failed": {
        const entity = event.payload?.refund?.entity;
        const refundId = typeof entity?.id === "string" ? entity.id : "";
        const razorpayPaymentId =
          typeof entity?.payment_id === "string" ? entity.payment_id : "";
        if (!refundId || !razorpayPaymentId) {
          throw new ErrorException(
            "BAD_REQUEST",
            "Malformed refund webhook payload",
          );
        }
        await this.payments.applyGatewayRefundOutcome({
          refundId,
          razorpayPaymentId,
          outcome: eventName === "refund.processed" ? "processed" : "failed",
        });
        return { ok: true };
      }
      default:
        // Unsubscribed/unknown events are acknowledged so Razorpay stops retrying.
        return { ok: true };
    }
  }
}
