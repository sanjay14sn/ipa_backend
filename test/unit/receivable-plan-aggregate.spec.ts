import {
  CarriedItemInput,
  ReceivablePlanAggregate,
  SettlementInput,
} from "@receivables/domain/entities/receivable-plan.aggregate";
import {
  InvalidReceivablePlanStateError,
  ReceivableItemNotFoundError,
  ReceivableItemSequenceLockedError,
  ReceivablePlanFrozenError,
} from "@receivables/receivables.errors";

/** 2026-07-10 in Asia/Kolkata — 21 days left in July, so no short-month skip. */
const NOW = new Date("2026-07-10T00:00:00.000Z");
/** With cycleDay=5 and an anchor inside July, the recurring cycle lands on the 5th. */
const FIRST_DUE = "2026-08-05T00:00:00.000Z";
const SECOND_DUE = "2026-09-05T00:00:00.000Z";
const THIRD_DUE = "2026-10-05T00:00:00.000Z";

const iso = (date: Date | null) => (date ? date.toISOString() : null);

type AnchoredTerms = Parameters<
  typeof ReceivablePlanAggregate.createAnchoredFromTerms
>[0];

/**
 * Factories return unsaved aggregates whose items all have id 0, while
 * applySettlement/reschedule address items by id — mirror the repository by
 * stamping persisted ids (1-based, in array order) via withPersistedIds.
 */
function withIds(plan: ReceivablePlanAggregate, planId = 1) {
  const props = plan.toProps();
  const items = props.items.map((item, index) => ({
    ...item,
    id: index + 1,
    planId,
  }));
  const initial = items.find((item) => item.isInitialPayable);
  return plan.withPersistedIds({
    id: planId,
    initialPayableItemId: initial ? initial.id : null,
    items,
  });
}

/** 4 × 25,000 installments; item 1 is the initial payable ('due'), rest 'scheduled'. */
function anchoredPlan(over: Partial<AnchoredTerms> = {}) {
  return withIds(
    ReceivablePlanAggregate.createAnchoredFromTerms({
      agreementId: 40,
      principal: 100_000,
      downPaymentAmount: null,
      installmentMonths: 4,
      gstInclusive: true,
      cycleDay: 5,
      shortMonthThresholdDays: 3,
      ...over,
    }),
  );
}

const TRAINING_ROWS = [
  {
    order: 1,
    label: "Level 1-2",
    levelFrom: 1,
    levelTo: 2,
    fee: 5_000,
    trainingLevelIds: [
      { id: 11, name: "Level 1", code: "L1", displayOrder: 1 },
      { id: 12, name: "Level 2", code: "L2", displayOrder: 2 },
    ],
  },
  { order: 2, label: "Level 3-4", levelFrom: 3, levelTo: 4, fee: 6_000 },
  { order: 3, label: "Level 5-6", levelFrom: 5, levelTo: 6, fee: 7_000 },
];

function sequentialPlan(rows = TRAINING_ROWS, now = NOW) {
  return withIds(
    ReceivablePlanAggregate.createSequentialFromTerms({
      agreementId: 50,
      rows,
      now,
    }),
    2,
  );
}

function pay(itemId: number, paidAt = NOW): SettlementInput {
  return { itemId, type: "paid", paymentId: 900 + itemId, paidAt };
}

function waive(itemId: number, waivedAt = NOW): SettlementInput {
  return {
    itemId,
    type: "waived",
    waivedBy: 7,
    waivedAt,
    waiveReason: "goodwill",
  };
}

/** An unsettled predecessor item as the supersession service hands it over. */
function carriedInput(over: Partial<CarriedItemInput> = {}): CarriedItemInput {
  return {
    id: 71,
    planId: 9,
    kind: "installment",
    sequenceNumber: 5,
    label: "Installment 5",
    principalAmount: 10_000,
    gstAmount: 0,
    payableAmount: 10_000,
    isGstInclusive: true,
    status: "overdue",
    dueAt: new Date("2025-12-05T00:00:00.000Z"),
    paidAt: null,
    paymentId: null,
    isInitialPayable: false,
    sortOrder: 5,
    waivedAt: null,
    waivedBy: null,
    waiveReason: null,
    metadata: null,
    carriedFromAgreementId: 33,
    ...over,
  };
}

