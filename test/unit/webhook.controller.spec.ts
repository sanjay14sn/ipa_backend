import * as crypto from 'crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { BillingWebhookController } from '@billing/controllers/webhook.controller';
import { ErrorException } from '@shared/errors/error-exception';

const SECRET = 'whsec_test';

function sign(body: string, secret = SECRET) {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function makeController(secret: string | undefined = SECRET) {
  const config = {
    get: jest.fn((key: string) =>
      key === 'razorpay.webhookSecret' ? secret : undefined,
    ),
  };
  const payments = {
    applyGatewayCapture: jest.fn().mockResolvedValue({ completed: true }),
    applyGatewayRefundOutcome: jest.fn().mockResolvedValue({ applied: true }),
  };
  const controller = new BillingWebhookController(
    config as any,
    payments as any,
  );
  return { controller, payments };
}

function makeRequest(payload: Record<string, unknown>) {
  const raw = JSON.stringify(payload);
  return {
    req: { rawBody: Buffer.from(raw, 'utf8'), body: payload } as any,
    raw,
  };
}

describe('BillingWebhookController POST /billing/webhook/razorpay', () => {
  it('503s when the webhook secret is not configured', async () => {
    const { controller, payments } = makeController('');
    const { req, raw } = makeRequest({ event: 'payment.captured' });

    await expect(controller.razorpay(sign(raw), req)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(payments.applyGatewayCapture).not.toHaveBeenCalled();
  });

  it('400s on an invalid signature', async () => {
    const { controller, payments } = makeController();
    const { req } = makeRequest({ event: 'payment.captured' });

    const err = await controller
      .razorpay('deadbeef', req)
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ErrorException);
    expect((err as ErrorException).code).toBe('BAD_REQUEST');
    expect(payments.applyGatewayCapture).not.toHaveBeenCalled();
  });

  it('routes payment.captured to applyGatewayCapture with the gateway ids', async () => {
    const { controller, payments } = makeController();
    const { req, raw } = makeRequest({
      event: 'payment.captured',
      payload: {
        payment: { entity: { id: 'pay_77', order_id: 'order_66' } },
      },
    });

    await expect(controller.razorpay(sign(raw), req)).resolves.toEqual({
      ok: true,
    });
    expect(payments.applyGatewayCapture).toHaveBeenCalledWith({
      razorpayOrderId: 'order_66',
      razorpayPaymentId: 'pay_77',
    });
  });

  it.each([
    ['refund.processed', 'processed'],
    ['refund.failed', 'failed'],
  ])('routes %s to applyGatewayRefundOutcome', async (eventName, outcome) => {
    const { controller, payments } = makeController();
    const { req, raw } = makeRequest({
      event: eventName,
      payload: {
        refund: { entity: { id: 'rfnd_5', payment_id: 'pay_77' } },
      },
    });

    await expect(controller.razorpay(sign(raw), req)).resolves.toEqual({
      ok: true,
    });
    expect(payments.applyGatewayRefundOutcome).toHaveBeenCalledWith({
      refundId: 'rfnd_5',
      razorpayPaymentId: 'pay_77',
      outcome,
    });
  });

  it('acknowledges unknown events without dispatching anything', async () => {
    const { controller, payments } = makeController();
    const { req, raw } = makeRequest({
      event: 'invoice.paid',
      payload: {},
    });

    await expect(controller.razorpay(sign(raw), req)).resolves.toEqual({
      ok: true,
    });
    expect(payments.applyGatewayCapture).not.toHaveBeenCalled();
    expect(payments.applyGatewayRefundOutcome).not.toHaveBeenCalled();
  });

  it('propagates handler errors (Razorpay retries on 5xx)', async () => {
    const { controller, payments } = makeController();
    payments.applyGatewayCapture.mockRejectedValue(new Error('db down'));
    const { req, raw } = makeRequest({
      event: 'payment.captured',
      payload: {
        payment: { entity: { id: 'pay_77', order_id: 'order_66' } },
      },
    });

    await expect(controller.razorpay(sign(raw), req)).rejects.toThrow(
      'db down',
    );
  });
});
