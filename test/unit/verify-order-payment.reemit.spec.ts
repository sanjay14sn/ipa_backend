import { PaymentService } from '@billing/application/services/payment.service';
import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';

function makeCompletedRow(type: PaymentType, overrides: Record<string, unknown> = {}) {
  return {
    id: 9,
    payerType: PaymentPayerType.FRANCHISEE,
    franchiseeId: 5,
    courseInstructorId: null,
    franchiseId: 'FR-1',
    type,
    orderId: type === PaymentType.ORDER_PAYMENT ? 33 : null,
    agreementId: type === PaymentType.FRANCHISE_FEE ? 12 : null,
    receivableItemId: null,
    razorpayOrderId: 'order_1',
    razorpayPaymentId: 'pay_1',
    amount: '100',
    currency: 'INR',
    status: PaymentRecordStatus.Completed,
    paidAt: new Date('2026-07-01T00:00:00.000Z'),
    acquirerData: null,
    method: null,
    bank: null,
    wallet: null,
    vpa: null,
    email: null,
    contact: null,
    fee: null,
    tax: null,
    gatewayFeeTaxAmount: null,
    goodsGstAmount: null,
    ...overrides,
  };
}

function makeDeps(row: unknown) {
  const payments = {
    findOneByRazorpayOrderId: jest.fn().mockResolvedValue(row),
    findOneByRazorpayOrderIdForUpdate: jest.fn(),
    findById: jest.fn(),
    updateById: jest.fn(),
  };
  const contracting = {};
  const receivables = {};
  const gateway = {
    verifySignature: jest.fn().mockReturnValue(true),
    fetchPayment: jest.fn(),
  };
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
  razorpayOrderId: 'order_1',
  razorpayPaymentId: 'pay_1',
  signature: 'sig',
  franchiseeId: 5,
} as any;

describe('PaymentService.verifyOrderPayment already-Completed re-emit (all types)', () => {
  it.each([
    ['ORDER_PAYMENT', PaymentType.ORDER_PAYMENT],
    ['FRANCHISE_FEE', PaymentType.FRANCHISE_FEE],
  ])(
    're-emits the SINGLE captured event once for a Completed %s payment',
    async (_label, type) => {
      const deps = makeDeps(makeCompletedRow(type));
      const service = makeService(deps);

      await expect(service.verifyOrderPayment(input)).resolves.toEqual({
        ok: true,
      });

      expect(deps.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);

      const captured = deps.billingEmitter.emitPaymentCaptured.mock.calls[0][0];
      expect(captured).toMatchObject({
        paymentId: 9,
        paymentType: type,
        franchiseeId: 5,
        franchiseId: 'FR-1',
      });
      if (type === PaymentType.ORDER_PAYMENT) {
        expect(captured.orderId).toBe(33);
      }
      if (type === PaymentType.FRANCHISE_FEE) {
        expect(captured.agreementId).toBe(12);
      }

      // short-circuits before any gateway/db mutation work
      expect(deps.gateway.verifySignature).not.toHaveBeenCalled();
      expect(deps.gateway.fetchPayment).not.toHaveBeenCalled();
      expect(deps.transactions.run).not.toHaveBeenCalled();
    },
  );

  it('also re-emits once for a Completed CI_TRAINING_FEE payment, with transitional extras', async () => {
    const deps = makeDeps(
      makeCompletedRow(PaymentType.CI_TRAINING_FEE, {
        payerType: PaymentPayerType.COURSE_INSTRUCTOR,
        franchiseeId: null,
        courseInstructorId: 77,
      }),
    );
    const service = makeService(deps);

    await expect(
      service.verifyOrderPayment({ ...input, franchiseeId: undefined, courseInstructorId: 77 }),
    ).resolves.toEqual({ ok: true });

    expect(deps.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
    const [event, extras] = deps.billingEmitter.emitPaymentCaptured.mock.calls[0];
    expect(event).toMatchObject({
      paymentId: 9,
      paymentType: PaymentType.CI_TRAINING_FEE,
      courseInstructorId: 77,
    });
    // acquirerData is null on this row — extras default to empty CI lists
    expect(extras).toEqual(
      expect.objectContaining({ ciTrainingIds: [], ciTrainingReceivableId: null }),
    );
  });
});
