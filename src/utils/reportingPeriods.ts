const REPORTING_TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export interface ReportingRange {
  start: Date;
  end: Date;
}

function istCalendarParts(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: REPORTING_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value),
  };
}

function istMonthStart(year: number, month: number): Date {
  // IST has no daylight-saving transitions; convert its midnight to UTC.
  return new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS);
}

function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  const absoluteMonth = year * 12 + month - 1 + offset;
  const shiftedYear = Math.floor(absoluteMonth / 12);
  return { year: shiftedYear, month: absoluteMonth - shiftedYear * 12 + 1 };
}

export function getReportingRange(period: string, now = new Date()): ReportingRange | null | undefined {
  const key = period.trim().toUpperCase();
  if (key === 'ALL' || key === 'ALL_TIME') return null;

  const { year, month } = istCalendarParts(now);
  const thisMonth = istMonthStart(year, month);
  const nextMonthParts = shiftMonth(year, month, 1);
  const nextMonth = istMonthStart(nextMonthParts.year, nextMonthParts.month);

  if (key === 'THIS_MONTH') return { start: thisMonth, end: nextMonth };
  if (key === 'LAST_MONTH') {
    const previousParts = shiftMonth(year, month, -1);
    return { start: istMonthStart(previousParts.year, previousParts.month), end: thisMonth };
  }
  if (key === 'THIS_YEAR') {
    return { start: istMonthStart(year, 1), end: istMonthStart(year + 1, 1) };
  }
  if (key === 'THIS_QUARTER') {
    const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
    return { start: istMonthStart(year, quarterStartMonth), end: istMonthStart(year, quarterStartMonth + 3) };
  }
  if (key === '7DAYS' || key === 'LAST_7_DAYS') {
    return { start: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), end: new Date(now.getTime() + 1) };
  }
  const rollingDays = key === '30_DAYS' || key === '30DAYS' || key === 'LAST_30_DAYS'
    ? 30
    : key === '60_DAYS'
      ? 60
      : key === '90_DAYS'
        ? 90
        : null;
  if (rollingDays !== null) {
    return { start: new Date(now.getTime() - rollingDays * 24 * 60 * 60 * 1000), end: new Date(now.getTime() + 1) };
  }

  const monthMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (monthMatch) {
    const selectedYear = Number(monthMatch[1]);
    const selectedMonth = Number(monthMatch[2]);
    const next = shiftMonth(selectedYear, selectedMonth, 1);
    return {
      start: istMonthStart(selectedYear, selectedMonth),
      end: istMonthStart(next.year, next.month),
    };
  }

  const quarterMatch = /^Q([1-4])_(\d{4})$/.exec(key);
  if (quarterMatch) {
    const quarter = Number(quarterMatch[1]);
    const selectedYear = Number(quarterMatch[2]);
    const startMonth = (quarter - 1) * 3 + 1;
    return {
      start: istMonthStart(selectedYear, startMonth),
      end: istMonthStart(selectedYear, startMonth + 3),
    };
  }

  return undefined;
}

export function isInReportingPeriod(value: string | Date | null | undefined, period: string, now = new Date()): boolean {
  if (!value) return false;
  const range = getReportingRange(period, now);
  if (range === null) return true;
  if (!range) return false;
  const instant = value instanceof Date ? value : new Date(value);
  const timestamp = instant.getTime();
  return Number.isFinite(timestamp) && timestamp >= range.start.getTime() && timestamp < range.end.getTime();
}

export function availableReportingMonths(now = new Date(), count = 12): string[] {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('count must be a positive integer');
  const { year, month } = istCalendarParts(now);
  return Array.from({ length: count }, (_, index) => {
    const period = shiftMonth(year, month, -index);
    return `${period.year}-${String(period.month).padStart(2, '0')}`;
  });
}

export function reportingPeriodLabel(period: string): string {
  if (period === 'ALL') return 'All time';
  if (period === 'THIS_MONTH') return 'This month';
  if (period === 'LAST_MONTH') return 'Last month';
  if (period === 'THIS_YEAR') return 'This year';
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(period);
  if (!monthMatch) return period;
  const year = Number(monthMatch[1]);
  const month = Number(monthMatch[2]);
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

export function currentReportingYear(now = new Date()): number {
  return istCalendarParts(now).year;
}
