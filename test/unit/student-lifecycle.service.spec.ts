import { StudentLifecycleService } from '../../src/modules/students/application/services/student-lifecycle.service';

describe('StudentLifecycleService', () => {
  function makeCandidate(input: {
    studentId?: number;
    dateOfJoining?: string;
    extendedUntil?: string | null;
    certificateStatus?: string;
    certificateIssuedAt?: string | null;
    durationInMonths?: number;
    progressionCreatedAt?: string;
  } = {}) {
    return {
      student: {
        id: input.studentId ?? 1,
        isActive: true,
        dateOfJoining: input.dateOfJoining ?? '2026-01-01',
      },
      level: {
        durationInMonths: input.durationInMonths ?? 1,
      },
      progression: {
        certificateStatus: input.certificateStatus ?? 'NONE',
        certificateIssuedAt: input.certificateIssuedAt ?? null,
        createdAt: input.progressionCreatedAt ?? '2026-01-01T00:00:00.000Z',
        lifecycleExtendedUntil: input.extendedUntil ?? null,
      },
    } as any;
  }

  function makeService(candidates: any[] = []) {
    const repo = {
      findLifecycleInvalidationCandidates: jest.fn().mockResolvedValue(candidates),
      markLifecycleInvalidated: jest.fn().mockResolvedValue(undefined),
      listLifecycleRowsForAdmin: jest.fn().mockResolvedValue({ rows: [], total: 0, page: 1, limit: 20 }),
      findById: jest.fn(),
      extendLifecycle: jest.fn(),
      reactivateLifecycle: jest.fn(),
    };
    return { service: new StudentLifecycleService(repo as any), repo };
  }

  it('invalidates an active student with no certificate after level duration plus grace', async () => {
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', durationInMonths: 1 });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-02-17T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(1);
    expect(result.studentIds).toEqual([1]);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], {
      reason: 'CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE',
      managedBy: null,
    });
  });

  it('invalidates a rejected certificate after the deadline', async () => {
    const candidate = makeCandidate({ certificateStatus: 'REJECTED', progressionCreatedAt: '2026-01-01T00:00:00.000Z' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-02-17T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], expect.any(Object));
  });

  it('does not invalidate before the deadline', async () => {
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z' });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-02-16T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('uses future extension as the effective deadline', async () => {
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', extendedUntil: '2026-03-01' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-02-20T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('invalidates after an extension expires', async () => {
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', extendedUntil: '2026-03-01' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-03-02T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], expect.any(Object));
  });

  it('ignores joining date and uses progression createdAt as the start', async () => {
    const candidate = makeCandidate({
      dateOfJoining: '2026-01-01',
      progressionCreatedAt: '2026-02-01T00:00:00.000Z',
    });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-02-17T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('ignores certificate issue dates and uses progression createdAt as the start', async () => {
    const candidate = makeCandidate({
      certificateIssuedAt: '2025-12-01T00:00:00.000Z',
      progressionCreatedAt: '2026-02-01T00:00:00.000Z',
    });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-02-20T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });
});
