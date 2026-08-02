import { OrderQueryService } from "@order-management/application/services/order-query.service";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
} from "@shared/enums/domain.enums";

/**
 * Regression: FREE orders (e.g. the admin one-time franchise-kit dispatch, CI
 * training, zero-total orders) must NOT display as "Pending payment". They
 * carry no balance and are allocated like paid orders, so the admin status
 * should reflect allocation/fulfillment, not payment.
 */
function buildService() {
  const noop: any = {};
  // toAdminStatus is pure (uses only its args), so dependency stubs are unused.
  // 16 deps since the revamp added the ContractingReadFacade at the tail.
  return new OrderQueryService(
    noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop,
  ) as any;
}

describe("OrderQueryService.toAdminStatus — FREE orders are not 'Pending payment'", () => {
  const svc = buildService();
  const base = {
    status: OrderLifecycleStatus.ACTIVE,
    allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
    fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
  };

  it("FREE order awaiting allocation shows 'Pending allocation', not 'Pending payment'", () => {
    expect(
      svc.toAdminStatus({ ...base, paymentStatus: OrderPaymentStatus.FREE }, null),
    ).toBe("Pending allocation");
  });

  it("FREE order that is allocated shows 'Allocated'", () => {
    expect(
      svc.toAdminStatus(
        {
          ...base,
          paymentStatus: OrderPaymentStatus.FREE,
          allocationStatus: OrderAllocationStatus.ALLOCATED,
        },
        null,
      ),
    ).toBe("Allocated");
  });

  it("FREE order ready to ship shows 'Ready to ship'", () => {
    expect(
      svc.toAdminStatus(
        {
          ...base,
          paymentStatus: OrderPaymentStatus.FREE,
          fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
        },
        null,
      ),
    ).toBe("Ready to ship");
  });

  it("PENDING-payment order still shows 'Pending payment'", () => {
    expect(
      svc.toAdminStatus({ ...base, paymentStatus: OrderPaymentStatus.PENDING }, null),
    ).toBe("Pending payment");
  });

  it("PAID order shows allocation/fulfillment status", () => {
    expect(
      svc.toAdminStatus({ ...base, paymentStatus: OrderPaymentStatus.PAID }, null),
    ).toBe("Pending allocation");
  });
});
