import { Logger } from "@nestjs/common";
import { ReceivablesAgreementLifecycleListener } from "@receivables/application/listeners/agreement-lifecycle.listener";
import { AgreementLifecycleEvent } from "@shared/events/domain-events.classes";
import { AgreementKind, AgreementOrigin } from "@shared/enums/domain.enums";

function makeEvent(
  over: Partial<AgreementLifecycleEvent> = {},
): AgreementLifecycleEvent {
  return new AgreementLifecycleEvent(
    over.agreementId ?? 70,
    over.kind ?? AgreementKind.CI,
    over.origin ?? AgreementOrigin.RENEWAL,
    over.franchiseId ?? "FR-1",
    over.franchiseeId ?? 7,
    over.programId ?? null,
    over.courseInstructorId ?? 9,
    over.supersedesId,
    over.successorAgreementId,
    over.unpaidItemsPolicy,
    over.cancelReason,
    over.reason,
  );
}

function makeDeps() {
  const plans = {
    resolvePredecessorPlan: jest.fn().mockResolvedValue(undefined),
    freezePlanForAgreement: jest.fn().mockResolvedValue(undefined),
  };
  const idempotency = { recordOnce: jest.fn().mockResolvedValue(true) };
  const listener = new ReceivablesAgreementLifecycleListener(
    plans as any,
    idempotency as any,
  );
  return { listener, plans, idempotency };
}

describe("ReceivablesAgreementLifecycleListener.onSuperseded", () => {
  it("claims the idempotency key first, then resolves the predecessor with the event's policy/successor/reason", async () => {
    const { listener, plans, idempotency } = makeDeps();

    await listener.onSuperseded(
      makeEvent({
        agreementId: 70,
        supersedesId: 60,
        successorAgreementId: 81,
        unpaidItemsPolicy: "cancel",
        cancelReason: "replaced by renewal",
      }),
    );

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(idempotency.recordOnce).toHaveBeenCalledWith(
      "contracting.agreement-superseded:receivables",
      "70",
    );
    expect(plans.resolvePredecessorPlan).toHaveBeenCalledTimes(1);
    expect(plans.resolvePredecessorPlan).toHaveBeenCalledWith({
      predecessorAgreementId: 70,
      policy: "cancel",
      successorAgreementId: 81,
      reason: "replaced by renewal",
    });
    expect(plans.freezePlanForAgreement).not.toHaveBeenCalled();
    // claim-before-work: the idempotency record precedes the resolution call
    expect(idempotency.recordOnce.mock.invocationCallOrder[0]).toBeLessThan(
      plans.resolvePredecessorPlan.mock.invocationCallOrder[0],
    );
  });

  it("defaults to policy 'carry' with null successor/reason and applies no kind/supersedesId filter", async () => {
    const { listener, plans } = makeDeps();

    // no supersedesId, non-CI kind, NEW origin — the listener still resolves
    await listener.onSuperseded(
      makeEvent({ kind: AgreementKind.FRANCHISE, origin: AgreementOrigin.NEW }),
    );

    expect(plans.resolvePredecessorPlan).toHaveBeenCalledTimes(1);
    expect(plans.resolvePredecessorPlan).toHaveBeenCalledWith({
      predecessorAgreementId: 70,
      policy: "carry",
      successorAgreementId: null,
      reason: null,
    });
  });

  it("does not resolve when the event was already processed", async () => {
    const { listener, plans, idempotency } = makeDeps();
    idempotency.recordOnce.mockResolvedValue(false);

    await listener.onSuperseded(
      makeEvent({ successorAgreementId: 81, unpaidItemsPolicy: "carry" }),
    );

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(plans.resolvePredecessorPlan).not.toHaveBeenCalled();
  });

  it("swallows resolution failures after the claim (logged, not rethrown)", async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
    const { listener, plans } = makeDeps();
    plans.resolvePredecessorPlan.mockRejectedValue(new Error("db down"));

    await expect(listener.onSuperseded(makeEvent())).resolves.toBeUndefined();

    expect(plans.resolvePredecessorPlan).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});

describe("ReceivablesAgreementLifecycleListener.onVoided", () => {
  it("routes to cancel-and-close: policy defaults to 'cancel' with no successor", async () => {
    const { listener, plans, idempotency } = makeDeps();

    await listener.onVoided(
      makeEvent({
        reason: "fraudulent signature",
      }),
    );

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(idempotency.recordOnce).toHaveBeenCalledWith(
      "contracting.agreement-voided:receivables",
      "70",
    );
    expect(plans.resolvePredecessorPlan).toHaveBeenCalledTimes(1);
    expect(plans.resolvePredecessorPlan).toHaveBeenCalledWith({
      predecessorAgreementId: 70,
      policy: "cancel",
      successorAgreementId: null,
      reason: "fraudulent signature", // falls back to event.reason
    });
    expect(plans.freezePlanForAgreement).not.toHaveBeenCalled();
  });

  it("void-with-carry (CI ownership transfer): passes the successor through so unsettled items land on the new handler agreement", async () => {
    const { listener, plans } = makeDeps();

    await listener.onVoided(
      makeEvent({
        unpaidItemsPolicy: "carry",
        successorAgreementId: 81,
        cancelReason: "ownership-transfer",
      }),
    );

    expect(plans.resolvePredecessorPlan).toHaveBeenCalledWith({
      predecessorAgreementId: 70,
      policy: "carry",
      successorAgreementId: 81,
      reason: "ownership-transfer",
    });
  });

  it("prefers cancelReason over reason and passes an explicit policy through", async () => {
    const { listener, plans } = makeDeps();

    await listener.onVoided(
      makeEvent({
        unpaidItemsPolicy: "carry",
        cancelReason: "admin void",
        reason: "secondary reason",
      }),
    );

    expect(plans.resolvePredecessorPlan).toHaveBeenCalledWith({
      predecessorAgreementId: 70,
      policy: "carry",
      successorAgreementId: null,
      reason: "admin void",
    });
  });

  it("does not resolve when the event was already processed", async () => {
    const { listener, plans, idempotency } = makeDeps();
    idempotency.recordOnce.mockResolvedValue(false);

    await listener.onVoided(makeEvent());

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(plans.resolvePredecessorPlan).not.toHaveBeenCalled();
  });
});

describe("ReceivablesAgreementLifecycleListener.onExpired", () => {
  it("freezes the agreement's plan once under its own idempotency key", async () => {
    const { listener, plans, idempotency } = makeDeps();

    await listener.onExpired(makeEvent({ agreementId: 42 }));

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(idempotency.recordOnce).toHaveBeenCalledWith(
      "contracting.agreement-expired:receivables-freeze",
      "42",
    );
    expect(plans.freezePlanForAgreement).toHaveBeenCalledTimes(1);
    expect(plans.freezePlanForAgreement).toHaveBeenCalledWith(42);
    expect(plans.resolvePredecessorPlan).not.toHaveBeenCalled();
  });

  it("does not freeze when the event was already processed", async () => {
    const { listener, plans, idempotency } = makeDeps();
    idempotency.recordOnce.mockResolvedValue(false);

    await listener.onExpired(makeEvent());

    expect(idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(plans.freezePlanForAgreement).not.toHaveBeenCalled();
  });

  it("swallows idempotency-store failures without freezing", async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
    const { listener, plans, idempotency } = makeDeps();
    idempotency.recordOnce.mockRejectedValue(new Error("pg unavailable"));

    await expect(listener.onExpired(makeEvent())).resolves.toBeUndefined();

    expect(plans.freezePlanForAgreement).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});
