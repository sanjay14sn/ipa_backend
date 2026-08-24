import { PaymentService } from '@billing/application/services/payment.service';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementStatus,
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';

function makeAgreementRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 12,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Approved,
    franchiseId: 'FR-1',
    franchiseeId: 5,
    activatedAt: null,
    franchiseFee: 100000,
    gstFranchiseFee: false,
    installment: false,
    fullySigned: true,
    ...overrides,
  };
}

function makeDeps(overrides: {
  agreementRow?: Record<string, unknown>;
  initialPayableItem?: unknown;
  priorPayments?: unknown[];
} = {}) {
  const row = makeAgreementRow(overrides.agreementRow ?? {});
  const payments = {
    findCompletedByAgreementId: jest
      .fn()
      .mockResolvedValue(overrides.priorPayments ?? []),
    create: jest.fn(async (values: Record<string, unknown>) => ({
      id: 77,
      ...values,
    })),
  };
  const contracting = {
    getAgreementRecordsByIds: jest
      .fn()
      .mockResolvedValue(new Map([[row.id, row]])),
    requireSignedAgreementForPayment: jest.fn().mockResolvedValue(row),
  };
  const receivables = {
    getAgreementInitialPayableItem: jest
      .fn()
      .mockResolvedValue(overrides.initialPayableItem ?? null),
  };
  const gateway = {};
  const billingEmitter = {
    emitPaymentCaptured: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn({})),
  };
  return { payments, contracting, receivables, gateway, billingEmitter, transactions };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new PaymentService(
    d.payments as any,
    d.contracting as any,
    d.receivables as any,
    d.gateway as any,
    d.billingEmitter as any,
    d.transactions as any,
  );
}

const input = {
  agreementId: 12,
  paidAt: new Date('2026-08-20T00:00:00.000Z'),
  mode: 'cash',
  reference: 'CHQ-42',
  adminId: 3,
};

describe('PaymentService.recordManualAgreementFeePayment', () => {
  it('creates a Completed manual row (GST-exclusive payable) and emits PAYMENT_CAPTURED', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).resolves.toEqual({ paymentId: 77, amount: 118000 });

    expect(deps.payments.create).toHaveBeenCalledTimes(1);
    const values = deps.payments.create.mock.calls[0][0];
    expect(values).toMatchObject({
      franchiseeId: 5,
      payerType: PaymentPayerType.FRANCHISEE,
      franchiseId: 'FR-1',
      type: PaymentType.FRANCHISE_FEE,
      agreementId: 12,
      receivableItemId: null,
      razorpayPaymentId: null,
      amount: 118000,
      goodsGstAmount: 18000,
      status: PaymentRecordStatus.Completed,
      method: 'cash',
      paidAt: input.paidAt,
    });
    expect(values.acquirerData).toEqual({
      manualEntry: true,
      adminId: 3,
      reference: 'CHQ-42',
    });
    expect(values.razorpayOrderId).toMatch(/^admin-manual-/);

    expect(deps.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
    const event = deps.billingEmitter.emitPaymentCaptured.mock.calls[0][0];
    expect(event).toMatchObject({
      paymentId: 77,
      paymentType: PaymentType.FRANCHISE_FEE,
      agreementId: 12,
      receivableItemId: null,
      franchiseeId: 5,
      franchiseId: 'FR-1',
    });
  });

  it('charges the bare fee when the agreement is GST-inclusive', async () => {
    const deps = makeDeps({ agreementRow: { gstFranchiseFee: true } });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).resolves.toEqual({ paymentId: 77, amount: 100000 });
    expect(deps.payments.create.mock.calls[0][0]).toMatchObject({
      amount: 100000,
      goodsGstAmount: 0,
    });
  });

  it('maps origin=RENEWAL to RENEWAL_FEE', async () => {
    const deps = makeDeps({
      agreementRow: { origin: AgreementOrigin.RENEWAL },
    });
    const service = makeService(deps);

    await service.recordManualAgreementFeePayment(input);
    expect(deps.payments.create.mock.calls[0][0]).toMatchObject({
      type: PaymentType.RENEWAL_FEE,
    });
  });

  it('rejects installment agreements (initial payable item exists)', async () => {
    const deps = makeDeps({ initialPayableItem: { receivableItemId: 9 } });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.payments.create).not.toHaveBeenCalled();
    expect(deps.billingEmitter.emitPaymentCaptured).not.toHaveBeenCalled();
  });

  it('rejects an already-activated agreement', async () => {
    const deps = makeDeps({
      agreementRow: {
        status: AgreementStatus.Active,
        activatedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.payments.create).not.toHaveBeenCalled();
  });

  it('rejects when a completed lump-sum payment already exists', async () => {
    const deps = makeDeps({
      priorPayments: [{ id: 50, receivableItemId: null }],
    });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.payments.create).not.toHaveBeenCalled();
  });

  it('ignores prior receivable-item payments when guarding duplicates', async () => {
    const deps = makeDeps({
      priorPayments: [{ id: 50, receivableItemId: 4 }],
    });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).resolves.toMatchObject({ paymentId: 77 });
  });

  it('rejects a future paidAt', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment({
        ...input,
        paidAt: new Date(Date.now() + 86_400_000),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(deps.contracting.getAgreementRecordsByIds).not.toHaveBeenCalled();
  });

  it('rejects a zero-fee agreement', async () => {
    const deps = makeDeps({ agreementRow: { franchiseFee: 0 } });
    const service = makeService(deps);

    await expect(
      service.recordManualAgreementFeePayment(input),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(deps.payments.create).not.toHaveBeenCalled();
  });
});