describe("ReceivablePlanAggregate.createSequentialFromTerms", () => {
  it("builds training-fee items sorted by order with level metadata and GST-inert amounts", () => {
    const shuffled = [TRAINING_ROWS[2], TRAINING_ROWS[0], TRAINING_ROWS[1]];
    const plan = ReceivablePlanAggregate.createSequentialFromTerms({
      agreementId: 50,
      rows: shuffled,
      now: NOW,
    });
    const props = plan.toProps();

    expect(props.scheduleMode).toBe("sequential");
    expect(props.items.map((item) => item.sortOrder)).toEqual([1, 2, 3]);
    expect(props.items.map((item) => item.sequenceNumber)).toEqual([1, 2, 3]);
    expect(props.items.map((item) => item.label)).toEqual([
      "Level 1-2",
      "Level 3-4",
      "Level 5-6",
    ]);
    for (const item of props.items) {
      expect(item.kind).toBe("training-fee");
      expect(item.gstAmount).toBe(0);
      expect(item.payableAmount).toBe(item.principalAmount);
      expect(item.isGstInclusive).toBe(true);
      expect(item.dueAt).toBeNull();
      expect(item.isInitialPayable).toBe(false);
    }
    expect(props.items[0].metadata).toMatchObject({
      levelFrom: 1,
      levelTo: 2,
      trainingLevelIds: TRAINING_ROWS[0].trainingLevelIds,
    });
    // rows without a snapshot omit the key entirely
    expect(props.items[1].metadata).toEqual({ levelFrom: 3, levelTo: 4 });
  });

  it("zero-fee rows are born waived with the auto-waive reason and never take the due slot", () => {
    const plan = ReceivablePlanAggregate.createSequentialFromTerms({
      agreementId: 50,
      rows: [
        { order: 1, label: "Level 1-2", levelFrom: 1, levelTo: 2, fee: 0 },
        { order: 2, label: "Level 3-4", levelFrom: 3, levelTo: 4, fee: 6_000 },
        { order: 3, label: "Level 5-6", levelFrom: 5, levelTo: 6, fee: 7_000 },
      ],
      now: NOW,
    });
    const [free, first, second] = plan.toProps().items;

    expect(free.status).toBe("waived");
    expect(free.waivedAt).toEqual(NOW);
    expect(free.waivedBy).toBeNull();
    expect(free.waiveReason).toBe("auto-waived: zero fee");
    expect(free.principalAmount).toBe(0);
    expect(free.payableAmount).toBe(0);
    // the first row that actually costs money becomes the due head
    expect(first.status).toBe("due");
    expect(second.status).toBe("scheduled");
  });

  it("the first unsettled row is born due, later rows scheduled; the plan starts current", () => {
    const plan = ReceivablePlanAggregate.createSequentialFromTerms({
      agreementId: 50,
      rows: TRAINING_ROWS,
      now: NOW,
    });
    const props = plan.toProps();
    expect(props.items.map((item) => item.status)).toEqual([
      "due",
      "scheduled",
      "scheduled",
    ]);
    expect(props.standing).toBe("current");
    expect(props.completedAt).toBeNull();
  });

  it("a training plan made entirely of zero-fee rows is born completed", () => {
    const plan = ReceivablePlanAggregate.createSequentialFromTerms({
      agreementId: 50,
      rows: [
        { order: 1, label: "Level 1-2", levelFrom: 1, levelTo: 2, fee: 0 },
        { order: 2, label: "Level 3-4", levelFrom: 3, levelTo: 4, fee: 0 },
      ],
      now: NOW,
    });
    const props = plan.toProps();
    expect(props.items.every((item) => item.status === "waived")).toBe(true);
    expect(props.standing).toBe("completed");
    expect(props.completedAt).toEqual(NOW);
  });

  it("rejects an empty training plan", () => {
    expect(() =>
      ReceivablePlanAggregate.createSequentialFromTerms({
        agreementId: 50,
        rows: [],
        now: NOW,
      }),
    ).toThrow(InvalidReceivablePlanStateError);
  });
});

