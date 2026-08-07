/**
 * Advance-warning cadence for lapsing agreement windows.
 *
 * Contracting-owned on purpose. Receivables has an equivalent
 * `calendarDayDiffInTimeZone`, but importing it would add a new
 * `contracting → @receivables/domain/value-objects` edge, and
 * `.dependency-cruiser.cjs` exempts only `index.ts` / `index-contracts.ts` /
 * `*-read.module.ts` from `no-cross-module-internals` — whose ceiling
 * `test/architecture.spec.ts` pins at 262. Reminder cadence is a contracting
 * policy anyway, not a billing one.
 */

const DAY_MS = 86_400_000;

/** India has no DST, so a calendar-day floor difference is exact. */
export const AGREEMENT_REMINDER_TIME_ZONE = 'Asia/Kolkata';

/**
 * Reminder rungs, descending. A row fires at the SMALLEST rung it has newly
 * entered, so ordering here is documentation rather than logic — but keep it
 * descending so the list reads as an escalation.
 */
export const AGREEMENT_EXPIRY_REMINDER_THRESHOLD_DAYS = [30, 7] as const;

/** Derived so adding a T-60 rung is one edit, not two. */
export const MAX_AGREEMENT_EXPIRY_REMINDER_DAYS = Math.max(
  ...AGREEMENT_EXPIRY_REMINDER_THRESHOLD_DAYS,
);

/** The calendar date `instant` falls on, in `timeZone`. */
function toZonedDay(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');
  return Date.UTC(get('year'), get('month') - 1, get('day'));
}

/**
 * Whole calendar days from `asOf` to `expiresAt`, both floored to their IST
 * calendar day. Negative once expiry is past.
 *
 * Never a plain `(a - b) / DAY_MS`: that measures elapsed time, not calendar
 * days, so a 23:30 → 00:30 pair one minute apart across midnight would read as
 * zero days when the answer is one.
 */
export function calendarDaysUntil(
  expiresAt: Date,
  asOf: Date,
  timeZone = AGREEMENT_REMINDER_TIME_ZONE,
): number {
  return Math.round(
    (toZonedDay(expiresAt, timeZone) - toZonedDay(asOf, timeZone)) / DAY_MS,
  );
}

/**
 * Every rung this row currently satisfies, descending. `daysRemaining` of 20
 * yields `[30]`; 5 yields `[30, 7]` (a born-late agreement has entered both);
 * 40 yields `[]`.
 */
export function matchingThresholds(daysRemaining: number): number[] {
  return AGREEMENT_EXPIRY_REMINDER_THRESHOLD_DAYS.filter(
    (threshold) => daysRemaining <= threshold,
  ).sort((a, b) => b - a);
}
