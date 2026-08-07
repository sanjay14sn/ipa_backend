import { Logger } from '@nestjs/common';
import { StudentLifecycleService } from '../../src/modules/students/application/services/student-lifecycle.service';

/** Noon IST-safe anchor: 2026-07-08 in both UTC and IST. */
const RUN_DATE = new Date('2026-07-08T06:00:00.000Z');
const TX = { __tx: true };

function isoDay(offsetDays: number): string {
  return new Date(RUN_DATE.getTime() + offsetDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * A candidate whose deadline lands `daysOut` from the run day. The deadline is
 * driven through `lifecycleExtendedUntil`, which `calculateDeadline` honours when
 * it is later than duration + grace — the least fragile way to pin a date.
 */
function makeCandidate(input: {
  studentId: number;
  franchiseId: string;
  daysOut?: number;
  deadline?: string;
  name?: string;
  rollNo?: string;
  levelName?: string;
}) {
  return {
    student: {
      id: input.studentId,
      name: input.name ?? `Student ${input.studentId}`,
      rollNo: input.rollNo ?? `R-${input.studentId}`,
      franchiseId: input.franchiseId,
      dateOfJoining: '2026-01-01',
      status: 'active',
    },
    level: { name: input.levelName ?? 'Level 3', durationInMonths: 1 },
    progression: {
      certificateStatus: 'NONE',
      certificateIssuedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      lifecycleExtendedUntil: input.deadline ?? isoDay(input.daysOut ?? 30),
    },
    previousCompletedAt: null,
  } as any;
}

function makeFranchise(id: string, franchiseeId: number, name = `F ${id}`) {
  return { id, franchiseeId, name } as any;
}

function makeService(input: {
  candidates?: any[];
  franchises?: any[];
  /** Keys (eventType) recordOnce reports NEW; omit to treat everything as new. */
  freshKeys?: string[];
}) {
  const repo = {
    findLifecycleInvalidationCandidates: jest
      .fn()
      .mockResolvedValue(input.candidates ?? []),
    markLifecycleInvalidated: jest.fn().mockResolvedValue(undefined),
    listLifecycleRowsForAdmin: jest.fn(),
    findLifecycleRowAdmin: jest.fn(),
    findById: jest.fn(),
    extendLifecycle: jest.fn(),
    reactivateLifecycle: jest.fn(),
  };
  const franchiseReads = {
    findByIds: jest.fn(async (_ids: string[]) => input.franchises ?? []),
  };
  const emitter = {
    emitLifecycleExpiringSoon: jest.fn().mockResolvedValue(undefined),
    emitLifecycleInvalidated: jest.fn().mockResolvedValue(undefined),
  };
  const idempotency = {
    recordOnce: jest.fn(async (eventType: string) =>
      input.freshKeys ? input.freshKeys.includes(eventType) : true,
    ),
  };
  const transactions = { run: jest.fn(async (fn: any) => fn(TX)) };
  const service = new StudentLifecycleService(
    repo as any,
    franchiseReads as any,
    emitter as any,
    idempotency as any,
    transactions as any,
  );
  return { service, repo, franchiseReads, emitter, idempotency, transactions };
}

const digest = (emitter: any, call = 0) =>
  emitter.emitLifecycleExpiringSoon.mock.calls[call][0];

describe('StudentLifecycleService — expiry reminder digests', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('emits ONE digest per franchisee, not one per student', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 2, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 3, franchiseId: 'FR-2', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91), makeFranchise('FR-2', 92)],
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(2);
    expect(result.studentsNotified).toBe(3);
    expect(emitter.emitLifecycleExpiringSoon).toHaveBeenCalledTimes(2);

    const byFranchise = emitter.emitLifecycleExpiringSoon.mock.calls
      .map((c: any[]) => c[0])
      .sort((a: any, b: any) => a.franchiseId.localeCompare(b.franchiseId));
    expect(byFranchise[0].franchiseId).toBe('FR-1');
    expect(byFranchise[0].franchiseeId).toBe(91);
    expect(byFranchise[0].students.map((s: any) => s.studentId)).toEqual([1, 2]);
    expect(byFranchise[1].franchiseId).toBe('FR-2');
    expect(byFranchise[1].students.map((s: any) => s.studentId)).toEqual([3]);
  });

  it('resolves every franchise in ONE batched lookup', async () => {
    const { service, franchiseReads } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 2, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 3, franchiseId: 'FR-2', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91), makeFranchise('FR-2', 92)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(franchiseReads.findByIds).toHaveBeenCalledTimes(1);
    expect(franchiseReads.findByIds.mock.calls[0][0].sort()).toEqual([
      'FR-1',
      'FR-2',
    ]);
  });

  it('claims per (student, threshold, deadline) so an extension re-arms it', async () => {
    const deadline = isoDay(30);
    const { service, idempotency } = makeService({
      candidates: [
        makeCandidate({ studentId: 7, franchiseId: 'FR-1', deadline }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(idempotency.recordOnce).toHaveBeenCalledWith(
      `student-expiring-soon:t30:${deadline}`,
      '7',
      { transaction: TX },
    );
  });

  it('is silent when every claim is already taken', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
      freshKeys: [],
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(0);
    expect(emitter.emitLifecycleExpiringSoon).not.toHaveBeenCalled();
  });

  it('sends a born-late student only the most urgent rung', async () => {
    const { service, emitter, idempotency } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 3 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(emitter.emitLifecycleExpiringSoon).toHaveBeenCalledTimes(1);
    expect(digest(emitter).threshold).toBe(7);
    // The T-30 rung is never claimed for this student — a "30-day warning" about
    // something 3 days out would be nonsense.
    const keys = idempotency.recordOnce.mock.calls.map((c: any[]) => c[0]);
    expect(keys).toEqual([`student-expiring-soon:t7:${isoDay(3)}`]);
  });

  it('reports the real daysRemaining, not the rung it claimed', async () => {
    // Catch-up after downtime: 12 days out still claims the T-30 rung.
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 12 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(digest(emitter).threshold).toBe(30);
    expect(digest(emitter).students[0].daysRemaining).toBe(12);
  });

  it('carries deadlines as YYYY-MM-DD strings, never Dates', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    const row = digest(emitter).students[0];
    expect(typeof row.deadline).toBe('string');
    expect(row.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof digest(emitter).runDate).toBe('string');
  });

  it('carries the student detail the email needs', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({
          studentId: 1,
          franchiseId: 'FR-1',
          daysOut: 30,
          name: 'Aarav Menon',
          rollNo: 'R-77',
          levelName: 'Level 4',
        }),
      ],
      franchises: [makeFranchise('FR-1', 91, 'Alpha Centre')],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(digest(emitter).franchiseName).toBe('Alpha Centre');
    expect(digest(emitter).students[0]).toMatchObject({
      studentId: 1,
      name: 'Aarav Menon',
      rollNo: 'R-77',
      levelName: 'Level 4',
    });
  });

  it('drops a student with no resolvable franchisee WITHOUT burning its claim', async () => {
    const { service, emitter, idempotency } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-MISSING', daysOut: 30 }),
      ],
      franchises: [],
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(0);
    expect(emitter.emitLifecycleExpiringSoon).not.toHaveBeenCalled();
    // Load-bearing: claiming here would silence this student's reminder forever.
    expect(idempotency.recordOnce).not.toHaveBeenCalled();
  });

  it('ignores students outside the horizon and already past deadline', async () => {
    const { service, emitter, idempotency } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 45 }),
        makeCandidate({ studentId: 2, franchiseId: 'FR-1', daysOut: -2 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(0);
    expect(idempotency.recordOnce).not.toHaveBeenCalled();
    expect(emitter.emitLifecycleExpiringSoon).not.toHaveBeenCalled();
  });

  it('separates the two rungs into their own digests', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 2, franchiseId: 'FR-1', daysOut: 5 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(2);
    const thresholds = emitter.emitLifecycleExpiringSoon.mock.calls
      .map((c: any[]) => c[0].threshold)
      .sort((a: number, b: number) => a - b);
    expect(thresholds).toEqual([7, 30]);
  });

  it('claims and publishes inside the same transaction', async () => {
    const { service, emitter } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91)],
    });

    await service.runExpiryReminderSweep(RUN_DATE);

    expect(emitter.emitLifecycleExpiringSoon).toHaveBeenCalledWith(
      expect.anything(),
      TX,
    );
  });

  it('logs and continues when one franchise digest fails', async () => {
    const { service, emitter, transactions } = makeService({
      candidates: [
        makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 }),
        makeCandidate({ studentId: 2, franchiseId: 'FR-2', daysOut: 30 }),
      ],
      franchises: [makeFranchise('FR-1', 91), makeFranchise('FR-2', 92)],
    });
    transactions.run.mockImplementationOnce(async () => {
      throw new Error('digest exploded');
    });

    const result = await service.runExpiryReminderSweep(RUN_DATE);

    expect(result.digestsEmitted).toBe(1);
    expect(emitter.emitLifecycleExpiringSoon).toHaveBeenCalledTimes(1);
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('Expiry reminder digest failed'),
    );
  });
});

