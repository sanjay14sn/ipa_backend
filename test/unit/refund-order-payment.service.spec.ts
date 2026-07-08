import { RefundOrderPaymentService } from '@order-management/application/services/refund-order-payment.service';
import { OrderAggregate } from '@order-management/domain/entities/order.aggregate';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { OrderNotFoundError } from '@order-management/order-management.errors';

function makeAggregate(status: OrderLifecycleStatus) {
  return new OrderAggregate({
    id: 42,
    referenceId: 'ORD-42',
    franchiseId: 'FR-1',
    franchiseeId: 5,
    orderType: OrderType.STUDENT_LEVEL_REQUEST,
    paymentStatus: OrderPaymentStatus.PAID,
    status,
    allocationStatus: OrderAllocationStatus.RELEASED,
    fulfillmentStatus: OrderFulfillmentStatus.CANCELLED,
    totalAmount: 100,
    createdBy: 5,
    lines: [
      {
        id: 7,
        inventoryItemId: 2,
        quantity: 1,
        unitPrice: 100,
        totalPrice: 100,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
    ],
  });
}

function makeDeps(aggregate: OrderAggregate | null) {
  const orders = { findAggregateById: jest.fn().mockResolvedValue(aggregate) };
  const orderQueries = {
    assertAdminCanAccessOrder: jest.fn().mockResolvedValue(undefined),
  };
  const payments = {
    refundCompletedOrderPaymentForOrder: jest
      .fn()
      .mockResolvedValue({ refunded: true, paymentId: 9 }),
  };
  const service = new RefundOrderPaymentService(
    orders as any,
    orderQueries as any,
    payments as any,
  );
  return { orders, orderQueries, payments, service };
}

const admin = { sub: 77 } as any;

describe('RefundOrderPaymentService (POST /admin/order/:id/refund, F25)', () => {
  it('refunds a CANCELLED order through the billing refund with requirePayment', async () => {
    const d = makeDeps(makeAggregate(OrderLifecycleStatus.CANCELLED));

    await expect(d.service.execute(42, admin)).resolves.toEqual({
      refunded: true,
      paymentId: 9,
    });

    expect(d.orderQueries.assertAdminCanAccessOrder).toHaveBeenCalledWith(
      42,
      admin,
    );
    expect(
      d.payments.refundCompletedOrderPaymentForOrder,
    ).toHaveBeenCalledWith({
      orderId: 42,
      franchiseeId: 5,
      reason: 'admin_manual_refund',
      requirePayment: true,
    });
  });

  it('rejects non-cancelled orders with CONFLICT (live orders refund via cancel)', async () => {
    const d = makeDeps(makeAggregate(OrderLifecycleStatus.ACTIVE));

    const err = await d.service
      .execute(42, admin)
      .then(() => null)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ErrorException);
    expect((err as ErrorException).code).toBe('CONFLICT');
    expect(
      d.payments.refundCompletedOrderPaymentForOrder,
    ).not.toHaveBeenCalled();
  });

  it('404s on a missing order', async () => {
    const d = makeDeps(null);

    await expect(d.service.execute(42, admin)).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
    expect(
      d.payments.refundCompletedOrderPaymentForOrder,
    ).not.toHaveBeenCalled();
  });
});
