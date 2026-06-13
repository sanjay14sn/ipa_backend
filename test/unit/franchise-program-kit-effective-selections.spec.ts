import { FranchiseProgramKitRepository } from "@inventory-management/infrastructure/repositories/franchise-program-kit.repository";

/**
 * Unit test for the agreement-override resolution rule. When an agreement has
 * its own explicit selection those rows win; only an unconfigured agreement
 * (or no agreement) falls back to the seeded `agreementId: null` default set.
 */
describe("FranchiseProgramKitRepository.findEffectiveSelections", () => {
  let repo: FranchiseProgramKitRepository;

  beforeEach(() => {
    repo = new FranchiseProgramKitRepository({} as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns only the agreement rows when the agreement has its own selection", async () => {
    const spy = jest
      .spyOn(repo, "findFranchiseSelections")
      .mockImplementation(
        async (_f, _ids, agreementId) =>
          (agreementId === 5
            ? [{ programKitId: 1, quantity: 1 }]
            : [
                { programKitId: 1, quantity: 1 },
                { programKitId: 2, quantity: 1 },
              ]) as any,
      );

    const rows = await repo.findEffectiveSelections("F-1", [1, 2], 5);

    expect(rows.map((r) => r.programKitId)).toEqual([1]);
    // The seeded null-default set must NOT be consulted once the agreement has rows.
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("F-1", [1, 2], 5, undefined);
  });

  it("falls back to the null-default set when the agreement has no rows", async () => {
    const spy = jest
      .spyOn(repo, "findFranchiseSelections")
      .mockImplementation(
        async (_f, _ids, agreementId) =>
          (agreementId === 5
            ? []
            : [
                { programKitId: 1, quantity: 1 },
                { programKitId: 2, quantity: 1 },
              ]) as any,
      );

    const rows = await repo.findEffectiveSelections("F-1", [1, 2], 5);

    expect(rows.map((r) => r.programKitId)).toEqual([1, 2]);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenLastCalledWith("F-1", [1, 2], null, undefined);
  });

  it("queries only the null-default set when there is no agreement", async () => {
    const spy = jest
      .spyOn(repo, "findFranchiseSelections")
      .mockResolvedValue([{ programKitId: 3, quantity: 1 }] as any);

    const rows = await repo.findEffectiveSelections("F-1", [1, 2], null);

    expect(rows.map((r) => r.programKitId)).toEqual([3]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("F-1", [1, 2], null, undefined);
  });

  it("returns [] without querying when there are no program kit ids", async () => {
    const spy = jest.spyOn(repo, "findFranchiseSelections");
    const rows = await repo.findEffectiveSelections("F-1", [], 5);
    expect(rows).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });
});
