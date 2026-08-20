import { CiFranchiseAdminService } from '@course-instructor/application/services/ci-franchise-admin.service';
import { CiStatus } from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

/**
 * Multi-franchise CI orchestration (docs/ci-multi-franchise/01-design.md):
 * attach issues a per-(CI, franchise) agreement through the full sign flow;
 * detach voids-then-removes (handler forbidden); transfer runs three
 * idempotent stages — ensure target agreement, void old handler agreement
 * WITH CARRY (successorAgreementId), flip the handler pointer.
 */
describe('CiFranchiseAdminService', () => {
  const SUPER = { sub: 9, adminRole: 'super' } as any;
  const HANDLER_FR = 'FR-A';
  const TARGET_FR = 'FR-B';

  function makeDeps(overrides: Record<string, any> = {}) {
    const ci = {
      id: 1,
      instructorCode: 'AB/MH/0001',
      name: 'Asha',
      programId: 7,
      franchiseId: HANDLER_FR,
      status: CiStatus.Approved,
      ...overrides.ci,
    };
    const txn = { afterCommit: (cb: () => void) => cb() };
    const deps = {
      ciRepo: {
        findById: jest.fn().mockResolvedValue(ci),
        update: jest.fn().mockResolvedValue([1]),
      },
      membershipRepo: {
        isAttached: jest.fn().mockResolvedValue(false),
        attach: jest.fn().mockResolvedValue({}),
        remove: jest.fn().mockResolvedValue(true),
        listActiveByInstructor: jest.fn().mockResolvedValue([]),
      },
      franchiseReads: {
        findById: jest.fn().mockResolvedValue({
          id: TARGET_FR,
          name: 'Target Franchise',
          franchiseeId: 55,
          assignedAdminId: 9,
        }),
      },
      contracting: {
        hasActiveAgreementForProgram: jest.fn().mockResolvedValue(true),
      },
      agreements: {
        issueCiAgreement: jest.fn().mockResolvedValue({ id: 201 }),
        issueBackSignedCiAgreement: jest.fn().mockResolvedValue({ id: 202 }),
        voidAgreement: jest.fn().mockResolvedValue({ id: 101 }),
        getCurrentLiveCiAgreementForInstructorFranchise: jest
          .fn()
          .mockResolvedValue(null),
      },
      ciAgreementViews: {
        listFranchisePanelForInstructor: jest.fn().mockResolvedValue(new Map()),
      },
      transactions: { run: jest.fn((fn: any) => fn(txn)) },
      outbox: { publish: jest.fn().mockResolvedValue({}) },
      ...overrides.deps,
    };
    const service = new CiFranchiseAdminService(
      deps.ciRepo,
      deps.membershipRepo,
      deps.franchiseReads,
      deps.contracting,
      deps.agreements,
      deps.ciAgreementViews,
      deps.transactions,
      deps.outbox,
      {} as any, // sessions
      {} as any, // photoStorage
    );
    return { service, deps, ci };
  }

  describe('attachFranchise', () => {
    it('creates the membership, publishes ATTACHED, and issues a plan-less agreement', async () => {
      const { service, deps } = makeDeps();
      const out = await service.attachFranchise(
        1,
        { franchiseId: TARGET_FR, tenure: 12 },
        SUPER,
      );
      expect(out).toEqual({ agreementId: 201 });
      expect(deps.membershipRepo.attach).toHaveBeenCalledWith(
        expect.objectContaining({ instructorId: 1, franchiseId: TARGET_FR }),
        expect.anything(),
      );
      expect(deps.outbox.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_ATTACHED,
        }),
      );
      expect(deps.agreements.issueCiAgreement).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 1,
          franchiseId: TARGET_FR,
          franchiseeId: 55,
          tenure: 12,
          trainingPlan: null,
        }),
      );
    });

    it('with agreementStartDate: back-signs on that date, active immediately — no sign flow', async () => {
      const { service, deps } = makeDeps();
      const out = await service.attachFranchise(
        1,
        { franchiseId: TARGET_FR, tenure: 12, agreementStartDate: '2026-01-15' },
        SUPER,
      );
      expect(out).toEqual({ agreementId: 202 });
      expect(deps.agreements.issueBackSignedCiAgreement).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 1,
          franchiseId: TARGET_FR,
          tenure: 12,
          signedAt: new Date('2026-01-15'),
          createdBy: SUPER.sub,
        }),
      );
      expect(deps.agreements.issueCiAgreement).not.toHaveBeenCalled();
    });

    it('rejects a future agreementStartDate', async () => {
      const { service, deps } = makeDeps();
      const future = new Date(Date.now() + 7 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);
      await expect(
        service.attachFranchise(
          1,
          { franchiseId: TARGET_FR, tenure: 12, agreementStartDate: future },
          SUPER,
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      expect(deps.membershipRepo.attach).not.toHaveBeenCalled();
    });

    it('rejects when already attached WITH a live agreement (genuine dup)', async () => {
      const { service, deps } = makeDeps();
      deps.membershipRepo.isAttached.mockResolvedValue(true);
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockResolvedValue(
        { id: 300 },
      );
      await expect(
        service.attachFranchise(1, { franchiseId: TARGET_FR, tenure: 12 }, SUPER),
      ).rejects.toMatchObject({ code: 'DUPLICATE_VALUE' });
      expect(deps.agreements.issueCiAgreement).not.toHaveBeenCalled();
    });

    it('self-heals: attached but agreement-less resumes issuance without re-attaching', async () => {
      const { service, deps } = makeDeps();
      deps.membershipRepo.isAttached.mockResolvedValue(true);
      const out = await service.attachFranchise(
        1,
        { franchiseId: TARGET_FR, tenure: 12 },
        SUPER,
      );
      expect(out.agreementId).toBe(201);
      expect(deps.membershipRepo.attach).not.toHaveBeenCalled();
      expect(deps.agreements.issueCiAgreement).toHaveBeenCalled();
    });

    it('rejects a target franchise without a franchisee account', async () => {
      const { service, deps } = makeDeps();
      deps.franchiseReads.findById.mockResolvedValue({
        id: TARGET_FR,
        franchiseeId: null,
      });
      await expect(
        service.attachFranchise(1, { franchiseId: TARGET_FR, tenure: 12 }, SUPER),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('rejects a target franchise without an active agreement for the program', async () => {
      const { service, deps } = makeDeps();
      deps.contracting.hasActiveAgreementForProgram.mockResolvedValue(false);
      await expect(
        service.attachFranchise(1, { franchiseId: TARGET_FR, tenure: 12 }, SUPER),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('rejects a CI that is not Approved', async () => {
      const { service } = makeDeps({ ci: { status: CiStatus.Pending } });
      await expect(
        service.attachFranchise(1, { franchiseId: TARGET_FR, tenure: 12 }, SUPER),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    });

    it('forbids a staff admin whose handler franchise is not theirs', async () => {
      const { service, deps } = makeDeps();
      deps.franchiseReads.findById.mockResolvedValue({
        id: HANDLER_FR,
        assignedAdminId: 999,
      });
      await expect(
        service.attachFranchise(
          1,
          { franchiseId: TARGET_FR, tenure: 12 },
          { sub: 9, adminRole: 'staff' } as any,
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  describe('detachFranchise', () => {
    it('refuses to detach the handler franchise', async () => {
      const { service } = makeDeps();
      await expect(
        service.detachFranchise(1, HANDLER_FR, SUPER),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('404s when not attached', async () => {
      const { service } = makeDeps();
      await expect(
        service.detachFranchise(1, TARGET_FR, SUPER),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('voids the live agreement (cancel policy) then removes the membership', async () => {
      const { service, deps } = makeDeps();
      deps.membershipRepo.isAttached.mockResolvedValue(true);
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockResolvedValue(
        { id: 300 },
      );
      const out = await service.detachFranchise(1, TARGET_FR, SUPER);
      expect(out).toEqual({ ok: true, voidedAgreementId: 300 });
      expect(deps.agreements.voidAgreement).toHaveBeenCalledWith(
        300,
        SUPER.sub,
        expect.objectContaining({ unpaidItemsPolicy: 'cancel' }),
      );
      expect(deps.membershipRepo.remove).toHaveBeenCalledWith(
        expect.objectContaining({ instructorId: 1, franchiseId: TARGET_FR }),
        expect.anything(),
      );
      expect(deps.outbox.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_DETACHED,
        }),
      );
    });

    it('skips the void when no live agreement exists (retry after crash)', async () => {
      const { service, deps } = makeDeps();
      deps.membershipRepo.isAttached.mockResolvedValue(true);
      const out = await service.detachFranchise(1, TARGET_FR, SUPER);
      expect(out.voidedAgreementId).toBeNull();
      expect(deps.agreements.voidAgreement).not.toHaveBeenCalled();
      expect(deps.membershipRepo.remove).toHaveBeenCalled();
    });
  });

  describe('transferOwnership', () => {
    it('rejects transferring to the current handler', async () => {
      const { service } = makeDeps();
      await expect(
        service.transferOwnership(1, { franchiseId: HANDLER_FR }, SUPER),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('fresh target: attaches, issues (tenure inherited), voids old WITH CARRY, flips the pointer', async () => {
      const { service, deps } = makeDeps();
      // Old handler holds a live agreement with tenure 24.
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockImplementation(
        (_id: number, franchiseId: string) =>
          Promise.resolve(
            franchiseId === HANDLER_FR ? { id: 101, tenure: 24 } : null,
          ),
      );
      const out = await service.transferOwnership(
        1,
        { franchiseId: TARGET_FR },
        SUPER,
      );
      expect(out).toEqual({ newHandlerAgreementId: 201, voidedAgreementId: 101 });
      expect(deps.membershipRepo.attach).toHaveBeenCalledWith(
        expect.objectContaining({ franchiseId: TARGET_FR }),
        expect.anything(),
      );
      expect(deps.agreements.issueCiAgreement).toHaveBeenCalledWith(
        expect.objectContaining({ tenure: 24, trainingPlan: null }),
      );
      expect(deps.agreements.voidAgreement).toHaveBeenCalledWith(
        101,
        SUPER.sub,
        expect.objectContaining({
          unpaidItemsPolicy: 'carry',
          successorAgreementId: 201,
        }),
      );
      expect(deps.membershipRepo.remove).toHaveBeenCalledWith(
        expect.objectContaining({ franchiseId: HANDLER_FR }),
        expect.anything(),
      );
      expect(deps.ciRepo.update).toHaveBeenCalledWith(
        { id: 1 },
        expect.objectContaining({ franchiseId: TARGET_FR }),
        expect.anything(),
      );
      expect(deps.outbox.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: DomainEvent.COURSE_INSTRUCTOR_OWNERSHIP_TRANSFERRED,
        }),
      );
    });

    it('already-attached target: skips the membership attach, still completes the flip', async () => {
      const { service, deps } = makeDeps();
      deps.membershipRepo.isAttached.mockResolvedValue(true);
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockImplementation(
        (_id: number, franchiseId: string) =>
          Promise.resolve(
            franchiseId === HANDLER_FR ? { id: 101, tenure: 24 } : null,
          ),
      );
      await service.transferOwnership(1, { franchiseId: TARGET_FR }, SUPER);
      expect(deps.membershipRepo.attach).not.toHaveBeenCalled();
      expect(deps.ciRepo.update).toHaveBeenCalled();
    });

    it('no live handler agreement + no tenure given → BAD_REQUEST (nothing to inherit)', async () => {
      const { service, deps } = makeDeps();
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockResolvedValue(
        null,
      );
      await expect(
        service.transferOwnership(1, { franchiseId: TARGET_FR }, SUPER),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('no live handler agreement (expired) with explicit tenure: skips the void, still flips', async () => {
      const { service, deps } = makeDeps();
      deps.agreements.getCurrentLiveCiAgreementForInstructorFranchise.mockResolvedValue(
        null,
      );
      const out = await service.transferOwnership(
        1,
        { franchiseId: TARGET_FR, tenure: 12 },
        SUPER,
      );
      expect(out.voidedAgreementId).toBeNull();
      expect(deps.agreements.voidAgreement).not.toHaveBeenCalled();
      expect(deps.ciRepo.update).toHaveBeenCalled();
    });
  });
});
