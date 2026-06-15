import { OrderPricingService } from "@order-management/application/services/order-pricing.service";

/**
 * Regression test for the kit-cost GST bug: kit cost must never be inflated
 * by 18%, regardless of `gstMaterialCost` / `gstRoyalty` flag combinations.
 * Royalty and material cost still attract GST when their respective flag is
 * `false`.
 */
function buildService(overrides: {
  royalty?: number;
  materialCost?: number;
  kitCost?: number;
  gstRoyalty?: boolean | null;
  gstMaterialCost?: boolean | null;
}) {
  const terms = {
    id: 1,
    royalty: overrides.royalty ?? 100,
    materialCost: overrides.materialCost ?? 200,
    kitCost: overrides.kitCost ?? 500,
    gstRoyalty: overrides.gstRoyalty ?? true,
    gstMaterialCost: overrides.gstMaterialCost ?? true,
  };

  const franchiseNetwork: any = {
    getInvoiceTermsForFranchiseProgram: jest.fn().mockResolvedValue(terms),
  };
  const levels: any = {
    findByIds: jest.fn().mockResolvedValue([
      { id: 10, name: "Level 1", displayOrder: 1, durationInMonths: 1 },
    ]),
    findByStreamProgramDisplayOrder: jest.fn().mockResolvedValue({
      id: 10,
      name: "Level 1",
      streamId: 50,
      programId: 7,
      displayOrder: 1,
      durationInMonths: 1,
    }),
  };
  const students: any = {
    findByIds: jest
      .fn()
      .mockResolvedValue([
        { id: 100, name: "Stu A", franchiseId: "F-1", levelId: 10, programId: 7 },
      ]),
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
    findActiveProgramKitsWithItem: jest.fn().mockResolvedValue([]),
    findByProgramIdsActive: jest.fn().mockResolvedValue([]),
  };
  const franchiseProgramKits: any = {
    findByFranchiseAndProgramKitIds: jest.fn().mockResolvedValue([]),
  };
  const inventoryItems: any = { findActiveByIds: jest.fn(), findByIds: jest.fn() };
  const streams: any = {
    findByIds: jest.fn().mockResolvedValue([
      { id: 50, name: "Stream A", programId: 7 },
    ]),
  };

  return new OrderPricingService(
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
}

describe("OrderPricingService — kit cost is GST-exempt", () => {
  it("previewForStudents: kit cost stays at net even when gstMaterialCost=false (regression)", async () => {
    const svc = buildService({
      royalty: 0, // isolate kit cost
      materialCost: 0,
      kitCost: 500,
      gstRoyalty: true,
      gstMaterialCost: false,
    });
    const result = await svc.previewForStudents([100], "F-1");
    const student = result.students[0];
    // Kit cost MUST stay at 500 — no 18% surcharge.
    expect(student.kitCost).toBe(500);
    expect(student.kitCostGst).toBe(0);
    // Royalty and material are 0 in this scenario.
    expect(student.royalty).toBe(0);
    expect(student.materialCost).toBe(0);
    expect(student.totalPrice).toBe(500);
  });

  it("previewForStudents: kit cost stays at net when both flags are false", async () => {
    const svc = buildService({
      royalty: 0,
      materialCost: 0,
      kitCost: 500,
      gstRoyalty: false,
      gstMaterialCost: false,
    });
    const result = await svc.previewForStudents([100], "F-1");
    expect(result.students[0].kitCost).toBe(500);
    expect(result.students[0].kitCostGst).toBe(0);
  });

  it("previewForStudents: royalty IS multiplied by 1.18 when gstRoyalty=false", async () => {
    const svc = buildService({
      royalty: 100,
      materialCost: 0,
      kitCost: 0,
      gstRoyalty: false,
      gstMaterialCost: true,
    });
    const result = await svc.previewForStudents([100], "F-1");
    const student = result.students[0];
    expect(student.royalty).toBe(118);
    expect(student.royaltyGst).toBe(18);
  });

  it("previewForStudents: material cost IS multiplied by 1.18 when gstMaterialCost=false", async () => {
    const svc = buildService({
      royalty: 0,
      materialCost: 200,
      kitCost: 0,
      gstRoyalty: true,
      gstMaterialCost: false,
    });
    const result = await svc.previewForStudents([100], "F-1");
    const student = result.students[0];
    expect(student.materialCost).toBe(236);
    expect(student.materialCostGst).toBe(36);
  });

  it("subtotal + gst === totalAmount in previewUnified", async () => {
    const svc = buildService({
      royalty: 100,
      materialCost: 200,
      kitCost: 500,
      gstRoyalty: false,
      gstMaterialCost: false,
    });
    const result = await svc.previewUnified({ studentIds: [100] }, "F-1");
    // royalty: 100 + 18 = 118; material: 200 + 36 = 236; kit: 500 (no GST).
    // total = 854; gst = 54; subtotal = 800.
    expect(result.totalAmount).toBeCloseTo(854, 2);
    expect(result.gstAmount).toBeCloseTo(54, 2);
    expect(result.subtotalAmount).toBeCloseTo(800, 2);
    expect(result.isGstInclusive).toBe(false);
  });
});
