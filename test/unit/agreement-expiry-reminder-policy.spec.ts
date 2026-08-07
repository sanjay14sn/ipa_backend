import {
  AGREEMENT_EXPIRY_REMINDER_THRESHOLD_DAYS,
  MAX_AGREEMENT_EXPIRY_REMINDER_DAYS,
  calendarDaysUntil,
  matchingThresholds,
} from '@contracting/domain/value-objects/agreement-expiry-reminder-policy.value-object';

describe('agreement expiry reminder policy', () => {
  describe('calendarDaysUntil', () => {
    it('counts whole calendar days in IST', () => {
      const asOf = new Date('2026-07-08T06:00:00.000Z');
      const expires = new Date('2026-08-07T06:00:00.000Z');
      expect(calendarDaysUntil(expires, asOf)).toBe(30);
    });

    it('is zero on the expiry day itself regardless of clock time', () => {
      // Both instants are 2026-07-08 in IST despite an 11-hour gap.
      const asOf = new Date('2026-07-08T00:30:00.000Z');
      const expires = new Date('2026-07-08T11:30:00.000Z');
      expect(calendarDaysUntil(expires, asOf)).toBe(0);
    });

    it('floors to the IST calendar day, not elapsed hours', () => {
      // 2026-07-08T20:00Z is 2026-07-09 IST (+05:30); 2026-07-08T19:00Z is
      // 2026-07-09 IST too. An elapsed-time diff would call this 0 days; both
      // land on the same IST day, so it is 0 — but shifting one an hour earlier
      // crosses back to 2026-07-08 IST and must read as 1.
      const asOf = new Date('2026-07-08T18:00:00.000Z'); // 2026-07-08 23:30 IST
      const expires = new Date('2026-07-08T19:00:00.000Z'); // 2026-07-09 00:30 IST
      expect(calendarDaysUntil(expires, asOf)).toBe(1);
    });

    it('goes negative once expiry is past', () => {
      const asOf = new Date('2026-07-08T06:00:00.000Z');
      const expires = new Date('2026-07-05T06:00:00.000Z');
      expect(calendarDaysUntil(expires, asOf)).toBe(-3);
    });

    it('crosses a month boundary correctly', () => {
      const asOf = new Date('2026-02-26T06:00:00.000Z');
      const expires = new Date('2026-03-05T06:00:00.000Z');
      expect(calendarDaysUntil(expires, asOf)).toBe(7);
    });
  });

  describe('matchingThresholds', () => {
    it('returns nothing beyond the widest rung', () => {
      expect(matchingThresholds(45)).toEqual([]);
      expect(matchingThresholds(31)).toEqual([]);
    });

    it('returns only T-30 inside the month', () => {
      expect(matchingThresholds(30)).toEqual([30]);
      expect(matchingThresholds(8)).toEqual([30]);
    });

    it('returns both rungs inside the week, widest first', () => {
      expect(matchingThresholds(7)).toEqual([30, 7]);
      expect(matchingThresholds(0)).toEqual([30, 7]);
    });
  });

  describe('configuration', () => {
    it('derives the horizon from the rung list', () => {
      expect(MAX_AGREEMENT_EXPIRY_REMINDER_DAYS).toBe(
        Math.max(...AGREEMENT_EXPIRY_REMINDER_THRESHOLD_DAYS),
      );
    });
  });
});