describe("ReceivablePlanAggregate.applySettlement — anchored", () => {
  it("paying the initial payable anchors the plan and dates every open installment", () => {
    const plan = anchoredPlan();
    const settled = plan.applySettlement(pay(1));
    const props = settled.toProps();

    expect(props.anchorPaidAt).toEqual(NOW);
    const paid = props.items.find((item) => item.id === 1)!;
    expect(paid.status).toBe("paid");
    expect(paid.paymentId).toBe(901);
    expect(paid.paidAt).toEqual(NOW);

    const dueAts = [2, 3, 4].map(
      (id) => iso(props.items.find((item) => item.id === id)!.dueAt),
    );
    expect(dueAts).toEqual([FIRST_DUE, SECOND_DUE, THIRD_DUE]);
    expect(
      props.items
        .filter((item) => item.id !== 1)
        .every((item) => item.status === "scheduled"),
    ).toBe(true);
    expect(settled.standing).toBe("current");

    // the transition is immutable — the source aggregate is untouched
    expect(plan.findItemById(1)!.status).toBe("due");
    expect(plan.toProps().anchorPaidAt).toBeNull();
  });

  it("waiving the initial payable settles it with waiver provenance and anchors identically (pay/waive parity)", () => {
    const plan = anchoredPlan();
    const viaPay = plan.applySettlement(pay(1));
    const viaWaive = plan.applySettlement(waive(1));

    expect(viaPay.findItemById(1)!.isSettled).toBe(true);
    expect(viaWaive.findItemById(1)!.isSettled).toBe(true);

    const props = viaWaive.toProps();
    const waived = props.items.find((item) => item.id === 1)!;
    expect(waived.status).toBe("waived");
    expect(waived.waivedBy).toBe(7);
    expect(waived.waivedAt).toEqual(NOW);
    expect(waived.waiveReason).toBe("goodwill");
    expect(waived.paidAt).toBeNull();
    expect(waived.paymentId).toBeNull();

    // the waiver anchors the schedule exactly like a payment would
    expect(props.anchorPaidAt).toEqual(NOW);
    expect(iso(props.items.find((item) => item.id === 2)!.dueAt)).toBe(
      FIRST_DUE,
    );
    expect(viaWaive.standing).toBe("current");
  });

  it("settling an already-settled item throws", () => {
    const paid = anchoredPlan().applySettlement(pay(1));
    expect(() => paid.applySettlement(pay(1))).toThrow(
      InvalidReceivablePlanStateError,
    );
    expect(() => paid.applySettlement(waive(1))).toThrow(
      "Receivable item is already paid",
    );
  });

  it("settling an unknown item throws ReceivableItemNotFoundError", () => {
    expect(() => anchoredPlan().applySettlement(pay(99))).toThrow(
      ReceivableItemNotFoundError,
    );
  });

  it("settlement on a frozen plan throws ReceivablePlanFrozenError", () => {
    const frozen = anchoredPlan().freeze();
    expect(() => frozen.applySettlement(pay(1))).toThrow(
      ReceivablePlanFrozenError,
    );
  });

  it("settlement on a closed plan throws ReceivablePlanFrozenError", () => {
    const closed = anchoredPlan().close(NOW);
    expect(() => closed.applySettlement(waive(1))).toThrow(
      ReceivablePlanFrozenError,
    );
  });
});

