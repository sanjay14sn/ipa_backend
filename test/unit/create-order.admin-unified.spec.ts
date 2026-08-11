import { CreateOrderService } from '@order-management/application/services/create-order.service';
import {
  AgreementStatus,
  OrderPaymentStatus,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps() {
  const orders = {
    createAggregate: jest.fn(),
    destroy: jest.fn().mockResolvedValue(1),
    findAggregateById: jest.fn(),
    setAllocationLocation: jest.fn().mockResolvedValue(undefined),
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
  const franchiseReads = {
    findById: jest.fn(),
    resolveWarehouseLocationIdForFranchise: jest.fn().mockResolvedValue(3),
  };
  const agreements = {
    getMainAgreementForFranchise: jest.fn(),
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
    franchiseReads,
    agreements,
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
    { run: async (fn: any) => fn({}) } as any,
  );
}

function pricedPreview(unitPrice: number) {
  const totalPrice = unitPrice * 2;
  return {
    totalAmount: totalPrice,
    subtotalAmount: totalPrice,
    gstAmount: 0,
    isGstInclusive: true,
    studentGroups: [],
    customGroups: [
      {
        studentId: 3,
        items: [
          { inventoryItemId: 11, quantity: 2, unitPrice, totalPrice },
        ],
      },
    ],
  };
}

describe('CreateOrderService.executeUnifiedForAdmin', () => {
  it('creates the order PAID with no payment interaction and publishes ORDER_PAID in-txn', async () => {
    const deps = makeDeps();
    deps.franchiseReads.findById.mockResolvedValue({ franchiseeId: 7 });
    deps.agreements.getMainAgreementForFranchise.mockResolvedValue({
      status: AgreementStatus.Active,
    });
    deps.pricing.previewUnified.mockResolvedValue(pricedPreview(50));
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({
        id: 99,
        franchiseId: 'FR-1',
        franchiseeId: 7,
        lines: [{ id: 1, inventoryItemId: 11, quantity: 2 }],
      }),
    });
    const service = makeService(deps);

    await service.executeUnifiedForAdmin(
      {
        franchiseId: 'FR-1',
        customItems: [{ inventoryItemId: 11, quantity: 2 }],
      } as any,
      42,
    );

    const aggregate = deps.orders.createAggregate.mock.calls[0][0];
    const props = aggregate.toProps();
    expect(props.paymentStatus).toBe(OrderPaymentStatus.PAID);
    expect(props.createdBy).toBe(42);
    expect(props.franchiseeId).toBe(7);
    expect(props.invoicePreview).toBeTruthy();

    // No payment row is read, claimed, or written — the payment step is skipped.
    expect(deps.payments.findOne).not.toHaveBeenCalled();
    expect(deps.payments.update).not.toHaveBeenCalled();

    // Allocation proceeds immediately: location persisted + ORDER_PAID published
    // inside the creation transaction.
    expect(deps.orders.setAllocationLocation).toHaveBeenCalledWith(99, 3, {});
    expect(deps.outbox.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        aggregateId: 99,
        transaction: {},
      }),
    );
  });

  it('leaves a genuinely zero-total order FREE (matching the franchisee path) and still publishes', async () => {
    const deps = makeDeps();
    deps.franchiseReads.findById.mockResolvedValue({ franchiseeId: 7 });
    deps.agreements.getMainAgreementForFranchise.mockResolvedValue({
      status: AgreementStatus.Active,
    });
    deps.pricing.previewUnified.mockResolvedValue(pricedPreview(0));
    deps.orders.createAggregate.mockResolvedValue({
      toProps: () => ({
        id: 99,
        franchiseId: 'FR-1',
        franchiseeId: 7,
        lines: [{ id: 1, inventoryItemId: 11, quantity: 2 }],
      }),
    });
    const service = makeService(deps);

    await service.executeUnifiedForAdmin(
      {
        franchiseId: 'FR-1',
        customItems: [{ inventoryItemId: 11, quantity: 2 }],
      } as any,
      42,
    );

    const props = deps.orders.createAggregate.mock.calls[0][0].toProps();
    expect(props.paymentStatus).toBe(OrderPaymentStatus.FREE);
    expect(deps.outbox.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      }),
    );
  });

  it('rejects when the franchise does not exist', async () => {
    const deps = makeDeps();
    deps.franchiseReads.findById.mockResolvedValue(null);
    const service = makeService(deps);

    await expect(
      service.executeUnifiedForAdmin(
        { franchiseId: 'FR-missing', customItems: [] } as any,
        42,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
  });

  it.each([
    ['absent', null],
    ['Draft', { status: AgreementStatus.Draft }],
  ])(
    'rejects when the main agreement is %s (mirrors FranchiseOperationalAccessGuard)',
    async (_label, agreement) => {
      const deps = makeDeps();
      deps.franchiseReads.findById.mockResolvedValue({ franchiseeId: 7 });
      deps.agreements.getMainAgreementForFranchise.mockResolvedValue(agreement);
      const service = makeService(deps);

      await expect(
        service.executeUnifiedForAdmin(
          {
            franchiseId: 'FR-1',
            customItems: [{ inventoryItemId: 11, quantity: 2 }],
          } as any,
          42,
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(deps.orders.createAggregate).not.toHaveBeenCalled();
      expect(deps.outbox.publish).not.toHaveBeenCalled();
    },
  );
});
