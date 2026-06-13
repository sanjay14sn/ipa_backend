import { CreateOrderService } from '@order-management/application/services/create-order.service';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import {
  AgreementStatus,
  AgreementType,
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from '@shared/enums/domain.enums';

function agreementProps(overrides: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 1,
    type: AgreementType.NEW_FRANCHISE,
    status: AgreementStatus.Valid,
    signed: true,
    franchiseId: 'AP_DL_001',
    franchiseeId: 10,
    courseInstructorId: null,
    programId: 5,
    title: 'Test agreement',
    notes: null,
    metadata: null,
    tenure: 12,
    expiresAt: null,
    franchiseFee: 100000,
    monthlyFee: 0,
    materialCost: 0,
    kitCost: 0,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    gstFranchiseFee: null,
    gstRoyalty: null,
    gstMaterialCost: null,
    installment: null,
    franchiseKitOrderId: null,
    franchiseeSignedAt: new Date(),
    dateOfSigning: new Date(),
    paymentId: 7,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

function makeDeps(input: {
  agreement?: AgreementProps | null;
  kitLines?: Array<{
    franchiseKitItemId: number;
    inventoryItemId: number;
    quantity: number;
    effectiveUnitPrice: number;
  }>;
  claimSucceeds?: boolean;
  payment?: { id: number; status: string; amount: number } | null;
}) {
  let lastCreated: any = null;
  const orders = {
    createAggregate: jest.fn(async (aggregate: any) => {
      const props = aggregate.toProps();
      lastCreated = {
        toProps: () => ({
          ...props,
          id: 99,
          lines: props.lines.map((line: any, index: number) => ({
            ...line,
            id: index + 1,
          })),
        }),
      };
      return lastCreated;
    }),
    destroy: jest.fn(async () => 1),
  };
  const orderLines = { destroy: jest.fn(async () => 1) };
  const outbox = { publish: jest.fn(async () => undefined) };
  const payments = {
    findOne: jest.fn(async () => input.payment ?? null),
    update: jest.fn(async () => [1]),
  };
  const franchiseKit = {
    getFranchiseKitLines: jest.fn(async () => input.kitLines ?? []),
  };
  const agreements = {
    getAgreementEntityById: jest.fn(async () =>
      input.agreement === null
        ? null
        : AgreementEntity.reconstitute(input.agreement ?? agreementProps()),
    ),
    claimFranchiseKitDispatch: jest.fn(
      async () => input.claimSucceeds ?? true,
    ),
  };

  const service = new CreateOrderService(
    orders as any,
    orderLines as any,
    {} as any, // pricing
    outbox as any,
    {} as any, // students
    {} as any, // progressions
    {} as any, // levelTemplates
    {} as any, // programKits
    {} as any, // franchiseProgramKits
    payments as any,
    {} as any, // ciInstructors
    {} as any, // ciTrainings
    {} as any, // ciLevelTemplates
    {} as any, // streams
    {} as any, // levels
    {} as any, // franchiseNetwork
    franchiseKit as any,
    agreements as any,
  );

  return { service, orders, orderLines, outbox, payments, franchiseKit, agreements };
}

const KIT_LINES = [
  {
    franchiseKitItemId: 1,
    inventoryItemId: 100,
    quantity: 2,
    effectiveUnitPrice: 50,
  },
  {
    franchiseKitItemId: 2,
    inventoryItemId: 200,
    quantity: 1,
    effectiveUnitPrice: 120,
  },
];

describe('CreateOrderService.executeFranchiseKitDispatch', () => {
  it('creates a FREE FRANCHISE_KIT order, claims the agreement and publishes ORDER_PAID', async () => {
    const deps = makeDeps({ kitLines: KIT_LINES, claimSucceeds: true });

    const created = await deps.service.executeFranchiseKitDispatch(1, 42);
    const props = created!.toProps();

    expect(props.orderType).toBe(OrderType.FRANCHISE_KIT);
    expect(props.paymentStatus).toBe(OrderPaymentStatus.FREE);
    expect(props.totalAmount).toBe(0);
    expect(props.lines).toHaveLength(2);
    expect(props.lines.every((line: any) => line.lineCategory === 'KIT')).toBe(
      true,
    );
    expect(deps.agreements.claimFranchiseKitDispatch).toHaveBeenCalledWith(
      1,
      99,
    );
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
  });

  it('discards the order and throws CONFLICT when the claim is lost (double dispatch)', async () => {
    const deps = makeDeps({ kitLines: KIT_LINES, claimSucceeds: false });

    await expect(
      deps.service.executeFranchiseKitDispatch(1, 42),
    ).rejects.toThrow(/already been dispatched/i);

    expect(deps.orderLines.destroy).toHaveBeenCalledWith({ orderId: 99 });
    expect(deps.orders.destroy).toHaveBeenCalledWith({ id: 99 });
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('rejects when the agreement already has a kit order', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      agreement: agreementProps({ franchiseKitOrderId: 55 }),
    });

    await expect(
      deps.service.executeFranchiseKitDispatch(1, 42),
    ).rejects.toThrow(/already dispatched/i);
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
  });

  it('rejects when no kit is configured for the franchise', async () => {
    const deps = makeDeps({ kitLines: [] });

    await expect(
      deps.service.executeFranchiseKitDispatch(1, 42),
    ).rejects.toThrow(/no franchise kit configured/i);
  });
});

describe('CreateOrderService.previewFranchiseKitOrder', () => {
  it('prices items at the per-franchise effective price', async () => {
    const deps = makeDeps({ kitLines: KIT_LINES });

    const preview = await deps.service.previewFranchiseKitOrder(
      [
        { inventoryItemId: 100, quantity: 3 },
        { inventoryItemId: 200, quantity: 1 },
      ],
      'AP_DL_001',
      5,
    );

    expect(preview.totalAmount).toBe(270); // 3*50 + 1*120
    expect(preview.gstAmount).toBe(0);
    expect(preview.lines).toEqual([
      { inventoryItemId: 100, quantity: 3, unitPrice: 50, totalPrice: 150 },
      { inventoryItemId: 200, quantity: 1, unitPrice: 120, totalPrice: 120 },
    ]);
  });

  it('rejects items outside the franchise kit', async () => {
    const deps = makeDeps({ kitLines: KIT_LINES });

    await expect(
      deps.service.previewFranchiseKitOrder(
        [{ inventoryItemId: 999, quantity: 1 }],
        'AP_DL_001',
        5,
      ),
    ).rejects.toThrow(/not in this franchise's kit/i);
  });
});

describe('CreateOrderService.executeFranchiseKitReorder', () => {
  it('creates a PENDING order when no payment record is supplied', async () => {
    const deps = makeDeps({ kitLines: KIT_LINES });

    const created = await deps.service.executeFranchiseKitReorder(
      { items: [{ inventoryItemId: 100, quantity: 1 }] } as any,
      'AP_DL_001',
      10,
      5,
    );
    const props = created!.toProps();

    expect(props.paymentStatus).toBe(OrderPaymentStatus.PENDING);
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('creates a PAID order, links the payment and publishes ORDER_PAID with a verified payment', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      payment: { id: 7, status: PaymentRecordStatus.Completed, amount: 50 },
    });

    const created = await deps.service.executeFranchiseKitReorder(
      {
        items: [{ inventoryItemId: 100, quantity: 1 }],
        paymentRecordId: 7,
      } as any,
      'AP_DL_001',
      10,
      5,
    );
    const props = created!.toProps();

    expect(props.paymentStatus).toBe(OrderPaymentStatus.PAID);
    expect(props.lines[0].unitPrice).toBe(50);
    expect(deps.payments.update).toHaveBeenCalledWith(
      { id: 7, orderId: null, franchiseeId: 10 },
      { orderId: 99 },
    );
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
  });

  it('rejects when the captured payment is less than the order total', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      payment: { id: 7, status: PaymentRecordStatus.Completed, amount: 10 },
    });

    await expect(
      deps.service.executeFranchiseKitReorder(
        {
          items: [{ inventoryItemId: 100, quantity: 1 }],
          paymentRecordId: 7,
        } as any,
        'AP_DL_001',
        10,
        5,
      ),
    ).rejects.toThrow(/payment amount does not match/i);
  });
});
