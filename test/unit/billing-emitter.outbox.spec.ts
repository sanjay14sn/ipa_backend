import { BillingEventEmitter } from '@billing/events/billing.emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  PaymentAbandonedEvent,
  PaymentCapturedEvent,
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
  it('emitPaymentCaptured publishes the single PAYMENT_CAPTURED capture-truth event', async () => {
    const deps = makeDeps();
    const emitter = makeEmitter(deps);
    const event = new PaymentCapturedEvent(
      55,
      9,
      PaymentType.ORDER_PAYMENT,
      123,
    );

    await emitter.emitPaymentCaptured(event);

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input).toMatchObject({
      eventName: DomainEvent.PAYMENT_CAPTURED,
      aggregateName: 'franchisee-payment',
      aggregateId: 55,
      correlationId: '55',
    });
    expect(input.eventName).toBe('billing.payment-captured');
    // event fields ride the payload as-is (spread, no plaintext concerns here)
    expect(input.payload).toMatchObject({
      paymentId: 55,
      franchiseeId: 9,
      paymentType: PaymentType.ORDER_PAYMENT,
      orderId: 123,
    });
  });

  it('emitPaymentCaptured spreads transitional extras into the payload', async () => {
    const deps = makeDeps();
    const emitter = makeEmitter(deps);
    const event = new PaymentCapturedEvent(
      56,
      null,
      PaymentType.CI_TRAINING_FEE,
      null,
      'FR-1',
      null,
      null,
      null,
      null,
      PaymentPayerType.COURSE_INSTRUCTOR,
      77,
    );

    await emitter.emitPaymentCaptured(event, {
      ciTrainingIds: [4, 5],
      ciTrainingReceivableId: 12,
    });

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input).toMatchObject({
      eventName: DomainEvent.PAYMENT_CAPTURED,
      aggregateId: 56,
      correlationId: '56',
    });
    expect(input.payload).toMatchObject({
      paymentId: 56,
      paymentType: PaymentType.CI_TRAINING_FEE,
      courseInstructorId: 77,
      ciTrainingIds: [4, 5],
      ciTrainingReceivableId: 12,
    });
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
});