describe("ReceivablePlanAggregate.applySettlement — sequential", () => {
  it("paying a training fee out of order throws ReceivableItemSequenceLockedError", () => {
    const plan = sequentialPlan();
    expect(() => plan.applySettlement(pay(2))).toThrow(
      ReceivableItemSequenceLockedError,
    );
    expect(() => plan.applySettlement(pay(3))).toThrow(
      ReceivableItemSequenceLockedError,
    );
  });

  it("waiving is order-free and leaves the due pointer on the first unsettled item", () => {
    const plan = sequentialPlan();
    const result = plan.applySettlement(waive(3));

    expect(result.findItemById(3)!.status).toBe("waived");
    expect(result.findItemById(1)!.status).toBe("due");
    expect(result.findItemById(2)!.status).toBe("scheduled");
    expect(result.standing).toBe("current");
  });

  it("settling the due item promotes the next unsettled item to due via evaluate", () => {
    const afterFirst = sequentialPlan().applySettlement(pay(1));
    expect(afterFirst.findItemById(1)!.status).toBe("paid");
    expect(afterFirst.findItemById(2)!.status).toBe("due");
    expect(afterFirst.findItemById(3)!.status).toBe("scheduled");

    const afterSecond = afterFirst.applySettlement(pay(2));
    expect(afterSecond.findItemById(3)!.status).toBe("due");
  });

  it("a born-waived zero-fee row does not block paying the next row", () => {
    const plan = sequentialPlan([
      { order: 1, label: "Level 1-2", levelFrom: 1, levelTo: 2, fee: 0 },
      { order: 2, label: "Level 3-4", levelFrom: 3, levelTo: 4, fee: 6_000 },
      { order: 3, label: "Level 5-6", levelFrom: 5, levelTo: 6, fee: 7_000 },
    ]);
    expect(plan.findItemById(1)!.status).toBe("waived");
    expect(plan.findItemById(2)!.status).toBe("due");

    const paid = plan.applySettlement(pay(2));
    expect(paid.findItemById(2)!.status).toBe("paid");
    expect(paid.findItemById(3)!.status).toBe("due");
  });
});

describe("ReceivablePlanAggregate.ensureInitialPayableId", () => {
  // C2/A1. rebuildPlanForEditedTerms deletes every item and re-inserts with
  // fresh ids; the plan header's pointer has no FK so it survives, stale. A
  // stale pointer makes the settlement gate's `pointer === settledItem.id`
  // permanently false, so an edited installment agreement can never activate.
  it("repoints a stale initialPayableItemId at the re-inserted initial item", () => {
    const plan = anchoredPlan();
    const props = plan.toProps();
    // Mirror the rebuild: same items, new ids (200+), pointer left at the old value.
    const reinserted = props.items.map((item, index) => ({
      ...item,
      id: 200 + index,
    }));
    const stale = plan.withPersistedIds({
      id: props.id,
      initialPayableItemId: props.initialPayableItemId,
      items: reinserted,
    });
    expect(stale.toProps().initialPayableItemId).toBe(1);
    expect(
      stale.toProps().items.some((i) => i.id === 1),
    ).toBe(false);

    const fixed = stale.ensureInitialPayableId();

    expect(fixed.toProps().initialPayableItemId).toBe(200);
    const target = fixed
      .toProps()
      .items.find((i) => i.id === fixed.toProps().initialPayableItemId);
    expect(target?.isInitialPayable).toBe(true);
  });

  it("fills in a null pointer from the flagged item", () => {
    const plan = anchoredPlan();
    const props = plan.toProps();
    const orphaned = plan.withPersistedIds({
      id: props.id,
      initialPayableItemId: null,
      items: props.items,
    });

    expect(orphaned.ensureInitialPayableId().toProps().initialPayableItemId).toBe(1);
  });

  it("leaves an already-correct pointer untouched", () => {
    const plan = anchoredPlan();
    expect(plan.ensureInitialPayableId()).toBe(plan);
  });

  it("is a no-op for sequential (CI) plans, which have no initial payable", () => {
    const plan = sequentialPlan();
    expect(plan.ensureInitialPayableId()).toBe(plan);
    expect(plan.toProps().initialPayableItemId).toBeNull();
  });

  it("throws when no item is flagged as the initial payable", () => {
    const plan = anchoredPlan();
    const props = plan.toProps();
    const unflagged = plan.withPersistedIds({
      id: props.id,
      initialPayableItemId: null,
      items: props.items.map((item) => ({ ...item, isInitialPayable: false })),
    });

    expect(() => unflagged.ensureInitialPayableId()).toThrow(
      InvalidReceivablePlanStateError,
    );
  });
});

