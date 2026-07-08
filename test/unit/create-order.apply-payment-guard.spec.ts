import { CreateOrderService } from '@order-management/application/services/create-order.service';
import { PaymentRecordStatus } from '@shared/enums/domain.enums';

function makeDeps() {
  const orders = {
    createAggregate: jest.fn(),
    destroy: jest.fn().mockResolvedValue(1),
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
    franchiseReads: stub(),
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

  it('executeUnified destroys the just-created order lines + order on a claim CONFLICT, then rethrows', async () => {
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
    deps.payments.findOne.mockResolvedValue({
      status: PaymentRecordStatus.Completed,
      amount: 100,
    });
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({ id: 99, franchiseId: 'FR-1', franchiseeId: 5 }),
    });
    // claim loses: another order (or a refund) already took the payment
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

    // cleanup mirrors the franchise-kit claim path: lines first, then order
    expect(deps.orderLines.destroy).toHaveBeenCalledWith({ orderId: 99 });
    expect(deps.orders.destroy).toHaveBeenCalledWith({ id: 99 });
    // the discarded order is never published
    expect(deps.outbox.publish).not.toHaveBeenCalled();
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
