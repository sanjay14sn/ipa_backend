import { CreateOrderService } from "@order-management/application/services/create-order.service";

/**
 * Regression test for the t-shirt double-count in the starting-kit order flow.
 *
 * T-shirts are modelled as program-kit items, but they are chosen via the
 * t-shirt dropdown (the per-row `tshirtItemId`). They must therefore NOT also be
 * emitted as general kit order lines — otherwise a created order contains every
 * t-shirt size plus a doubled copy of the selected size.
 *
 * `_buildStartingKitLines` is the persistence-side composition; we drive it
 * directly (it is private — accessed via an `any` cast) with the minimal repo
 * mocks it touches.
 */
function buildService(input: {
  programKits: any[];
  effectiveSelections: Array<{ programKitId: number; quantity: number }>;
  levelTemplates?: any[];
}) {
  const streams: any = {
    findByIds: jest
      .fn()
      .mockResolvedValue([{ id: 50, name: "Elementary", programId: 7 }]),
  };
  const levels: any = {
    findByStreamProgramDisplayOrder: jest.fn().mockResolvedValue({
      id: 10,
      streamId: 50,
      programId: 7,
      displayOrder: 1,
      durationInMonths: 1,
    }),
  };
  const franchiseNetwork: any = {
    getInvoiceTermsForFranchiseProgram: jest.fn().mockResolvedValue({ id: 1 }),
  };
  const levelTemplates: any = {
    findByLevelIds: jest.fn().mockResolvedValue(input.levelTemplates ?? []),
  };
  const programKits: any = {
    // Pre-fix path used `findByProgramIdsActive`; post-fix uses the *WithItem
    // variant so `category` is available. Mock both so the test exercises the
    // bug before the fix and the fix after.
    findByProgramIdsActive: jest.fn().mockResolvedValue(input.programKits),
    findActiveProgramKitsWithItem: jest
      .fn()
      .mockResolvedValue(input.programKits),
  };
  const franchiseProgramKits: any = {
    findEffectiveSelections: jest
      .fn()
      .mockResolvedValue(input.effectiveSelections),
  };

  // Constructor arg order mirrors create-order.franchise-kit.spec.ts.
  const service = new CreateOrderService(
    {} as any, // orders
    {} as any, // orderLines
    {} as any, // pricing
    {} as any, // outbox
    {} as any, // students
    {} as any, // progressions
    levelTemplates as any,
    programKits as any,
    franchiseProgramKits as any,
    {} as any, // payments
    {} as any, // ciInstructors
    {} as any, // ciTrainings
    {} as any, // ciLevelTemplates
    streams as any,
    levels as any,
    franchiseNetwork as any,
    {} as any, // franchiseKit
    {} as any, // franchiseReads
    {} as any, // agreements
    { run: async (fn: any) => fn({}) } as any, // transactions
  );
  return service;
}

const PROGRAM_KITS = [
  { id: 1, programId: 7, inventoryItemId: 101, defaultQuantity: 1, inventoryItem: { name: "STUDENT ABACUS", category: "Equipment" } },
  { id: 4, programId: 7, inventoryItemId: 104, defaultQuantity: 1, inventoryItem: { name: "T SHIRT SMALL", category: "T-Shirts" } },
  { id: 5, programId: 7, inventoryItemId: 105, defaultQuantity: 1, inventoryItem: { name: "T SHIRT XXL", category: "T-Shirts" } },
];

describe("CreateOrderService._buildStartingKitLines — t-shirts only via dropdown", () => {
  it("excludes non-selected t-shirts and does not double-count the selected one", async () => {
    const service = buildService({
      programKits: PROGRAM_KITS,
      effectiveSelections: [
        { programKitId: 1, quantity: 1 },
        { programKitId: 4, quantity: 1 },
        { programKitId: 5, quantity: 1 },
      ],
    });

    const { lines } = await (service as any)._buildStartingKitLines(
      [{ streamId: 50, tshirtItemId: 104, quantity: 1 }],
      "F-1",
    );

    const qtyByItem: Record<number, number> = Object.fromEntries(
      lines.map((l: any) => [l.inventoryItemId, l.quantity]),
    );

    // Non-t-shirt kit item is a normal line.
    expect(qtyByItem[101]).toBe(1);
    // The selected t-shirt is present exactly once (the dropdown selection),
    // NOT doubled by also being a general kit item.
    expect(qtyByItem[104]).toBe(1);
    // The non-selected t-shirt size is not ordered at all.
    expect(qtyByItem[105]).toBeUndefined();
  });

  it("still rejects a t-shirt selection that is not an agreement-configured kit", async () => {
    const service = buildService({
      programKits: PROGRAM_KITS,
      // Only ABACUS is configured — the t-shirt (104) is not.
      effectiveSelections: [{ programKitId: 1, quantity: 1 }],
    });

    await expect(
      (service as any)._buildStartingKitLines(
        [{ streamId: 50, tshirtItemId: 104, quantity: 1 }],
        "F-1",
      ),
    ).rejects.toThrow(/not configured for this agreement/i);
  });
});