describe("ReceivablePlanAggregate.prependCarriedItems", () => {
  it("prepends carried items below every existing sortOrder (negative on a down-payment plan)", () => {
    // down-payment plan: existing sortOrders are 0..4
    const successor = anchoredPlan({ downPaymentAmount: 20_000 });
    const result = successor.prependCarriedItems(
      [carriedInput({ id: 71 }), carriedInput({ id: 72, label: "Installment 6" })],
      NOW,
    );

    const items = result.toProps().items;
    const carried = items.filter(
      (item) => item.metadata?.carriedFromItemId != null,
    );
    expect(carried.map((item) => item.sortOrder)).toEqual([-2, -1]);
    // existing rows keep their sortOrders untouched
    expect(
      items
        .filter((item) => item.metadata?.carriedFromItemId == null)
        .map((item) => item.sortOrder),
    ).toEqual([0, 1, 2, 3, 4]);
    // the carried debt now heads the settlement queue
    expect(
      result
        .unsettledItems()
        .slice(0, 2)
        .map((item) => item.sortOrder),
    ).toEqual([-2, -1]);
  });

  it("stamps provenance metadata and appends the (carried) label suffix exactly once", () => {
    const successor = anchoredPlan();
    const result = successor.prependCarriedItems(
      [
        carriedInput({ id: 71, label: "Installment 5" }),
        carriedInput({ id: 72, label: "Installment 6 (carried)" }),
      ],
      NOW,
    );

    const [first, second] = result.toProps().items;
    expect(first.label).toBe("Installment 5 (carried)");
    expect(second.label).toBe("Installment 6 (carried)"); // no double suffix
    expect(first.metadata).toMatchObject({
      carriedFromItemId: 71,
      carriedFromAgreementId: 33,
    });
    expect(second.metadata).toMatchObject({
      carriedFromItemId: 72,
      carriedFromAgreementId: 33,
    });
  });

  it("re-dates anchored carried items from carry time instead of the stale predecessor due date", () => {
    const successor = anchoredPlan();
    const result = successor.prependCarriedItems(
      [
        carriedInput({
          id: 71,
          status: "overdue",
          dueAt: new Date("2025-12-05T00:00:00.000Z"),
          paidAt: null,
        }),
        carriedInput({ id: 72 }),
      ],
      NOW,
    );

    const carried = result
      .toProps()
      .items.filter((item) => item.metadata?.carriedFromItemId != null);
    expect(iso(carried[0].dueAt)).toBe(FIRST_DUE);
    expect(iso(carried[1].dueAt)).toBe(SECOND_DUE);
    // freshly dated in the future, so no longer overdue; settlement state reset
    expect(carried[0].status).toBe("scheduled");
    expect(carried[0].paidAt).toBeNull();
    expect(carried[0].paymentId).toBeNull();
    expect(carried[0].isInitialPayable).toBe(false);
    expect(carried[0].id).toBe(0); // unsaved — persistence assigns the real id
    expect(carried[0].planId).toBe(1); // adopted by the successor plan
  });

  it("sequential carried items get no due date and become the new due head", () => {
    const successor = sequentialPlan();
    const result = successor.prependCarriedItems(
      [
        carriedInput({
          id: 88,
          kind: "training-fee",
          label: "Level 7-8",
          metadata: { levelFrom: 7, levelTo: 8 },
          carriedFromAgreementId: 44,
        }),
      ],
      NOW,
    );

    const head = result.toProps().items[0];
    expect(head.metadata).toMatchObject({
      levelFrom: 7,
      levelTo: 8,
      carriedFromItemId: 88,
      carriedFromAgreementId: 44,
    });
    expect(head.sortOrder).toBe(0); // below the existing minimum of 1
    expect(head.dueAt).toBeNull();
    expect(head.status).toBe("due"); // the carried debt gates the unlock queue
    expect(result.findItemById(1)!.status).toBe("scheduled"); // former head demoted
  });

  it("returns the same aggregate when there is nothing to carry", () => {
    const plan = sequentialPlan();
    expect(plan.prependCarriedItems([], NOW)).toBe(plan);
  });

  it("throws ReceivablePlanFrozenError when the successor plan is frozen", () => {
    const frozen = anchoredPlan().freeze();
    expect(() => frozen.prependCarriedItems([carriedInput()], NOW)).toThrow(
      ReceivablePlanFrozenError,
    );
  });
});

