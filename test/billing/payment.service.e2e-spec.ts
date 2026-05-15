import { AgreementStatus, AgreementType, PaymentRecordStatus, PaymentType } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { PaymentService } from '@billing/application/services/payment.service';

describe('PaymentService receivable safeguards', () => {
  let payments: {
    create: jest.Mock;
    findOneByRazorpayOrderId: jest.Mock;
    findOneByRazorpayOrderIdForUpdate: jest.Mock;
    findCompletedOrderPaymentForUpdate: jest.Mock;
    updateById: jest.Mock;
    findById: jest.Mock;
  };
  let agreementsService: { requireSignedAgreementForPayment: jest.Mock };
  let receivables: { getNextPayableItemForAgreement: jest.Mock };
  let gateway: {
    createOrder: jest.Mock;
    getKeyId: jest.Mock;
    verifySignature: jest.Mock;
    fetchPayment: jest.Mock;
    refundPayment: jest.Mock;
  };
  let billingEmitter: {
    emitPaymentCaptured: jest.Mock;
    emitPaymentVerified: jest.Mock;
  };
  let transactions: { run: jest.Mock };
  let service: PaymentService;

  beforeEach(() => {
    payments = {
      create: jest.fn(),
      findOneByRazorpayOrderId: jest.fn(),
      findOneByRazorpayOrderIdForUpdate: jest.fn(),
      findCompletedOrderPaymentForUpdate: jest.fn(),
      updateById: jest.fn(),
      findById: jest.fn(),
    };
    agreementsService = {
      requireSignedAgreementForPayment: jest.fn(),
    };
    receivables = {
      getNextPayableItemForAgreement: jest.fn(),
    };
    gateway = {
      createOrder: jest.fn().mockResolvedValue({ id: 'order_123' }),
      getKeyId: jest.fn().mockReturnValue('rzp_test_key'),
      verifySignature: jest.fn().mockReturnValue(true),
      fetchPayment: jest.fn().mockResolvedValue({ status: 'captured' }),
      refundPayment: jest.fn().mockResolvedValue({
        id: 'rfnd_123',
        status: 'processed',
        amount: 12345,
      }),
    };
    billingEmitter = {
      emitPaymentCaptured: jest.fn().mockResolvedValue(undefined),
      emitPaymentVerified: jest.fn().mockResolvedValue(undefined),
    };
    transactions = {
      run: jest.fn(async (fn) => fn({ id: 'tx' })),
    };
    service = new PaymentService(
      payments as any,
      agreementsService as any,
      receivables as any,
      gateway as any,
      billingEmitter as any,
      transactions as any,
    );
  });

  function completedOrderPayment(overrides: Record<string, unknown> = {}) {
    return {
      id: 51,
      payerType: 'FRANCHISEE',
      franchiseeId: 500,
      courseInstructorId: null,
      franchiseId: 'FR-1',
      type: PaymentType.ORDER_PAYMENT,
      orderId: 77,
      agreementId: null,
      receivableItemId: null,
      razorpayOrderId: 'order_77',
      razorpayPaymentId: 'pay_77',
      amount: 123.45,
      currency: 'INR',
      status: PaymentRecordStatus.Completed,
      paidAt: new Date('2026-04-27T10:00:00.000Z'),
      acquirerData: { existing: true },
      method: null,
      bank: null,
      wallet: null,
      vpa: null,
      email: null,
      contact: null,
      fee: null,
      tax: null,
      ...overrides,
    };
  }

  it('refunds a completed order payment for the full captured amount', async () => {
    payments.findCompletedOrderPaymentForUpdate.mockResolvedValue(
      completedOrderPayment(),
    );

    const result = await service.refundCompletedOrderPaymentForOrder({
      orderId: 77,
      franchiseeId: 500,
      reason: 'franchisee_cancelled_order',
    });

    expect(payments.findCompletedOrderPaymentForUpdate).toHaveBeenCalledWith(
      77,
      500,
      { id: 'tx' },
    );
    expect(gateway.refundPayment).toHaveBeenCalledWith(
      'pay_77',
      12345,
      expect.objectContaining({
        reason: 'franchisee_cancelled_order',
        orderId: '77',
        paymentId: '51',
      }),
    );
    expect(payments.updateById).toHaveBeenCalledWith(
      51,
      expect.objectContaining({
        status: PaymentRecordStatus.Refunded,
        acquirerData: expect.objectContaining({
          existing: true,
          refund: expect.objectContaining({
            id: 'rfnd_123',
            status: 'processed',
            amount: 12345,
            reason: 'franchisee_cancelled_order',
          }),
        }),
      }),
      { transaction: { id: 'tx' } },
    );
    expect(result).toEqual({ refunded: true, paymentId: 51 });
  });

  it('does not call Razorpay again when the order payment is already refunded', async () => {
    payments.findCompletedOrderPaymentForUpdate.mockResolvedValue(
      completedOrderPayment({ status: PaymentRecordStatus.Refunded }),
    );

    const result = await service.refundCompletedOrderPaymentForOrder({
      orderId: 77,
      franchiseeId: 500,
      reason: 'franchisee_cancelled_order',
    });

    expect(gateway.refundPayment).not.toHaveBeenCalled();
    expect(payments.updateById).not.toHaveBeenCalled();
    expect(result).toEqual({ refunded: false, paymentId: 51 });
  });

  it('rejects a required order refund when no completed payment record exists', async () => {
    payments.findCompletedOrderPaymentForUpdate.mockResolvedValue(null);

    await expect(
      service.refundCompletedOrderPaymentForOrder({
        orderId: 77,
        franchiseeId: 500,
        reason: 'franchisee_cancelled_order',
        requirePayment: true,
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_STATE',
      message: 'Completed payment record is required before refund',
    });

    expect(gateway.refundPayment).not.toHaveBeenCalled();
    expect(payments.updateById).not.toHaveBeenCalled();
  });

  it('ignores client-supplied acquirerData.receivableItemId on generic payment verification', async () => {
    const pending = {
      id: 10,
      franchiseeId: 500,
      franchiseId: 'FR-1',
      type: PaymentType.FRANCHISE_FEE,
      orderId: null,
      agreementId: null,
      receivableItemId: null,
      razorpayOrderId: 'order_123',
      razorpayPaymentId: null,
      amount: 1,
      currency: 'INR',
      status: PaymentRecordStatus.Pending,
      paidAt: null,
      acquirerData: { agreementId: 900, receivableItemId: 321 },
    };
    payments.findOneByRazorpayOrderId.mockResolvedValue(pending);
    payments.findOneByRazorpayOrderIdForUpdate.mockResolvedValue(pending);
    payments.findById.mockResolvedValue({
      id: 10,
      franchiseeId: 500,
      franchiseId: 'FR-1',
      type: PaymentType.FRANCHISE_FEE,
      orderId: null,
      agreementId: null,
      receivableItemId: null,
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_123',
      amount: 1,
      currency: 'INR',
      status: PaymentRecordStatus.Completed,
      paidAt: new Date('2026-04-27T10:00:00.000Z'),
      acquirerData: { agreementId: 900, receivableItemId: 321 },
    });

    await service.verifyOrderPayment({
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_123',
      signature: 'sig_123',
      franchiseeId: 500,
    });

    expect(billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
    const event = billingEmitter.emitPaymentCaptured.mock.calls[0][0];
    expect(event.agreementId).toBe(900);
    expect(event.receivableItemId).toBeNull();
  });

  it('emits persisted receivableItemId for dedicated receivable-item payments', async () => {
    const pending = {
      id: 11,
      franchiseeId: 500,
      franchiseId: 'FR-1',
      type: PaymentType.FRANCHISE_FEE,
      orderId: null,
      agreementId: 900,
      receivableItemId: 321,
      razorpayOrderId: 'order_321',
      razorpayPaymentId: null,
      amount: 300,
      currency: 'INR',
      status: PaymentRecordStatus.Pending,
      paidAt: null,
      acquirerData: { agreementId: 900, receivableItemId: 999 },
    };
    payments.findOneByRazorpayOrderId.mockResolvedValue(pending);
    payments.findOneByRazorpayOrderIdForUpdate.mockResolvedValue(pending);
    payments.findById.mockResolvedValue({
      id: 11,
      franchiseeId: 500,
      franchiseId: 'FR-1',
      type: PaymentType.FRANCHISE_FEE,
      orderId: null,
      agreementId: 900,
      receivableItemId: 321,
      razorpayOrderId: 'order_321',
      razorpayPaymentId: 'pay_321',
      amount: 300,
      currency: 'INR',
      status: PaymentRecordStatus.Completed,
      paidAt: new Date('2026-04-27T10:00:00.000Z'),
      acquirerData: { agreementId: 900, receivableItemId: 999 },
    });

    await service.verifyOrderPayment({
      razorpayOrderId: 'order_321',
      razorpayPaymentId: 'pay_321',
      signature: 'sig_321',
      franchiseeId: 500,
    });

    expect(billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
    const event = billingEmitter.emitPaymentCaptured.mock.calls[0][0];
    expect(event.receivableItemId).toBe(321);
    expect(event.agreementId).toBe(900);
  });

  it('blocks receivable-item initiation before the agreement is signed', async () => {
    agreementsService.requireSignedAgreementForPayment.mockRejectedValue(
      new ErrorException(
        'INVALID_STATE',
        'Agreement must be signed before payment is initiated',
      ),
    );

    await expect(
      service.initiateReceivableItemPayment({
        franchiseeId: 500,
        agreementId: 900,
      }),
    ).rejects.toMatchObject<Partial<ErrorException>>({
      message: 'Agreement must be signed before payment is initiated',
    });
    expect(receivables.getNextPayableItemForAgreement).not.toHaveBeenCalled();
    expect(payments.create).not.toHaveBeenCalled();
  });

  it('allows receivable-item initiation after the agreement is signed', async () => {
    receivables.getNextPayableItemForAgreement.mockResolvedValue({
      receivableItemId: 321,
      amount: 300,
      label: 'Installment 1',
      kind: 'installment',
      agreementId: 900,
      franchiseId: 'FR-1',
    });
    agreementsService.requireSignedAgreementForPayment.mockResolvedValue({
      id: 900,
      franchiseId: 'FR-1',
      franchiseeId: 500,
      status: AgreementStatus.Signed,
      type: AgreementType.NEW_FRANCHISE,
    });
    payments.create.mockResolvedValue({ id: 55 });

    const result = await service.initiateReceivableItemPayment({
      franchiseeId: 500,
      agreementId: 900,
    });

    expect(receivables.getNextPayableItemForAgreement).toHaveBeenCalledWith({
      agreementId: 900,
      franchiseeId: 500,
    });
    expect(payments.create).toHaveBeenCalledWith(
      expect.objectContaining({
        agreementId: 900,
        receivableItemId: 321,
        amount: 300,
      }),
    );
    expect(result).toEqual({
      razorpayOrderId: 'order_123',
      paymentId: 55,
      amount: 300,
      keyId: 'rzp_test_key',
    });
  });

  it('returns not found when the agreement has no payable receivable item', async () => {
    agreementsService.requireSignedAgreementForPayment.mockResolvedValue({
      id: 900,
      franchiseId: 'FR-1',
      franchiseeId: 500,
      status: AgreementStatus.Signed,
      type: AgreementType.NEW_FRANCHISE,
    });
    receivables.getNextPayableItemForAgreement.mockResolvedValue(null);

    await expect(
      service.initiateReceivableItemPayment({
        franchiseeId: 500,
        agreementId: 900,
      }),
    ).rejects.toMatchObject<Partial<ErrorException>>({
      message: 'Receivable item not found or already paid',
    });
    expect(payments.create).not.toHaveBeenCalled();
  });
});
