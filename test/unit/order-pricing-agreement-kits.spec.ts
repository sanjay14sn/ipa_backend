import { OrderPricingService } from "@order-management/application/services/order-pricing.service";

/**
 * Regression test: order previews must include ONLY the program-kit items that
 * the franchise's agreement is configured with (via findEffectiveSelections),
 * not every active program kit. Reproduces the bug where unconfigured items
 * (PENCIL / a t-shirt) leaked into the kit through the old null-agreement
 * fallback.
 */
function buildService(
  effectiveSelections: Array<{ programKitId: number; quantity: number }>,
  opts: { programKits?: any[]; tshirtRows?: Array<{ id: number; name: string }> } = {},
) {
  const terms = {
    id: 1,
    royalty: 0,
    materialCost: 0,
    kitCost: 0,
    gstRoyalty: true,
    gstMaterialCost: true,
  };

  // Three active program kits for program 7; the agreement only configures a subset.
  const PROGRAM_KITS = opts.programKits ?? [
    { id: 1, programId: 7, inventoryItemId: 101, defaultQuantity: 1, inventoryItem: { name: "STUDENT ABACUS" } },
    { id: 2, programId: 7, inventoryItemId: 102, defaultQuantity: 1, inventoryItem: { name: "STUDENT BAG" } },
    { id: 3, programId: 7, inventoryItemId: 103, defaultQuantity: 1, inventoryItem: { name: "PENCIL" } },
  ];

  const franchiseNetwork: any = {
    getInvoiceTermsForFranchiseProgram: jest.fn().mockResolvedValue(terms),
  };
  const levels: any = {
    findByIds: jest
      .fn()
      .mockResolvedValue([{ id: 10, name: "Level 1", code: "L1", displayOrder: 1, durationInMonths: 1 }]),
    findByStreamProgramDisplayOrder: jest
      .fn()
      .mockResolvedValue({ id: 10, name: "Level 1", streamId: 50, programId: 7, displayOrder: 1, durationInMonths: 1 }),
  };
  const students: any = {
    findByIds: jest
      .fn()
      .mockResolvedValue([{ id: 100, name: "Stu A", franchiseId: "F-1", levelId: 10, programId: 7 }]),
  };
  const instructors: any = { findByIds: jest.fn() };
  const ciTrainings: any = { findActiveByInstructorIds: jest.fn() };
  const ciLevelTemplates: any = { findByTrainingLevelIds: jest.fn() };
  const levelTemplates: any = {
    findByLevelIdsWithItem: jest.fn().mockResolvedValue([]),
    findByLevelIds: jest.fn().mockResolvedValue([]),
    findByInventoryItemIds: jest.fn().mockResolvedValue([]),
  };
  const programKits: any = {
    findActiveProgramKitsWithItem: jest.fn().mockResolvedValue(PROGRAM_KITS),
    findByProgramIdsActive: jest.fn().mockResolvedValue(PROGRAM_KITS),
  };
  const franchiseProgramKits: any = {
    findEffectiveSelections: jest.fn().mockResolvedValue(effectiveSelections),
  };
  const inventoryItems: any = {
    findActiveByIds: jest.fn(),
    findByIds: jest.fn().mockResolvedValue(opts.tshirtRows ?? []),
  };
  const streams: any = {
    findByIds: jest.fn().mockResolvedValue([{ id: 50, name: "Elementary", programId: 7 }]),
  };

  const service = new OrderPricingService(
    franchiseNetwork,
    levels,
    students,
    instructors,
    ciTrainings,
    ciLevelTemplates,
    levelTemplates,
    programKits,
    franchiseProgramKits,
    inventoryItems,
    streams,
    { getFranchiseKitLines: async () => [] } as any,
    { getMainAgreementForFranchise: async () => null } as any,
  );
  return { service, franchiseProgramKits };
}

describe("OrderPricingService — kit items are agreement-scoped", () => {
  it("previewForStudents: only the agreement-configured program kits become KIT lines", async () => {
    // Agreement configured STUDENT ABACUS (kit 1) + STUDENT BAG (kit 2); PENCIL (kit 3) is excluded.
    const { service, franchiseProgramKits } = buildService([
      { programKitId: 1, quantity: 1 },
      { programKitId: 2, quantity: 1 },
    ]);

    const result = await service.previewForStudents([100], "F-1");

    const kitItemIds = result.lines
      .filter((l: any) => l.itemType === "KIT")
      .map((l: any) => l.inventoryItemId)
      .sort();
    expect(kitItemIds).toEqual([101, 102]);
    expect(kitItemIds).not.toContain(103); // PENCIL must not leak in

    // Resolution is per-program with the resolved agreementId.
    expect(franchiseProgramKits.findEffectiveSelections).toHaveBeenCalledWith("F-1", [1, 2, 3], 1);
  });

  it("previewUnified (starting kit): startingKitGroups.items reflect only the configured kits", async () => {
    const { service } = buildService([
      { programKitId: 1, quantity: 2 },
      { programKitId: 2, quantity: 1 },
    ]);

    const result = await service.previewUnified(
      { startingKitItems: [{ streamId: 50, tshirtItemId: null, quantity: 1 }] },
      "F-1",
    );

    const names = result.startingKitGroups[0].items.map((i: any) => i.name).sort();
    expect(names).toEqual(["STUDENT ABACUS", "STUDENT BAG"]);
    expect(names).not.toContain("PENCIL");

    // Quantity from the configured selection (2) is honoured.
    const abacus = result.startingKitGroups[0].items.find((i: any) => i.name === "STUDENT ABACUS");
    expect(abacus.quantity).toBe(2);
  });

  it("previewUnified (starting kit): t-shirts are excluded from items and surfaced only via tshirtBreakdown", async () => {
    // The agreement configures STUDENT ABACUS and a T SHIRT SMALL (a T-Shirts-category
    // program kit). T-shirts are picked via the dropdown, so they must NOT also appear
    // as a general kit item — that was the double-count bug.
    const TSHIRT_KITS = [
      { id: 1, programId: 7, inventoryItemId: 101, defaultQuantity: 1, inventoryItem: { name: "STUDENT ABACUS", category: "Equipment" } },
      { id: 4, programId: 7, inventoryItemId: 104, defaultQuantity: 1, inventoryItem: { name: "T SHIRT SMALL", category: "T-Shirts" } },
    ];
    const { service } = buildService(
      [
        { programKitId: 1, quantity: 1 },
        { programKitId: 4, quantity: 1 },
      ],
      { programKits: TSHIRT_KITS, tshirtRows: [{ id: 104, name: "T SHIRT SMALL" }] },
    );

    const result = await service.previewUnified(
      { startingKitItems: [{ streamId: 50, tshirtItemId: 104, quantity: 1 }] },
      "F-1",
    );

    const group = result.startingKitGroups[0];
    const names = group.items.map((i: any) => i.name);
    expect(names).toContain("STUDENT ABACUS");
    expect(names).not.toContain("T SHIRT SMALL"); // t-shirt must not be a general item

    // The selected t-shirt is still surfaced — once — via the dropdown breakdown.
    expect(group.tshirtBreakdown).toEqual([
      { tshirtItemId: 104, tshirtName: "T SHIRT SMALL", quantity: 1 },
    ]);
  });
});
