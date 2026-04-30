import { AgreementStatus, AgreementType, PaymentRecordStatus, PaymentType } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { PaymentService } from '@billing/application/services/payment.service';

describe('PaymentService receivable safeguards', () => {
  let payments: {
    create: jest.Mock;
    findOneByRazorpayOrderId: jest.Mock;
    updateById: jest.Mock;
    findById: jest.Mock;
  };
  let agreementsService: { getAgreementForPayment: jest.Mock };
  let receivables: { getNextPayableItemForAgreement: jest.Mock };
  let gateway: {
    createOrder: jest.Mock;
    getKeyId: jest.Mock;
    verifySignature: jest.Mock;
    fetchPayment: jest.Mock;
  };
  let billingEmitter: {
    emitPaymentCaptured: jest.Mock;
    emitPaymentVerified: jest.Mock;
  };
  let service: PaymentService;

  beforeEach(() => {
    payments = {
      create: jest.fn(),
      findOneByRazorpayOrderId: jest.fn(),
      updateById: jest.fn(),
      findById: jest.fn(),
    };
    agreementsService = {
      getAgreementForPayment: jest.fn(),
    };
    receivables = {
      getNextPayableItemForAgreement: jest.fn(),
    };
    gateway = {
      createOrder: jest.fn().mockResolvedValue({ id: 'order_123' }),
      getKeyId: jest.fn().mockReturnValue('rzp_test_key'),
      verifySignature: jest.fn().mockReturnValue(true),
      fetchPayment: jest.fn().mockResolvedValue({ status: 'captured' }),
    };
    billingEmitter = {
      emitPaymentCaptured: jest.fn().mockResolvedValue(undefined),
      emitPaymentVerified: jest.fn().mockResolvedValue(undefined),
    };
    service = new PaymentService(
      payments as any,
      agreementsService as any,
      receivables as any,
      gateway as any,
      billingEmitter as any,
    );
  });

  it('ignores client-supplied acquirerData.receivableItemId on generic payment verification', async () => {
    payments.findOneByRazorpayOrderId.mockResolvedValue({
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
    });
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
    payments.findOneByRazorpayOrderId.mockResolvedValue({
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
    });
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
    agreementsService.getAgreementForPayment.mockResolvedValue({
      id: 900,
      franchiseId: 'FR-1',
      franchiseeId: 500,
      status: AgreementStatus.PendingSignature,
      type: AgreementType.NEW_FRANCHISE,
    });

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
    agreementsService.getAgreementForPayment.mockResolvedValue({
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
    agreementsService.getAgreementForPayment.mockResolvedValue({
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
