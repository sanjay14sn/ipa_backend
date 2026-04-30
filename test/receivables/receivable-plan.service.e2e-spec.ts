import { PaymentType } from '@shared/enums/domain.enums';
import { PaymentVerifiedEvent } from '@shared/events/domain-events.classes';
import { ReceivablePlanService } from '@receivables/application/services/receivable-plan.service';
import { ReceivablePlanAggregate } from '@receivables/domain/entities/receivable-plan.aggregate';

function makePlan(
  overrides: Partial<ReturnType<ReceivablePlanAggregate['toProps']>> = {},
) {
  return ReceivablePlanAggregate.reconstitute({
    id: 99,
    templateId: 12,
    sourceType: 'agreement',
    sourceId: 'agreement-99',
    franchiseId: 'FR-99',
    franchiseeId: 500,
    agreementId: 900,
    standing: 'awaiting-initial-payment',
    initialPayableItemId: 1,
    cycleDay: 3,
    shortMonthThresholdDays: 7,
    anchorPaidAt: null,
    holdReason: null,
    completedAt: null,
    items: [
      {
        id: 1,
        planId: 99,
        kind: 'installment',
        sequenceNumber: 1,
        label: 'Installment 1',
        amount: 300,
        status: 'due',
        dueAt: null,
        paidAt: null,
        paymentId: null,
        isInitialPayable: true,
        sortOrder: 1,
      },
      {
        id: 2,
        planId: 99,
        kind: 'installment',
        sequenceNumber: 2,
        label: 'Installment 2',
        amount: 300,
        status: 'scheduled',
        dueAt: null,
        paidAt: null,
        paymentId: null,
        isInitialPayable: false,
        sortOrder: 2,
      },
    ],
    ...overrides,
  });
}

describe('ReceivablePlanService payment capture handling', () => {
  let plans: { findByItemId: jest.Mock; save: jest.Mock };
  let service: ReceivablePlanService;
  let events: {
    emitInstallmentPaid: jest.Mock;
    emitInitialPayableCollected: jest.Mock;
    emitAgreementHoldCleared: jest.Mock;
  };

  beforeEach(() => {
    plans = {
      findByItemId: jest.fn(),
      save: jest.fn(),
    };
    events = {
      emitInstallmentPaid: jest.fn(),
      emitInitialPayableCollected: jest.fn(),
      emitAgreementHoldCleared: jest.fn(),
    };
    service = new ReceivablePlanService(
      plans as any,
      {} as any,
      {} as any,
      {} as any,
      events as any,
    );
  });

  it('does not save or emit again when the receivable item is already paid', async () => {
    const paidAt = new Date('2026-04-20T10:00:00.000Z');
    const plan = makePlan({
      items: [
        {
          id: 1,
          planId: 99,
          kind: 'installment',
          sequenceNumber: 1,
          label: 'Installment 1',
          amount: 300,
          status: 'paid',
          dueAt: null,
          paidAt,
          paymentId: 777,
          isInitialPayable: true,
          sortOrder: 1,
        },
        {
          id: 2,
          planId: 99,
          kind: 'installment',
          sequenceNumber: 2,
          label: 'Installment 2',
          amount: 300,
          status: 'scheduled',
          dueAt: new Date('2026-05-03T00:00:00.000Z'),
          paidAt: null,
          paymentId: null,
          isInitialPayable: false,
          sortOrder: 2,
        },
      ],
      anchorPaidAt: paidAt,
      standing: 'current',
    });
    plans.findByItemId.mockResolvedValue(plan);

    const result = await service.handlePaymentCaptured(
      new PaymentVerifiedEvent(
        888,
        500,
        PaymentType.FRANCHISE_FEE,
        null,
        'FR-99',
        null,
        null,
        900,
        1,
        new Date('2026-04-25T10:00:00.000Z'),
      ),
    );

    expect(result).toEqual(plan.toProps());
    expect(plans.save).not.toHaveBeenCalled();
    expect(events.emitInstallmentPaid).not.toHaveBeenCalled();
    expect(events.emitInitialPayableCollected).not.toHaveBeenCalled();
    expect(events.emitAgreementHoldCleared).not.toHaveBeenCalled();
  });

  it('anchors recurring due dates from the event paidAt timestamp', async () => {
    const plan = makePlan();
    plans.findByItemId.mockResolvedValue(plan);
    plans.save.mockImplementation(async (updated: ReceivablePlanAggregate) => updated);
    const paidAt = new Date('2026-04-20T10:00:00.000Z');

    const result = await service.handlePaymentCaptured(
      new PaymentVerifiedEvent(
        889,
        500,
        PaymentType.FRANCHISE_FEE,
        null,
        'FR-99',
        null,
        null,
        900,
        1,
        paidAt,
      ),
    );

    const nextItem = result?.items.find((item) => item.id === 2) ?? null;
    expect(result?.anchorPaidAt?.toISOString()).toBe(paidAt.toISOString());
    expect(nextItem?.dueAt?.toISOString()).toBe('2026-05-03T00:00:00.000Z');
    expect(events.emitInstallmentPaid).toHaveBeenCalledTimes(1);
    expect(events.emitInitialPayableCollected).toHaveBeenCalledTimes(1);
  });
});