describe("ReceivablePlanAggregate — cancelUnpaid / close / freeze / unfreeze", () => {
  it("cancelUnpaid cancels exactly the unsettled items and returns them; paid/waived rows are untouched", () => {
    const active = anchoredPlan()
      .applySettlement(pay(1))
      .applySettlement(waive(2));
    const { plan: resolved, cancelledItems } = active.cancelUnpaid(NOW);

    expect(cancelledItems.map((item) => item.id)).toEqual([3, 4]);
    expect(cancelledItems.every((item) => item.status === "cancelled")).toBe(
      true,
    );

    const byId = new Map(
      resolved.toProps().items.map((item) => [item.id, item]),
    );
    expect(byId.get(1)!.status).toBe("paid");
    expect(byId.get(2)!.status).toBe("waived");
    expect(byId.get(3)!.status).toBe("cancelled");
    expect(byId.get(4)!.status).toBe("cancelled");
    expect(resolved.toProps().completedAt).toEqual(NOW);
  });

  it("close() resolves the plan to closed and is idempotent", () => {
    const closed = anchoredPlan().close(NOW);
    expect(closed.standing).toBe("closed");
    expect(closed.toProps().completedAt).toEqual(NOW);
    expect(closed.close(new Date("2026-08-01T00:00:00.000Z"))).toBe(closed);
  });

  it("freeze() flips to frozen idempotently and never freezes a completed plan", () => {
    const frozen = anchoredPlan().freeze();
    expect(frozen.standing).toBe("frozen");
    expect(frozen.freeze()).toBe(frozen);

    const completed = sequentialPlan([
      { order: 1, label: "Level 1-2", levelFrom: 1, levelTo: 2, fee: 0 },
      { order: 2, label: "Level 3-4", levelFrom: 3, levelTo: 4, fee: 0 },
    ]);
    expect(completed.standing).toBe("completed");
    expect(completed.freeze()).toBe(completed);
  });

  it("unfreeze() re-evaluates a frozen plan and no-ops on non-frozen plans", () => {
    const thawed = sequentialPlan().freeze().unfreeze(NOW);
    expect(thawed.standing).toBe("current");
    expect(thawed.findItemById(1)!.status).toBe("due");

    // unfreeze re-runs evaluate rather than parking blindly on 'current'
    const anchoredThawed = anchoredPlan().freeze().unfreeze(NOW);
    expect(anchoredThawed.standing).toBe("awaiting-initial-payment");

    const untouched = sequentialPlan();
    expect(untouched.unfreeze(NOW)).toBe(untouched);
  });
});

