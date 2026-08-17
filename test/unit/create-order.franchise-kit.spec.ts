import { CreateOrderService } from '@order-management/application/services/create-order.service';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { FranchiseTerms } from '@contracting/domain/value-objects/agreement-terms';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementStatus,
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from '@shared/enums/domain.enums';

/**
 * The unified-agreement refactor reshaped `AgreementProps`:
 *   `type: AgreementType.NEW_FRANCHISE` → `kind: FRANCHISE` + `origin: NEW`
 *   `status: AgreementStatus.Valid`     → `AgreementStatus.Active` (in force)
 *   `signed: true` / `franchiseeSignedAt` / `paymentId`
 *                                       → encoded by ACTIVE + `activatedAt`
 *   flat fee columns                    → the typed `terms` jsonb snapshot
 * The franchise-kit flow only reads kind/status/franchiseKitOrderId/
 * materialsDispatched + the franchise/programme ids, so the rest is filler
 * that keeps the fixture a valid `AgreementProps`.
 */
const FRANCHISE_TERMS: FranchiseTerms = {
  version: 1,
  franchiseFee: 100000,
  monthlyFee: 0,
  materialCost: 0,
  kitCost: 0,
  royalty: 0,
  ciShare: 0,
  franchiseShare: 0,
  installment: false,
  gst: { franchiseFee: false, royalty: false, materialCost: false },
};

function agreementProps(overrides: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 1,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: 'AP_DL_001',
    franchiseeId: 10,
    courseInstructorId: null,
    programId: 5,
    supersedesId: null,
    title: 'Test agreement',
    notes: null,
    metadata: null,
    terms: FRANCHISE_TERMS,
    tenure: 12,
    activatedAt: new Date(),
    expiresAt: null,
    signatories: [],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

function makeDeps(input: {
  agreement?: AgreementProps | null;
  mainAgreement?: AgreementProps | null;
  kitLines?: Array<{
    franchiseKitItemId: number;
    inventoryItemId: number;
    quantity: number;
    effectiveUnitPrice: number;
  }>;
  claimSucceeds?: boolean;
  payment?: { id: number; status: string; amount: number } | null;
  preview?: any;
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
    // Publishing ORDER_PAID now persists the resolved allocation warehouse
    // on the order before emitting.
    setAllocationLocation: jest.fn(async () => undefined),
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
    // Drives the franchise-kit re-order gate. Default: kit already dispatched.
    getMainAgreementForFranchise: jest.fn(async () =>
      input.mainAgreement === undefined
        ? agreementProps({ materialsDispatched: true })
        : input.mainAgreement,
    ),
    claimFranchiseKitDispatch: jest.fn(
      async () => input.claimSucceeds ?? true,
    ),
  };

  const emptyPreview = {
    totalAmount: 0,
    subtotalAmount: 0,
    gstAmount: 0,
    isGstInclusive: true,
    studentGroups: [],
    startingKitGroups: [],
    instructorGroups: [],
    customGroups: [],
    franchiseKitGroups: [],
  };
  const pricing = {
    previewUnified: jest.fn(async () => input.preview ?? emptyPreview),
  };

  // New 18th dep: the warehouse the order allocates from is resolved from the
  // franchise on every FREE/PAID publish. `findById` feeds the ORDER_PLACED /
  // ORDER_PAID notification payloads with the franchise name.
  const franchiseReads = {
    resolveWarehouseLocationIdForFranchise: jest.fn(async () => 1),
    findById: jest.fn(async () => ({ name: 'Test Franchise' })),
  };

  const service = new CreateOrderService(
    orders as any,
    orderLines as any,
    pricing as any, // pricing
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
    franchiseReads as any,
    agreements as any,
    { run: async (fn: any) => fn({}) } as any, // transactions
  );

  return {
    service,
    orders,
    orderLines,
    outbox,
    payments,
    franchiseKit,
    franchiseReads,
    agreements,
    pricing,
  };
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
    ).rejects.toThrow(/already been created/i);
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
  });

  it('rejects when the kit is already flagged dispatched without an order (admin-onboarded existing franchise)', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      agreement: agreementProps({
        franchiseKitOrderId: null,
        materialsDispatched: true,
      }),
    });

    await expect(
      deps.service.executeFranchiseKitDispatch(1, 42),
    ).rejects.toThrow(/already marked as dispatched/i);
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

  it('blocks the franchisee until the admin has dispatched the first kit', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      mainAgreement: agreementProps({ materialsDispatched: false }),
    });

    await expect(
      deps.service.previewFranchiseKitOrder(
        [{ inventoryItemId: 100, quantity: 1 }],
        'AP_DL_001',
        5,
      ),
    ).rejects.toThrow(/hasn't been dispatched yet/i);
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
    // A PENDING order publishes only the ORDER_PLACED notification — the
    // allocation-facing ORDER_MANAGEMENT_ORDER_PAID waits for payment.
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    expect(
      (deps.outbox.publish.mock.calls as any[][]).map((c) => c[0].eventName),
    ).toEqual(['order.placed']);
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
    // The claim WHERE now also pins `status=Completed` so a late retry can't
    // attach an order to a since-refunded payment.
    expect(deps.payments.update).toHaveBeenCalledWith(
      {
        id: 7,
        orderId: null,
        franchiseeId: 10,
        status: PaymentRecordStatus.Completed,
      },
      { orderId: 99 },
      // Third arg carries the enclosing transaction; this path runs outside
      // one, so it is undefined.
      undefined,
    );
    // ORDER_PLACED + ORDER_PAID (receipt) + ORDER_MANAGEMENT_ORDER_PAID (allocation).
    expect(deps.outbox.publish).toHaveBeenCalledTimes(3);
    expect(
      (deps.outbox.publish.mock.calls as any[][]).map((c) => c[0].eventName),
    ).toEqual(['order.placed', 'order.paid', 'order-management.order-paid']);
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

  it('blocks the re-order until the admin has dispatched the first kit (before any order/payment)', async () => {
    const deps = makeDeps({
      kitLines: KIT_LINES,
      mainAgreement: agreementProps({ materialsDispatched: false }),
    });

    await expect(
      deps.service.executeFranchiseKitReorder(
        { items: [{ inventoryItemId: 100, quantity: 1 }] } as any,
        'AP_DL_001',
        10,
        5,
      ),
    ).rejects.toThrow(/hasn't been dispatched yet/i);
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
  });
});

