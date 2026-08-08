import { Logger } from '@nestjs/common';
import { AgreementExpiryReminderService } from '@contracting/application/services/agreement-expiry-reminder.service';
import { AgreementExpiryReminderRow } from '@contracting/infrastructure/repositories/agreement.repository';
import { AgreementKind } from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

/** Noon IST-safe anchor so day arithmetic never straddles a timezone boundary. */
const AS_OF = new Date('2026-07-08T06:00:00.000Z');
const TX = { __tx: true };

const KEY = (t: number) => `${DomainEvent.AGREEMENT_EXPIRING_SOON}:t${t}`;

function daysOut(days: number): Date {
  return new Date(AS_OF.getTime() + days * 86_400_000);
}

function makeRow(
  id: number,
  days: number,
  overrides: Partial<AgreementExpiryReminderRow> = {},
): AgreementExpiryReminderRow {
  return {
    id,
    kind: AgreementKind.FRANCHISE,
    franchiseId: `FR-${id}`,
    franchiseeId: 40 + id,
    programId: null,
    courseInstructorId: null,
    expiresAt: daysOut(days),
    ...overrides,
  };
}

/**
 * `freshKeys` lists the (eventType) keys recordOnce should report as NEW; any
 * other key is treated as already claimed.
 */
function makeDeps(rows: AgreementExpiryReminderRow[], freshKeys?: string[]) {
  // One page then empty, mirroring the keyset loop's exit condition.
  let served = false;
  const agreementRepo = {
    // Params are declared so the mock.calls tuple is typed for the assertions.
    findExpiryReminderCandidates: jest.fn(
      async (
        _asOf: Date,
        _windowEnd: Date,
        _limit: number,
        _afterId?: number,
      ): Promise<AgreementExpiryReminderRow[]> => {
        if (served) return [];
        served = true;
        return rows;
      },
    ),
  };
  const emitter = {
    emitAgreementExpiringSoon: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = { run: jest.fn(async (fn: any) => fn(TX)) };
  const idempotency = {
    recordOnce: jest.fn(async (eventType: string) =>
      freshKeys ? freshKeys.includes(eventType) : true,
    ),
  };
  const scopeNames = {
    franchiseNames: jest.fn(
      async (ids: string[]) =>
        new Map(ids.map((id) => [id, `Centre ${id}`] as const)),
    ),
    programNames: jest.fn(
      async (ids: number[]) =>
        new Map(ids.map((id) => [id, `Program ${id}`] as const)),
    ),
    resolve: jest.fn(),
  };
  const service = new AgreementExpiryReminderService(
    agreementRepo as any,
    emitter as any,
    transactions as any,
    idempotency as any,
    scopeNames as any,
  );
  return {
    service,
    agreementRepo,
    emitter,
    transactions,
    idempotency,
    scopeNames,
  };
}

/** The payload passed to the Nth emit call. */
function emitted(emitter: any, call = 0) {
  return emitter.emitAgreementExpiringSoon.mock.calls[call][0];
}

describe('AgreementExpiryReminderService', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'error').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  describe('threshold selection', () => {
    it('emits the T-30 rung at 30 days and leaves T-7 unclaimed for later', async () => {
      const { service, emitter, idempotency } = makeDeps([makeRow(1, 30)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(1);
      expect(emitted(emitter).thresholdDays).toBe(30);
      expect(emitted(emitter).daysRemaining).toBe(30);
      // T-7 not entered yet, so its key must remain available.
      const claimed = idempotency.recordOnce.mock.calls.map((c: any[]) => c[0]);
      expect(claimed).toEqual([KEY(30)]);
    });

    it('emits T-7 once inside the week, with T-30 already claimed', async () => {
      const { service, emitter } = makeDeps([makeRow(1, 7)], [KEY(7)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(1);
      expect(emitted(emitter).thresholdDays).toBe(7);
      expect(emitted(emitter).daysRemaining).toBe(7);
    });

    it('is silent between the rungs once T-30 is claimed', async () => {
      const { service, emitter } = makeDeps([makeRow(1, 20)], []);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(0);
      expect(emitter.emitAgreementExpiringSoon).not.toHaveBeenCalled();
    });

    it('does not remind beyond the horizon', async () => {
      const { service, emitter, idempotency } = makeDeps([makeRow(1, 45)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(0);
      expect(idempotency.recordOnce).not.toHaveBeenCalled();
      expect(emitter.emitAgreementExpiringSoon).not.toHaveBeenCalled();
    });

    it('skips an already-lapsed row rather than calling it "expiring soon"', async () => {
      const { service, emitter, idempotency } = makeDeps([makeRow(1, -3)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(0);
      expect(idempotency.recordOnce).not.toHaveBeenCalled();
      expect(emitter.emitAgreementExpiringSoon).not.toHaveBeenCalled();
    });
  });

  describe('born-late agreements', () => {
    it('sends ONE most-urgent notice and burns the looser rung', async () => {
      // Signed with only 5 days of life: it enters both windows on the same run.
      const { service, emitter, idempotency } = makeDeps([makeRow(1, 5)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(1);
      expect(emitter.emitAgreementExpiringSoon).toHaveBeenCalledTimes(1);
      expect(emitted(emitter).thresholdDays).toBe(7);
      expect(emitted(emitter).daysRemaining).toBe(5);
      // Both keys claimed, so the T-30 rung can never fire out of order later.
      const claimed = idempotency.recordOnce.mock.calls.map((c: any[]) => c[0]);
      expect(claimed.sort()).toEqual([KEY(30), KEY(7)].sort());
    });
  });

  describe('downtime catch-up', () => {
    it('still fires once when the cron missed the exact T-30 day', async () => {
      // Down for three days: 27 remaining, never reminded. Day-equality matching
      // would have dropped this permanently.
      const { service, emitter } = makeDeps([makeRow(1, 27)]);

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(1);
      expect(emitted(emitter).thresholdDays).toBe(30);
      // Copy renders the REAL remaining days, not the rung.
      expect(emitted(emitter).daysRemaining).toBe(27);
    });
  });

  describe('payload contract', () => {
    it('carries expiresAt as an ISO STRING, never a Date', async () => {
      // Regression lock: the outbox relay redelivers the JSONB copy, so a Date
      // field would change shape between the inline and retry paths.
      const { service, emitter } = makeDeps([makeRow(1, 30)]);

      await service.runDailyReminders(AS_OF);

      const event = emitted(emitter);
      expect(typeof event.expiresAt).toBe('string');
      expect(event.expiresAt).toBe(daysOut(30).toISOString());
    });

    it('resolves the franchise NAME so copy never shows a UUID', async () => {
      const { service, emitter, scopeNames } = makeDeps([makeRow(1, 30)]);

      await service.runDailyReminders(AS_OF);

      // One batched lookup for the page, not one per agreement.
      expect(scopeNames.franchiseNames).toHaveBeenCalledTimes(1);
      expect(emitted(emitter).franchiseName).toBe('Centre FR-1');
    });

    it('resolves the PROGRAM name for a program-scoped agreement', async () => {
      const { service, emitter } = makeDeps([makeRow(1, 30, { programId: 4 })]);

      await service.runDailyReminders(AS_OF);

      expect(emitted(emitter).programName).toBe('Program 4');
    });

    it('leaves programName null when the agreement is not program-scoped', async () => {
      const { service, emitter } = makeDeps([makeRow(1, 30)]);

      await service.runDailyReminders(AS_OF);

      expect(emitted(emitter).programName).toBeNull();
    });

    it('falls back to neutral wording when the franchise cannot be resolved', async () => {
      const { service, emitter, scopeNames } = makeDeps([makeRow(1, 30)]);
      scopeNames.franchiseNames.mockResolvedValue(new Map());

      await service.runDailyReminders(AS_OF);

      // Must never leak the raw id into copy as a fallback.
      expect(emitted(emitter).franchiseName).toBe('your franchise');
    });

    it('carries the CI discriminator so the listener can branch', async () => {
      const { service, emitter } = makeDeps([
        makeRow(1, 7, { kind: AgreementKind.CI, courseInstructorId: 9 }),
      ]);

      await service.runDailyReminders(AS_OF);

      expect(emitted(emitter).kind).toBe(AgreementKind.CI);
      expect(emitted(emitter).courseInstructorId).toBe(9);
    });
  });

  describe('atomicity and isolation', () => {
    it('claims and publishes inside the SAME transaction', async () => {
      const { service, emitter, idempotency } = makeDeps([makeRow(1, 30)]);

      await service.runDailyReminders(AS_OF);

      expect(idempotency.recordOnce).toHaveBeenCalledWith(
        KEY(30),
        '1',
        { transaction: TX },
      );
      expect(emitter.emitAgreementExpiringSoon).toHaveBeenCalledWith(
        expect.anything(),
        TX,
      );
    });

    it('logs and skips a failing row, still processing the rest', async () => {
      const { service, emitter, transactions } = makeDeps([
        makeRow(1, 30),
        makeRow(2, 30),
      ]);
      transactions.run.mockImplementationOnce(async () => {
        throw new Error('row 1 exploded');
      });

      const result = await service.runDailyReminders(AS_OF);

      expect(result.remindersSent).toBe(1);
      expect(emitted(emitter).agreementId).toBe(2);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed expiry reminder for agreement 1'),
      );
    });
  });

  describe('pagination', () => {
    it('keysets forward by the last id, then stops on an empty page', async () => {
      const { service, agreementRepo } = makeDeps([makeRow(4, 30), makeRow(9, 30)]);

      await service.runDailyReminders(AS_OF);

      expect(agreementRepo.findExpiryReminderCandidates).toHaveBeenCalledTimes(2);
      const [firstAsOf, , firstLimit, firstAfter] =
        agreementRepo.findExpiryReminderCandidates.mock.calls[0];
      expect(firstAsOf).toBe(AS_OF);
      expect(firstLimit).toBe(200);
      expect(firstAfter).toBeUndefined();
      expect(agreementRepo.findExpiryReminderCandidates.mock.calls[1][3]).toBe(9);
    });

    it('bounds the query at the widest rung', async () => {
      const { service, agreementRepo } = makeDeps([]);

      await service.runDailyReminders(AS_OF);

      const windowEnd = agreementRepo.findExpiryReminderCandidates.mock.calls[0][1];
      expect(windowEnd.getTime()).toBe(daysOut(30).getTime());
    });
  });
});