describe("ReceivablePlanAggregate.evaluate — anchored standing matrix", () => {
  it("stays awaiting-initial-payment while the initial payable is unsettled", () => {
    const evaluated = anchoredPlan().evaluate(NOW);
    expect(evaluated.standing).toBe("awaiting-initial-payment");
    expect(evaluated.findItemById(1)!.status).toBe("due");
    expect(evaluated.findItemById(2)!.status).toBe("scheduled");
  });

  it("walks current → grace → on-hold as the first installment ages past due", () => {
    const anchored = anchoredPlan().applySettlement(pay(1)); // installment 2 due 2026-08-05
    expect(anchored.standing).toBe("current");

    const onDueDay = anchored.evaluate(new Date("2026-08-05T00:00:00.000Z"));
    expect(onDueDay.standing).toBe("current");
    expect(onDueDay.findItemById(2)!.status).toBe("due");

    const inGrace = anchored.evaluate(new Date("2026-08-07T00:00:00.000Z"));
    expect(inGrace.standing).toBe("grace");
    expect(inGrace.findItemById(2)!.status).toBe("overdue");
    expect(inGrace.holdReason).toBeNull();

    const onHold = anchored.evaluate(new Date("2026-08-12T00:00:00.000Z"));
    expect(onHold.standing).toBe("on-hold");
    expect(onHold.holdReason).toBe("Installment 2 is overdue by 7 days");
  });

  it("completes once every item is settled", () => {
    let plan = anchoredPlan();
    for (const id of [1, 2, 3, 4]) {
      plan = plan.applySettlement(pay(id));
    }
    expect(plan.standing).toBe("completed");
    expect(plan.toProps().completedAt).toEqual(NOW);
  });

  it("counts cancelled items toward completion", () => {
    const paidFirst = anchoredPlan().applySettlement(pay(1));
    const { plan: resolved } = paidFirst.cancelUnpaid(NOW);
    const evaluated = resolved.evaluate(NOW);
    expect(evaluated.standing).toBe("completed");
  });

  it("never re-evaluates a frozen or closed plan", () => {
    const frozen = anchoredPlan().freeze();
    expect(frozen.evaluate(NOW)).toBe(frozen);
    const closed = anchoredPlan().close(NOW);
    expect(closed.evaluate(NOW)).toBe(closed);
  });
});

describe("ReceivablePlanAggregate.evaluate — sequential standing matrix", () => {
  it("stays current until the last item settles, then completes", () => {
    const first = sequentialPlan().applySettlement(pay(1));
    expect(first.standing).toBe("current");

    const second = first.applySettlement(pay(2));
    expect(second.standing).toBe("current");
    expect(second.toProps().completedAt).toBeNull();

    const third = second.applySettlement(pay(3));
    expect(third.standing).toBe("completed");
    expect(third.toProps().completedAt).toEqual(NOW);
  });
});

describe("ReceivablePlanAggregate.rescheduleItemDueAt", () => {
  const NEW_DUE = new Date("2026-08-01T00:00:00.000Z");

  it("rejects training-fee items — sequential plans carry no due dates", () => {
    const seq = sequentialPlan();
    expect(() => seq.rescheduleItemDueAt(1, NEW_DUE, NOW)).toThrow(
      InvalidReceivablePlanStateError,
    );
    expect(() => seq.rescheduleItemDueAt(1, NEW_DUE, NOW)).toThrow(
      "Training-fee items are sequential and carry no due dates",
    );
  });

  it("rejects frozen plans", () => {
    const frozen = anchoredPlan().freeze();
    expect(() => frozen.rescheduleItemDueAt(2, NEW_DUE, NOW)).toThrow(
      ReceivablePlanFrozenError,
    );
  });

  it("throws for an unknown item", () => {
    expect(() => anchoredPlan().rescheduleItemDueAt(99, NEW_DUE, NOW)).toThrow(
      ReceivableItemNotFoundError,
    );
  });

  it("re-dates an anchored installment and immediately re-evaluates the standing", () => {
    const anchored = anchoredPlan().applySettlement(pay(1)); // installment 2 due 2026-08-05
    const rescheduled = anchored.rescheduleItemDueAt(
      2,
      new Date("2026-07-05T00:00:00.000Z"), // 5 days before NOW → past threshold of 3
      NOW,
    );

    const item = rescheduled.toProps().items.find((row) => row.id === 2)!;
    expect(iso(item.dueAt)).toBe("2026-07-05T00:00:00.000Z");
    expect(item.status).toBe("overdue");
    expect(rescheduled.standing).toBe("on-hold");
    expect(rescheduled.holdReason).toBe("Installment 2 is overdue by 5 days");
  });
});
