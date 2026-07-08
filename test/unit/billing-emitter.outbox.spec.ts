import { BillingEventEmitter } from '@billing/events/billing.emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  PaymentAbandonedEvent,
  PaymentVerifiedEvent,
} from '@shared/events/domain-events.classes';
import {
  PaymentPayerType,
  PaymentType,
} from '@shared/enums/domain.enums';

function makeDeps() {
  const outbox = { publish: jest.fn(async (_input: any) => ({ id: 1 })) };
  return { outbox };
}

function makeEmitter(deps: ReturnType<typeof makeDeps>) {
  return new BillingEventEmitter(deps.outbox as any);
}

describe('BillingEventEmitter — durable publishes (F21)', () => {
  it('emitPaymentVerified publishes PAYMENT_VERIFIED via the outbox with the event as payload', async () => {
    const deps = makeDeps();
    const emitter = makeEmitter(deps);
    const event = new PaymentVerifiedEvent(
      55,
      9,
      PaymentType.ORDER_PAYMENT,
      123,
    );

    await emitter.emitPaymentVerified(event);

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input).toMatchObject({
      eventName: DomainEvent.PAYMENT_VERIFIED,
      aggregateName: 'franchisee-payment',
      aggregateId: 55,
      correlationId: '55',
    });
    // the event object rides the outbox as-is (no plaintext concerns here)
    expect(input.payload).toBe(event);
  });

  it('emitPaymentAbandoned publishes PAYMENT_ABANDONED via the outbox with the event as payload', async () => {
    const deps = makeDeps();
    const emitter = makeEmitter(deps);
    const event = new PaymentAbandonedEvent(
      88,
      PaymentType.ORDER_PAYMENT,
      9,
      null,
      123,
      'abandoned at checkout',
      PaymentPayerType.FRANCHISEE,
    );

    await emitter.emitPaymentAbandoned(event);

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input).toMatchObject({
      eventName: DomainEvent.PAYMENT_ABANDONED,
      aggregateName: 'franchisee-payment',
      aggregateId: 88,
      correlationId: '88',
    });
    expect(input.payload).toBe(event);
  });

  it('emitPaymentCaptured still publishes BILLING_PAYMENT_CAPTURED via the outbox', async () => {
    const deps = makeDeps();
    const emitter = makeEmitter(deps);
    const event = new PaymentVerifiedEvent(
      55,
      9,
      PaymentType.ORDER_PAYMENT,
      123,
    );

    await emitter.emitPaymentCaptured(event);

    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input).toMatchObject({
      eventName: DomainEvent.BILLING_PAYMENT_CAPTURED,
      aggregateName: 'franchisee-payment',
      aggregateId: 55,
    });
  });
});
