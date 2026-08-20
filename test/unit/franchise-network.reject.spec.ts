import { FranchiseNetworkService } from "@franchise-network/application/services/franchise-network.service";
import { FranchiseStatus } from "@shared/enums/domain.enums";

const FRANCHISE_ID = "FR-9";

function makeDeps(status: FranchiseStatus = FranchiseStatus.Pending) {
  const txn = { id: "txn-reject" };
  const franchiseRepo = {
    findByIdForUpdate: jest.fn().mockResolvedValue({
      id: FRANCHISE_ID,
      status,
      franchiseeId: 11,
    }),
    update: jest.fn().mockResolvedValue([1]),
    findById: jest.fn().mockResolvedValue({
      id: FRANCHISE_ID,
      status: FranchiseStatus.Rejected,
    }),
  };
  const franchiseeRepo = {
    findById: jest.fn().mockResolvedValue({
      id: 11,
      name: "Owner",
      email: "owner@x.com",
    }),
  };
  const franchiseEmitter = {
    emitFranchiseRejected: jest.fn().mockResolvedValue(undefined),
  };
  const transactionService = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  return { txn, franchiseRepo, franchiseeRepo, franchiseEmitter, transactionService };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new FranchiseNetworkService(
    d.franchiseRepo as any,
    {} as any, // agreements
    {} as any, // contractingReads
    d.franchiseeRepo as any,
    {} as any, // programReadRepo
    d.franchiseEmitter as any,
    d.transactionService as any,
    {} as any, // domainEvents
    {} as any, // receivables
    {} as any, // studentReads
    {} as any, // ciReads
    {} as any, // orderReads
    {} as any, // programRequests
    {} as any, // sessions
    {} as any, // photoStorage
  );
}

describe("FranchiseNetworkService.rejectFranchise (merged use case)", () => {
  it("locks the row, flips to Rejected, and emits FRANCHISE_REJECTED inside the SAME transaction", async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.rejectFranchise(FRANCHISE_ID, 5, "  bad fit  ");

    expect(deps.franchiseRepo.findByIdForUpdate).toHaveBeenCalledWith(
      FRANCHISE_ID,
      deps.txn,
    );
    const [where, patch, options] = deps.franchiseRepo.update.mock.calls[0];
    expect(where).toEqual({ id: FRANCHISE_ID });
    expect(patch).toMatchObject({
      status: FranchiseStatus.Rejected,
      rejectedBy: 5,
      rejectionReason: "bad fit",
    });
    expect(options).toEqual({ transaction: deps.txn });

    expect(deps.franchiseEmitter.emitFranchiseRejected).toHaveBeenCalledTimes(1);
    const [event, t] = deps.franchiseEmitter.emitFranchiseRejected.mock.calls[0];
    expect(t).toBe(deps.txn);
    expect(event).toMatchObject({
      franchiseId: FRANCHISE_ID,
      franchiseeId: 11,
      franchiseeEmail: "owner@x.com",
      rejectionReason: "bad fit",
    });
  });

  it("the entity guard blocks rejecting a non-Pending franchise (no write, no event)", async () => {
    const deps = makeDeps(FranchiseStatus.Approved);
    const service = makeService(deps);

    await expect(
      service.rejectFranchise(FRANCHISE_ID, 5, "nope"),
    ).rejects.toThrow(/reject/i);
    expect(deps.franchiseRepo.update).not.toHaveBeenCalled();
    expect(deps.franchiseEmitter.emitFranchiseRejected).not.toHaveBeenCalled();
  });

  it("missing franchise aborts before any write", async () => {
    const deps = makeDeps();
    deps.franchiseRepo.findByIdForUpdate.mockResolvedValue(null);
    const service = makeService(deps);

    await expect(
      service.rejectFranchise(FRANCHISE_ID, 5, "x"),
    ).rejects.toMatchObject({ code: "FRANCHISE_NOT_FOUND" });
    expect(deps.franchiseRepo.update).not.toHaveBeenCalled();
  });
});
