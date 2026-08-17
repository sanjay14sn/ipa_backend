import { CreateOrderService } from '@order-management/application/services/create-order.service';
import { PaymentRecordStatus } from '@shared/enums/domain.enums';

function makeDeps() {
  const orders = {
    createAggregate: jest.fn(),
    destroy: jest.fn().mockResolvedValue(1),
    findAggregateById: jest.fn(),
  };
  const orderLines = {
    destroy: jest.fn().mockResolvedValue(1),
    findConflictingLines: jest.fn().mockResolvedValue([]),
    findConflictingLinesViaInvoiceStudentGroups: jest.fn().mockResolvedValue([]),
  };
  const pricing = { previewUnified: jest.fn() };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const payments = {
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const stub = () => ({}) as any;
  return {
    orders,
    orderLines,
    pricing,
    outbox,
    payments,
    students: stub(),
    progressions: stub(),
    levelTemplates: stub(),
    programKits: stub(),
    franchiseProgramKits: stub(),
    ciInstructors: stub(),
    ciTrainings: stub(),
    ciLevelTemplates: stub(),
    streams: stub(),
    levels: stub(),
    franchiseNetwork: stub(),
    franchiseKit: stub(),
    franchiseReads: {
      resolveWarehouseLocationIdForFranchise: jest.fn().mockResolvedValue(1),
      // Feeds the ORDER_PLACED / ORDER_PAID notification payloads.
      findById: jest.fn().mockResolvedValue({ name: 'Test Franchise' }),
    },
    agreements: stub(),
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new CreateOrderService(
    d.orders as any,
    d.orderLines as any,
    d.pricing as any,
    d.outbox as any,
    d.students as any,
    d.progressions as any,
    d.levelTemplates as any,
    d.programKits as any,
    d.franchiseProgramKits as any,
    d.payments as any,
    d.ciInstructors as any,
    d.ciTrainings as any,
    d.ciLevelTemplates as any,
    d.streams as any,
    d.levels as any,
    d.franchiseNetwork as any,
    d.franchiseKit as any,
    d.franchiseReads as any,
    d.agreements as any,
    // Order creation + payment claim + publish run as one transaction.
    { run: async (fn: any) => fn({}) } as any,
  );
}

describe('CreateOrderService payment-record claim guard', () => {
  it('requires status=Completed in the claim WHERE (refunded rows can no longer be linked)', async () => {
    const deps = makeDeps();
    deps.payments.update.mockResolvedValue([1]);
    const service = makeService(deps);

    await (service as any)._applyPaymentRecord(10, 5, 99);

    expect(deps.payments.update).toHaveBeenCalledTimes(1);
    const [where, patch] = deps.payments.update.mock.calls[0];
    expect(where).toEqual({
      id: 10,
      orderId: null,
      franchiseeId: 5,
      status: PaymentRecordStatus.Completed,
    });
    expect(patch).toEqual({ orderId: 99 });
  });

  it('throws CONFLICT when the claim matches no row', async () => {
    const deps = makeDeps();
    deps.payments.update.mockResolvedValue([0]);
    const service = makeService(deps);

    await expect(
      (service as any)._applyPaymentRecord(10, 5, 99),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('executeUnified rolls back the order on a claim CONFLICT, then rethrows when no winner order exists', async () => {
    const deps = makeDeps();
    deps.pricing.previewUnified.mockResolvedValue({
      totalAmount: 100,
      subtotalAmount: 100,
      gstAmount: 0,
      isGstInclusive: true,
      studentGroups: [],
      customGroups: [
        {
          studentId: 3,
          items: [
            {
              inventoryItemId: 11,
              quantity: 2,
              unitPrice: 50,
              totalPrice: 100,
            },
          ],
        },
      ],
    });
    // both fetches (pre-check + post-CONFLICT winner lookup) see no linked
    // order: the claim was taken by a refund, not a concurrent order
    deps.payments.findOne.mockResolvedValue({
      status: PaymentRecordStatus.Completed,
      amount: 100,
    });
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({ id: 99, franchiseId: 'FR-1', franchiseeId: 5 }),
    });
    deps.payments.update.mockResolvedValue([0]);
    const service = makeService(deps);

    await expect(
      service.executeUnified(
        {
          customItems: [{ inventoryItemId: 11, quantity: 2 }],
          paymentRecordId: 10,
        } as any,
        'FR-1',
        5,
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // Creation and the claim share one transaction, so losing the claim rolls
    // the order back. The old compensating deletes were themselves two
    // non-transactional statements that could half-apply.
    expect(deps.orderLines.destroy).not.toHaveBeenCalled();
    expect(deps.orders.destroy).not.toHaveBeenCalled();
    // ORDER_PLACED is written through the outbox INSIDE the same transaction
    // (before the claim), so the rollback discards it with the order; the paid
    // events never fire because the claim threw first.
    expect(
      deps.outbox.publish.mock.calls.map((c: any[]) => c[0].eventName),
    ).toEqual(['order.placed']);
  });

  it('executeUnified returns the already-linked order without creating anything (idempotent pre-check)', async () => {
    const deps = makeDeps();
    deps.pricing.previewUnified.mockResolvedValue({
      totalAmount: 100,
      subtotalAmount: 100,
      gstAmount: 0,
      isGstInclusive: true,
      studentGroups: [],
      customGroups: [
        {
          studentId: 3,
          items: [
            {
              inventoryItemId: 11,
              quantity: 2,
              unitPrice: 50,
              totalPrice: 100,
            },
          ],
        },
      ],
    });
    // the webhook-driven orphan recovery already built the order
    deps.payments.findOne.mockResolvedValue({
      status: PaymentRecordStatus.Completed,
      amount: 100,
      orderId: 500,
    });
    const winner = { toProps: () => ({ id: 500 }) };
    deps.orders.findAggregateById.mockResolvedValue(winner);
    const service = makeService(deps);

    await expect(
      service.executeUnified(
        {
          customItems: [{ inventoryItemId: 11, quantity: 2 }],
          paymentRecordId: 10,
        } as any,
        'FR-1',
        5,
      ),
    ).resolves.toBe(winner);

    expect(deps.orders.findAggregateById).toHaveBeenCalledWith(500);
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
    expect(deps.payments.update).not.toHaveBeenCalled();
    // the winning path already published; the idempotent return must not
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('executeUnified returns the concurrent claimer\'s order after losing the claim CONFLICT', async () => {
    const deps = makeDeps();
    deps.pricing.previewUnified.mockResolvedValue({
      totalAmount: 100,
      subtotalAmount: 100,
      gstAmount: 0,
      isGstInclusive: true,
      studentGroups: [],
      customGroups: [
        {
          studentId: 3,
          items: [
            {
              inventoryItemId: 11,
              quantity: 2,
              unitPrice: 50,
              totalPrice: 100,
            },
          ],
        },
      ],
    });
    // pre-check sees the payment unclaimed; the winner lookup after the
    // CONFLICT sees it linked by the concurrent path
    deps.payments.findOne
      .mockResolvedValueOnce({
        status: PaymentRecordStatus.Completed,
        amount: 100,
      })
      .mockResolvedValueOnce({
        status: PaymentRecordStatus.Completed,
        amount: 100,
        orderId: 500,
      });
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({ id: 99, franchiseId: 'FR-1', franchiseeId: 5 }),
    });
    deps.payments.update.mockResolvedValue([0]);
    const winner = { toProps: () => ({ id: 500 }) };
    deps.orders.findAggregateById.mockResolvedValue(winner);
    const service = makeService(deps);

    await expect(
      service.executeUnified(
        {
          customItems: [{ inventoryItemId: 11, quantity: 2 }],
          paymentRecordId: 10,
        } as any,
        'FR-1',
        5,
      ),
    ).resolves.toBe(winner);

    // the duplicate is discarded by the rollback, not by compensating deletes
    expect(deps.orderLines.destroy).not.toHaveBeenCalled();
    expect(deps.orders.destroy).not.toHaveBeenCalled();
    expect(deps.orders.findAggregateById).toHaveBeenCalledWith(500);
    // The loser's ORDER_PLACED outbox row was written INSIDE its transaction
    // and dies with the rollback; the paid events never fire because the claim
    // threw first. The winning path's publishes already happened elsewhere.
    expect(
      (deps.outbox.publish.mock.calls as any[][]).map((c) => c[0].eventName),
    ).toEqual(['order.placed']);
  });

  it('executeUnified does not clean up (and rethrows) on non-CONFLICT claim failures', async () => {
    const deps = makeDeps();
    deps.pricing.previewUnified.mockResolvedValue({
      totalAmount: 100,
      studentGroups: [],
      customGroups: [
        {
          studentId: 3,
          items: [
            {
              inventoryItemId: 11,
              quantity: 2,
              unitPrice: 50,
              totalPrice: 100,
            },
          ],
        },
      ],
    });
    deps.payments.findOne.mockResolvedValue({
      status: PaymentRecordStatus.Completed,
      amount: 100,
    });
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({ id: 99, franchiseId: 'FR-1', franchiseeId: 5 }),
    });
    deps.payments.update.mockRejectedValue(new Error('db down'));
    const service = makeService(deps);

    await expect(
      service.executeUnified(
        {
          customItems: [{ inventoryItemId: 11, quantity: 2 }],
          paymentRecordId: 10,
        } as any,
        'FR-1',
        5,
      ),
    ).rejects.toThrow('db down');

    expect(deps.orderLines.destroy).not.toHaveBeenCalled();
    expect(deps.orders.destroy).not.toHaveBeenCalled();
  });
});
