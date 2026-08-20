import { DatabaseError } from '@sequelize/core';
import { CiFranchiseAdminService } from '../../src/modules/course-instructor/application/services/ci-franchise-admin.service';

// Super-admin hard delete of a CI: refused while ANY agreement row names the
// instructor (RESTRICT FK = permanent financial history); otherwise membership
// rows and the CI row go in one transaction, with sessions and the photo blob
// cleaned up best-effort after commit.
describe('CiFranchiseAdminService.deleteInstructor', () => {
  beforeEach(() => jest.clearAllMocks());

  const superAdmin = { sub: 1, adminRole: 'super' } as any;

  function makeService(overrides: { ci?: unknown } = {}) {
    const ciRepo = {
      findById: jest
        .fn()
        .mockResolvedValue(
          'ci' in overrides
            ? overrides.ci
            : {
                id: 7,
                franchiseId: 'F1',
                instructorCode: 'CI-7',
                name: 'Meera',
                photoPath: 'profile-photos/course-instructors/7-a.png',
              },
        ),
      destroy: jest.fn().mockResolvedValue(1),
    };
    const membershipRepo = {
      deleteAllForInstructor: jest.fn().mockResolvedValue(1),
    };
    const franchiseReads = { findById: jest.fn() };
    const contracting = {};
    const agreements = {
      countAgreementsTouchingInstructor: jest.fn().mockResolvedValue(0),
    };
    const ciAgreementViews = {};
    const txn = { id: 'TXN' };
    const transactions = { run: jest.fn(async (fn: any) => fn(txn)) };
    const outbox = { publish: jest.fn() };
    const sessions = { revokeAllFor: jest.fn().mockResolvedValue(undefined) };
    const photoStorage = { deletePhoto: jest.fn() };
    const service = new CiFranchiseAdminService(
      ciRepo as any,
      membershipRepo as any,
      franchiseReads as any,
      contracting as any,
      agreements as any,
      ciAgreementViews as any,
      transactions as any,
      outbox as any,
      sessions as any,
      photoStorage as any,
    );
    return {
      service,
      ciRepo,
      membershipRepo,
      franchiseReads,
      agreements,
      sessions,
      photoStorage,
      txn,
    };
  }

  it('refuses while any agreement row names the instructor', async () => {
    const { service, agreements, ciRepo } = makeService();
    agreements.countAgreementsTouchingInstructor.mockResolvedValue(2);
    await expect(service.deleteInstructor(7, superAdmin)).rejects.toThrow(
      /has 2 agreements on record/,
    );
    expect(ciRepo.destroy).not.toHaveBeenCalled();
  });

  it('deletes membership rows and the CI in one transaction, then revokes sessions and drops the photo', async () => {
    const { service, ciRepo, membershipRepo, sessions, photoStorage, txn } =
      makeService();
    const out = await service.deleteInstructor(7, superAdmin);
    expect(membershipRepo.deleteAllForInstructor).toHaveBeenCalledWith(7, txn);
    expect(ciRepo.destroy).toHaveBeenCalledWith({ id: 7 }, { transaction: txn });
    expect(sessions.revokeAllFor).toHaveBeenCalledWith('ci:7');
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(
      'profile-photos/course-instructors/7-a.png',
    );
    expect(out).toEqual({ message: 'Course instructor deleted' });
  });

  it('a failed session revoke never fails the already-committed delete', async () => {
    const { service, sessions } = makeService();
    sessions.revokeAllFor.mockRejectedValue(new Error('redis down'));
    await expect(service.deleteInstructor(7, superAdmin)).resolves.toEqual({
      message: 'Course instructor deleted',
    });
  });

  it('staff admins outside the handler franchise are refused', async () => {
    const { service, franchiseReads, ciRepo } = makeService();
    franchiseReads.findById.mockResolvedValue({ assignedAdminId: 99 });
    await expect(
      service.deleteInstructor(7, { sub: 1, adminRole: 'staff' } as any),
    ).rejects.toThrow(/permission/i);
    expect(ciRepo.destroy).not.toHaveBeenCalled();
  });

  it('maps a RESTRICT violation (PG 18 SQLSTATE 23001) to a friendly conflict', async () => {
    const { service, ciRepo, photoStorage } = makeService();
    const pgErr = Object.assign(new Error('restrict violation'), {
      code: '23001',
    });
    ciRepo.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteInstructor(7, superAdmin)).rejects.toThrow(
      /still referenced by other records/,
    );
    expect(photoStorage.deletePhoto).not.toHaveBeenCalled();
  });
});
