import { StudentEnrollmentService } from "@students/application/services/student-enrollment.service";

const FRANCHISE_ID = "FR-001";
const PROGRAM_ID = 7;

function makeService(overrides: {
  activeAgreement?: { id: number } | null;
  statuses?: Map<number, string>;
  listRows?: any[];
}) {
  const repo = {
    create: jest.fn(async (data: any) => ({ id: 501, ...data })),
    listForAdmin: jest.fn(async () => ({
      rows: overrides.listRows ?? [],
      total: overrides.listRows?.length ?? 0,
      page: 1,
      limit: 20,
    })),
  };
  const franchises = {
    findById: jest.fn(async () => ({
      id: FRANCHISE_ID,
      franchiseRoll: 12,
    })),
  };
  const agreements = {
    getCurrentActiveAgreementForProgram: jest.fn(
      async () => overrides.activeAgreement ?? null,
    ),
    getAgreementStatusesByIds: jest.fn(
      async () => overrides.statuses ?? new Map<number, string>(),
    ),
  };
  const catalog = {
    findProgramById: jest.fn(async () => ({ id: PROGRAM_ID, code: "ABA" })),
  };
  const counters = { allocate: jest.fn(async () => 3) };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn({})),
  };
  const progression = { createForLevel: jest.fn() };

  const service = new StudentEnrollmentService(
    repo as any,
    progression as any,
    franchises as any,
    {} as any, // levels
    {} as any, // streamTransitions
    agreements as any,
    catalog as any,
    counters as any,
    transactions as any,
    { listVisibleFranchiseIdsForAdmin: async () => null } as any,
  );
  return { service, repo, agreements };
}

const dto = {
  programId: PROGRAM_ID,
  levelId: 2,
  name: "Student One",
  sex: "F",
  dateOfBirth: "2015-01-01",
  existing: false,
  idIssued: "Not Requested",
} as any;

describe("StudentEnrollmentService — agreement gate", () => {
  it("rejects enrolment when the scope has no current ACTIVE agreement", async () => {
    const { service, repo, agreements } = makeService({ activeAgreement: null });

    await expect(service.enroll(9, FRANCHISE_ID, dto)).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    expect(agreements.getCurrentActiveAgreementForProgram).toHaveBeenCalledWith(
      FRANCHISE_ID,
      PROGRAM_ID,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("stamps enrolledAgreementId from the resolved ACTIVE agreement", async () => {
    const { service, repo } = makeService({ activeAgreement: { id: 321 } });

    await service.enroll(9, FRANCHISE_ID, dto);

    expect(repo.create).toHaveBeenCalledTimes(1);
    const [data] = repo.create.mock.calls[0];
    expect(data.enrolledAgreementId).toBe(321);
    expect(data.franchiseId).toBe(FRANCHISE_ID);
    expect(data.programId).toBe(PROGRAM_ID);
  });
});

describe("StudentEnrollmentService — admin list agreement enrichment", () => {
  it("resolves agreementStatus per row via one batched status lookup", async () => {
    const rows = [
      { id: 1, enrolledAgreementId: 100, name: "A" },
      { id: 2, enrolledAgreementId: 200, name: "B" },
      { id: 3, enrolledAgreementId: null, name: "orphan" },
    ];
    const { service, agreements } = makeService({
      listRows: rows,
      statuses: new Map([
        [100, "ACTIVE"],
        [200, "EXPIRED"],
      ]),
    });

    const page = await service.listForAdmin({});

    expect(agreements.getAgreementStatusesByIds).toHaveBeenCalledTimes(1);
    expect(agreements.getAgreementStatusesByIds).toHaveBeenCalledWith([100, 200]);
    expect(page.rows[0]).toMatchObject({ id: 1, agreementStatus: "ACTIVE" });
    expect(page.rows[1]).toMatchObject({ id: 2, agreementStatus: "EXPIRED" });
    expect(page.rows[2]).toMatchObject({ id: 3, agreementStatus: null });
  });

  it("skips the status lookup entirely when no row has an agreement", async () => {
    const { service, agreements } = makeService({
      listRows: [{ id: 3, enrolledAgreementId: null }],
    });

    const page = await service.listForAdmin({});

    expect(agreements.getAgreementStatusesByIds).not.toHaveBeenCalled();
    expect(page.rows[0].agreementStatus).toBeNull();
  });
});
