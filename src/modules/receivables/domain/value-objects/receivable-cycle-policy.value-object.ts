export const RECEIVABLE_CYCLE_DAY = 3;
export const RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS = 7;
export const RECEIVABLE_TIME_ZONE = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;

export type TimeZoneDateParts = {
  year: number;
  month: number;
  day: number;
};

export function getTimeZoneDateParts(
  date: Date,
  timeZone = RECEIVABLE_TIME_ZONE,
): TimeZoneDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const tokens = formatter.formatToParts(date);
  const year = Number(tokens.find((token) => token.type === 'year')?.value);
  const month = Number(tokens.find((token) => token.type === 'month')?.value);
  const day = Number(tokens.find((token) => token.type === 'day')?.value);
  return { year, month, day };
}

export function toUtcDay(parts: TimeZoneDateParts): Date {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0));
}

export function daysInMonth(parts: Pick<TimeZoneDateParts, 'year' | 'month'>) {
  return new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
}

export function remainingDaysInMonth(
  date: Date,
  timeZone = RECEIVABLE_TIME_ZONE,
) {
  const parts = getTimeZoneDateParts(date, timeZone);
  return daysInMonth(parts) - parts.day;
}

export function shiftMonth(
  parts: Pick<TimeZoneDateParts, 'year' | 'month'>,
  monthOffset: number,
): Pick<TimeZoneDateParts, 'year' | 'month'> {
  const zeroIndexedMonth = parts.month - 1 + monthOffset;
  const year = parts.year + Math.floor(zeroIndexedMonth / 12);
  const month = ((zeroIndexedMonth % 12) + 12) % 12;
  return { year, month: month + 1 };
}

export function buildCycleDate(
  parts: Pick<TimeZoneDateParts, 'year' | 'month'>,
  cycleDay = RECEIVABLE_CYCLE_DAY,
) {
  return new Date(Date.UTC(parts.year, parts.month - 1, cycleDay, 0, 0, 0));
}

export function computeFirstRecurringDueDate(
  anchorPaidAt: Date,
  cycleDay = RECEIVABLE_CYCLE_DAY,
  shortMonthThresholdDays = RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
) {
  const parts = getTimeZoneDateParts(anchorPaidAt);
  const monthOffset =
    remainingDaysInMonth(anchorPaidAt) < shortMonthThresholdDays ? 2 : 1;
  return buildCycleDate(shiftMonth(parts, monthOffset), cycleDay);
}

export function addRecurringCycleMonths(
  firstRecurringDueAt: Date,
  offset: number,
  cycleDay = RECEIVABLE_CYCLE_DAY,
) {
  const parts = getTimeZoneDateParts(firstRecurringDueAt);
  return buildCycleDate(shiftMonth(parts, offset), cycleDay);
}

export function calendarDayDiffInTimeZone(
  left: Date,
  right: Date,
  timeZone = RECEIVABLE_TIME_ZONE,
) {
  const leftDay = toUtcDay(getTimeZoneDateParts(left, timeZone)).getTime();
  const rightDay = toUtcDay(getTimeZoneDateParts(right, timeZone)).getTime();
  return Math.round((leftDay - rightDay) / DAY_MS);
}

