import { CIService } from '@course-instructor/application/services/ci.service';
import { CiStatus } from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps(ci: Record<string, unknown> | null) {
  const ciRepo = {
    findById: jest.fn().mockResolvedValue(ci),
    update: jest.fn().mockResolvedValue([1]),
  };
  const franchiseReads = { findById: jest.fn() };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  const stub = () => ({}) as any;
  return {
    ciRepo,
    franchiseReads,
    events,
    contracting: stub(),
    ciAgreements: stub(),
    ciTrainingReads: stub(),
    catalog: stub(),
    counters: stub(),
    transactions: stub(),
    outbox: { publish: jest.fn().mockResolvedValue({ id: 1 }) },
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new CIService(
    d.ciRepo as any,
    d.franchiseReads as any,
    d.events as any,
    d.contracting as any,
    d.ciAgreements as any,
    d.ciTrainingReads as any,
    d.catalog as any,
    d.counters as any,
    d.transactions as any,
    d.outbox as any,
    { attach: jest.fn().mockResolvedValue({}) } as any, // membershipRepo
  );
}

const superAdmin = { sub: 1, adminRole: 'super' } as any;

describe('CIService.adminResendCredentialsEmail (un-gated, F30)', () => {
  const approvedCi = {
    id: 9,
    instructorCode: 'CI-9',
    franchiseId: 'FR-1',
    status: CiStatus.Approved,
    email: 'ci@example.com',
  };

  const originalNodeEnv = process.env.NODE_ENV;
  afterEach(() => {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('resends in production — the NODE_ENV FORBIDDEN gate is gone', async () => {
    process.env.NODE_ENV = 'production';
    const deps = makeDeps({ ...approvedCi });
    const service = makeService(deps);

    const result = await service.adminResendCredentialsEmail(9, 'ReplacementPass123', superAdmin);

    expect(result).toEqual({ ok: true });
    expect(deps.ciRepo.update).toHaveBeenCalledTimes(1);
    const [, patch] = deps.ciRepo.update.mock.calls[0];
    expect(patch.credentialsIssuedAt).toBeInstanceOf(Date);
    expect(patch.isActive).toBe(true);

    expect(deps.events.publish).toHaveBeenCalledTimes(1);
    const [eventName, payload] = deps.events.publish.mock.calls[0];
    expect(eventName).toBe(DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED);
    expect(payload).toMatchObject({
      instructorId: 9,
      instructorCode: 'CI-9',
      email: 'ci@example.com',
    });
  });

  it('still rejects a CI without an email address', async () => {
    const deps = makeDeps({ ...approvedCi, email: '   ' });
    const service = makeService(deps);

    await expect(
      service.adminResendCredentialsEmail(9, 'ReplacementPass123', superAdmin),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(deps.ciRepo.update).not.toHaveBeenCalled();
  });
});

describe('CIService.adminApprove requires an email (F30)', () => {
  it('throws BAD_REQUEST before any transition when the CI has no email', async () => {
    const deps = makeDeps({
      id: 9,
      instructorCode: 'CI-9',
      franchiseId: 'FR-1',
      status: CiStatus.Pending,
      email: null,
    });
    const service = makeService(deps);

    await expect(
      service.adminApprove(9, 1, 12, 'ReplacementPass123', superAdmin),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: expect.stringContaining('no email address'),
    });
    expect(deps.ciRepo.update).not.toHaveBeenCalled();
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });
});