describe('StudentLifecycleService — invalidation digests', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  /** Deadline in the past so runDailyInvalidation treats them as due. */
  function overdue(studentId: number, franchiseId: string) {
    return makeCandidate({ studentId, franchiseId, daysOut: -10 });
  }

  it('emits one digest per franchisee for the invalidated students', async () => {
    const { service, emitter } = makeService({
      candidates: [overdue(1, 'FR-1'), overdue(2, 'FR-1'), overdue(3, 'FR-2')],
      franchises: [makeFranchise('FR-1', 91), makeFranchise('FR-2', 92)],
    });

    const result = await service.runDailyInvalidation(RUN_DATE);

    expect(result.invalidatedCount).toBe(3);
    expect(emitter.emitLifecycleInvalidated).toHaveBeenCalledTimes(2);
    const groups = emitter.emitLifecycleInvalidated.mock.calls
      .map((c: any[]) => c[0])
      .sort((a: any, b: any) => a.franchiseId.localeCompare(b.franchiseId));
    expect(groups[0].students.map((s: any) => s.studentId)).toEqual([1, 2]);
    expect(groups[1].students.map((s: any) => s.studentId)).toEqual([3]);
    expect(groups[0].reason).toBe(
      'CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE',
    );
  });

  it('preserves the invalidation return contract exactly', async () => {
    const { service, repo } = makeService({
      candidates: [overdue(1, 'FR-1')],
      franchises: [makeFranchise('FR-1', 91)],
    });

    const result = await service.runDailyInvalidation(RUN_DATE);

    expect(result.success).toBe(true);
    expect(result.invalidatedCount).toBe(1);
    expect(result.studentIds).toEqual([1]);
    expect(result.runAt).toBeInstanceOf(Date);
    expect(repo.markLifecycleInvalidated).toHaveBeenCalledWith([1], {
      reason: 'CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE',
      managedBy: null,
    });
  });

  it('never lets a digest failure fail the invalidation run', async () => {
    const { service, emitter } = makeService({
      candidates: [overdue(1, 'FR-1')],
      franchises: [makeFranchise('FR-1', 91)],
    });
    emitter.emitLifecycleInvalidated.mockRejectedValue(new Error('mail down'));

    const result = await service.runDailyInvalidation(RUN_DATE);

    expect(result.invalidatedCount).toBe(1);
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      'Invalidation digest emission failed',
      expect.anything(),
    );
  });

  it('emits nothing and skips the franchise lookup when nothing is due', async () => {
    const { service, emitter, franchiseReads } = makeService({
      candidates: [makeCandidate({ studentId: 1, franchiseId: 'FR-1', daysOut: 30 })],
      franchises: [makeFranchise('FR-1', 91)],
    });

    const result = await service.runDailyInvalidation(RUN_DATE);

    expect(result.invalidatedCount).toBe(0);
    expect(emitter.emitLifecycleInvalidated).not.toHaveBeenCalled();
    expect(franchiseReads.findByIds).not.toHaveBeenCalled();
  });

  it('is silent on a same-day rerun (two pods, one digest)', async () => {
    const { service, emitter } = makeService({
      candidates: [overdue(1, 'FR-1')],
      franchises: [makeFranchise('FR-1', 91)],
      freshKeys: [],
    });

    await service.runDailyInvalidation(RUN_DATE);

    expect(emitter.emitLifecycleInvalidated).not.toHaveBeenCalled();
  });
});
