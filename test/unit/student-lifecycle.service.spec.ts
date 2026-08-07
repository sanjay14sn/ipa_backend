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
    previousCompletedAt?: string | null;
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
      previousCompletedAt: input.previousCompletedAt
        ? new Date(input.previousCompletedAt)
        : null,
    } as any;
  }

  function makeService(candidates: any[] = []) {
    const repo = {
      findLifecycleInvalidationCandidates: jest.fn().mockResolvedValue(candidates),
      markLifecycleInvalidated: jest.fn().mockResolvedValue(undefined),
      listLifecycleRowsForAdmin: jest.fn().mockResolvedValue({ rows: [], total: 0, page: 1, limit: 20 }),
      findLifecycleRowAdmin: jest.fn(),
      findById: jest.fn(),
      extendLifecycle: jest.fn(),
      reactivateLifecycle: jest.fn(),
    };
    // findByIds resolves to [] so every candidate is dropped as unresolvable and
    // the digest path is a no-op: these fixtures carry no franchiseId, and the
    // assertions here are about the invalidation contract, not notifications.
    const franchiseReads = { findByIds: jest.fn().mockResolvedValue([]) };
    const emitter = {
      emitLifecycleExpiringSoon: jest.fn().mockResolvedValue(undefined),
      emitLifecycleInvalidated: jest.fn().mockResolvedValue(undefined),
    };
    const idempotency = { recordOnce: jest.fn().mockResolvedValue(true) };
    const transactions = { run: jest.fn(async (fn: any) => fn({} as any)) };
    return {
      service: new StudentLifecycleService(
        repo as any,
        franchiseReads as any,
        emitter as any,
        idempotency as any,
        transactions as any,
      ),
      repo,
      franchiseReads,
      emitter,
      idempotency,
      transactions,
    };
  }

  it('invalidates an active student with no certificate after level duration plus grace', async () => {
    // duration 1mo + 1mo grace from 2026-01-01 -> deadline 2026-03-01; run just after it.
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', durationInMonths: 1 });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-03-02T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(1);
    expect(result.studentIds).toEqual([1]);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], {
      reason: 'CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE',
      managedBy: null,
    });
  });

  it('applies a one-month inactive grace on top of the level duration', async () => {
    // duration 1mo from 2026-01-01 -> base due 2026-02-01; the inactive grace is a further
    // one month, so the deadline is 2026-03-01. A run on 2026-02-20 (past the old 15-day
    // grace but within the one-month grace) must NOT invalidate.
    const candidate = makeCandidate({ durationInMonths: 1 });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-02-20T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('invalidates a rejected certificate after the deadline', async () => {
    // default duration 1mo + 1mo grace from 2026-01-01 -> deadline 2026-03-01.
    const candidate = makeCandidate({ certificateStatus: 'REJECTED', progressionCreatedAt: '2026-01-01T00:00:00.000Z' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-03-02T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], expect.any(Object));
  });

  it('does not invalidate before the deadline', async () => {
    // deadline is 2026-03-01 (1mo duration + 1mo grace); run just before it.
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z' });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-02-28T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('uses future extension as the effective deadline', async () => {
    // Grace deadline is 2026-03-01, but the extension to 2026-04-01 pushes it out, so a
    // run on 2026-03-15 (which would otherwise invalidate) does not.
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', extendedUntil: '2026-04-01' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-03-15T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('invalidates after an extension expires', async () => {
    const candidate = makeCandidate({ progressionCreatedAt: '2026-01-01T00:00:00.000Z', extendedUntil: '2026-04-01' });
    const { service, repo } = makeService([candidate]);

    await service.runDailyInvalidation(new Date('2026-04-02T00:00:00.000Z'));

    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], expect.any(Object));
  });

  it('uses the joining date as the start for a first-level student with no previous completion', async () => {
    // No prior ISSUED certificate -> anchor on dateOfJoining (2026-01-01), not the later
    // enrollment createdAt (2026-02-01). Deadline = Jan 1 + 1mo duration + 1mo grace =
    // 2026-03-01; run 2026-03-02 invalidates. (Had it used createdAt the deadline would be
    // 2026-04-01 and the run would not invalidate.)
    const candidate = makeCandidate({
      dateOfJoining: '2026-01-01',
      progressionCreatedAt: '2026-02-01T00:00:00.000Z',
    });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-03-02T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(1);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], expect.any(Object));
  });

  it('does not invalidate before the previous-completion deadline (still within grace)', async () => {
    // Previous level completed 2026-02-22, duration 3mo -> 2026-05-22 + 1mo grace = 2026-06-22,
    // still in the future on the 2026-05-29 run date despite the much earlier completion.
    const candidate = makeCandidate({
      previousCompletedAt: '2026-02-22T00:00:00.000Z',
      progressionCreatedAt: '2026-05-22T00:00:00.000Z',
      durationInMonths: 3,
    });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(new Date('2026-05-29T00:00:00.000Z'));

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([], expect.any(Object));
  });

  it('anchors the deadline on the previous level completion, not the current enrollment createdAt', async () => {
    // Regression for the production bug: the enrollment row was created 2026-05-22
    // (buggy anchor -> deadline 2026-09-22, not yet due), but the previous level was
    // completed 2025-12-15 (correct anchor -> deadline 2026-04-15, already past on the
    // 2026-05-29 run date). The student must be invalidated.
    const candidate = makeCandidate({
      progressionCreatedAt: '2026-05-22T00:00:00.000Z',
      previousCompletedAt: '2025-12-15T00:00:00.000Z',
      durationInMonths: 3,
    });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(
      new Date('2026-05-29T00:00:00.000Z'),
    );

    expect(result.invalidatedCount).toBe(1);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith(
      [1],
      expect.any(Object),
    );
  });

  it('lets a future extension override the corrected previous-completion deadline', async () => {
    // Previous completion 2025-12-15 + 3mo + 1mo grace = 2026-04-15 (already past), but the
    // extension to 2026-07-01 is the effective deadline, so the student is not invalidated.
    const candidate = makeCandidate({
      previousCompletedAt: '2025-12-15T00:00:00.000Z',
      durationInMonths: 3,
      extendedUntil: '2026-07-01',
    });
    const { service, repo } = makeService([candidate]);

    const result = await service.runDailyInvalidation(
      new Date('2026-05-29T00:00:00.000Z'),
    );

    expect(result.invalidatedCount).toBe(0);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith(
      [],
      expect.any(Object),
    );
  });

  it('serializes the lifecycle modal deadline from the previous completion, not the enrollment createdAt', async () => {
    // Reproduces the reported modal: enrollment created 2026-05-22 (buggy anchor -> Sept
    // 2026), but the prior level completed 2026-02-22 with a 3-month duration, so the deadline
    // must land in June 2026 (2026-05-22 + 1mo grace = 2026-06-22), never September.
    const { service, repo } = makeService();
    repo.findLifecycleRowAdmin.mockResolvedValue({
      id: 91,
      name: 'Ashwin',
      rollNo: 'ST-ARE-TA-091',
      franchiseId: 'F1',
      status: 'active',
      dateOfJoining: '2025-11-01',
      levelId: 5,
      level: { name: 'Level 5', code: 'L5', durationInMonths: 3 },
      currentProgression: {
        certificateStatus: 'NONE',
        status: 'ENROLLED',
        createdAt: '2026-05-22T00:00:00.000Z',
        lifecycleExtendedUntil: null,
        lifecycleStatus: 'ACTIVE',
      },
      previousCompletedAt: new Date('2026-02-22T00:00:00.000Z'),
    });

    const result = await service.getLifecycleForAdmin(91);

    // Month-level assertion is timezone-robust and pins the fix: June (from the Feb
    // completion), not September (from the May enrollment createdAt).
    expect(result.lifecycleDeadline?.slice(0, 7)).toBe('2026-06');
    expect(result.previousLevelCompletedAt).toBe('2026-02-22');
  });
});
