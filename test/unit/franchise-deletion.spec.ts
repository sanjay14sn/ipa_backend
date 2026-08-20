import { DatabaseError } from '@sequelize/core';
import { FranchiseNetworkService } from '../../src/modules/franchise-network/application/services/franchise-network.service';

// Super-admin hard delete of a franchise: refused while students, course
// instructors (or their tenure history), issued agreements or orders exist;
// otherwise drafts + program requests + the franchise go in one transaction,
// and the owner's login goes with their last franchise.
describe('FranchiseNetworkService.deleteFranchise', () => {
  beforeEach(() => jest.clearAllMocks());

  function makeService(counts: Partial<{
    students: number;
    ciTotal: number;
    memberships: number;
    agreements: number;
    orders: number;
  }> = {}) {
    const franchiseRepo = {
      findById: jest
        .fn()
        .mockResolvedValue({ id: 'FR-1', name: 'Alpha', franchiseeId: 12 }),
      destroy: jest.fn().mockResolvedValue(1),
      findAllForFranchisee: jest.fn().mockResolvedValue([{ id: 'FR-1' }]),
    };
    const agreements = {
      countNonDraftAgreementsForFranchise: jest
        .fn()
        .mockResolvedValue(counts.agreements ?? 0),
      deleteDraftAgreementsForFranchise: jest.fn().mockResolvedValue(1),
    };
    const contractingReads = {};
    const franchiseeRepo = {
      findById: jest.fn().mockResolvedValue({
        id: 12,
        photoPath: 'profile-photos/franchisees/12-a.png',
      }),
      destroy: jest.fn().mockResolvedValue(1),
    };
    const studentReads = {
      countStudentsForFranchise: jest
        .fn()
        .mockResolvedValue(counts.students ?? 0),
    };
    const ciReads = {
      getCounts: jest
        .fn()
        .mockResolvedValue({ ciTotal: counts.ciTotal ?? 0, ciPending: 0 }),
      countMembershipRowsForFranchise: jest
        .fn()
        .mockResolvedValue(counts.memberships ?? 0),
    };
    const orderReads = {
      countForFranchise: jest.fn().mockResolvedValue(counts.orders ?? 0),
    };
    const programRequests = {
      deleteAllForFranchise: jest.fn().mockResolvedValue(0),
    };
    const txn = { id: 'TXN' };
    const transactionService = { run: jest.fn(async (fn: any) => fn(txn)) };
    const sessions = { revokeAllFor: jest.fn().mockResolvedValue(undefined) };
    const photoStorage = { deletePhoto: jest.fn() };
    const service = new FranchiseNetworkService(
      franchiseRepo as any,
      agreements as any,
      contractingReads as any,
      franchiseeRepo as any,
      {} as any, // programReadRepo
      {} as any, // franchiseEmitter
      transactionService as any,
      {} as any, // domainEvents
      {} as any, // receivables
      studentReads as any,
      ciReads as any,
      orderReads as any,
      programRequests as any,
      sessions as any,
      photoStorage as any,
    );
    return {
      service,
      franchiseRepo,
      agreements,
      franchiseeRepo,
      programRequests,
      sessions,
      photoStorage,
      txn,
    };
  }

  it('404s on an unknown franchise', async () => {
    const { service, franchiseRepo } = makeService();
    franchiseRepo.findById.mockResolvedValue(null);
    await expect(service.deleteFranchise('nope')).rejects.toThrow(/not find/i);
    expect(franchiseRepo.destroy).not.toHaveBeenCalled();
  });

  it('refuses while students / CIs / issued agreements / orders exist, naming each', async () => {
    const { service, franchiseRepo } = makeService({
      students: 3,
      ciTotal: 1,
      agreements: 2,
      orders: 4,
    });
    await expect(service.deleteFranchise('FR-1')).rejects.toThrow(
      /3 students, 1 course instructor, 2 issued agreements, 4 orders/,
    );
    expect(franchiseRepo.destroy).not.toHaveBeenCalled();
  });

  it('refuses on tenure history alone (REMOVED membership rows, no current CIs)', async () => {
    const { service } = makeService({ memberships: 2 });
    await expect(service.deleteFranchise('FR-1')).rejects.toThrow(
      /2 course-instructor attachment records/,
    );
  });

  it('deletes drafts, program requests and the franchise, and takes the sole owner login with it', async () => {
    const {
      service,
      franchiseRepo,
      agreements,
      franchiseeRepo,
      programRequests,
      sessions,
      photoStorage,
      txn,
    } = makeService();
    const out = await service.deleteFranchise('FR-1');
    expect(agreements.deleteDraftAgreementsForFranchise).toHaveBeenCalledWith(
      'FR-1',
      txn,
    );
    expect(programRequests.deleteAllForFranchise).toHaveBeenCalledWith(
      'FR-1',
      txn,
    );
    expect(franchiseRepo.destroy).toHaveBeenCalledWith(
      { id: 'FR-1' },
      { transaction: txn },
    );
    expect(franchiseeRepo.destroy).toHaveBeenCalledWith(
      { id: 12 },
      { transaction: txn },
    );
    expect(sessions.revokeAllFor).toHaveBeenCalledWith('franchisee:12');
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(
      'profile-photos/franchisees/12-a.png',
    );
    expect(out).toEqual({ message: 'Franchise deleted', franchiseeRemoved: true });
  });

  it('keeps the owner when they hold other franchises', async () => {
    const { service, franchiseRepo, franchiseeRepo, sessions } = makeService();
    franchiseRepo.findAllForFranchisee.mockResolvedValue([
      { id: 'FR-1' },
      { id: 'FR-2' },
    ]);
    const out = await service.deleteFranchise('FR-1');
    expect(franchiseeRepo.destroy).not.toHaveBeenCalled();
    expect(sessions.revokeAllFor).not.toHaveBeenCalled();
    expect(out).toEqual({
      message: 'Franchise deleted',
      franchiseeRemoved: false,
    });
  });

  it('maps a RESTRICT violation (PG 18 SQLSTATE 23001) to a friendly conflict', async () => {
    const { service, franchiseRepo } = makeService();
    const pgErr = Object.assign(new Error('restrict violation'), {
      code: '23001',
    });
    franchiseRepo.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteFranchise('FR-1')).rejects.toThrow(
      /still referenced by other records/,
    );
  });
});