describe('CreateOrderService.executeUnified — franchise kit items', () => {
  const KIT_PREVIEW = {
    totalAmount: 100,
    subtotalAmount: 100,
    gstAmount: 0,
    isGstInclusive: true,
    studentGroups: [],
    startingKitGroups: [],
    instructorGroups: [],
    customGroups: [],
    franchiseKitGroups: [
      {
        inventoryItemId: 100,
        name: 'Kit Item A',
        quantity: 2,
        unitPrice: 50,
        totalPrice: 100,
      },
    ],
  };

  it('folds franchise-kit items into the unified order and types a kit-only order FRANCHISE_KIT', async () => {
    const deps = makeDeps({
      mainAgreement: agreementProps({ materialsDispatched: true }),
      preview: KIT_PREVIEW,
    });

    const created = await deps.service.executeUnified(
      {
        franchiseKitItems: [{ inventoryItemId: 100, quantity: 2 }],
        franchiseKitProgramId: 5,
      } as any,
      'AP_DL_001',
      10,
    );
    const props = created!.toProps();

    expect(deps.pricing.previewUnified).toHaveBeenCalledWith(
      expect.objectContaining({
        franchiseKitItems: [{ inventoryItemId: 100, quantity: 2 }],
        franchiseKitProgramId: 5,
      }),
      'AP_DL_001',
    );
    expect(props.orderType).toBe(OrderType.FRANCHISE_KIT);
    expect(props.totalAmount).toBe(100);
    // Unified clubbing collapses studentId to null and merges by SKU.
    const kitLine = props.lines.find((l: any) => l.inventoryItemId === 100);
    expect(kitLine).toBeTruthy();
    expect(kitLine.quantity).toBe(2);
    expect(kitLine.studentId).toBeNull();
  });

  it('rejects franchise-kit items when the kit has not been dispatched (gate runs before pricing/order)', async () => {
    const deps = makeDeps({
      mainAgreement: agreementProps({ materialsDispatched: false }),
      preview: KIT_PREVIEW,
    });

    await expect(
      deps.service.executeUnified(
        {
          franchiseKitItems: [{ inventoryItemId: 100, quantity: 2 }],
          franchiseKitProgramId: 5,
        } as any,
        'AP_DL_001',
        10,
      ),
    ).rejects.toThrow(/hasn't been dispatched yet/i);
    expect(deps.pricing.previewUnified).not.toHaveBeenCalled();
    expect(deps.orders.createAggregate).not.toHaveBeenCalled();
  });
});
