import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/reportingPeriods.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const periods = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const frozen = (year, month, day = 15) => new Date(Date.UTC(year, month - 1, day, 12));

test('IST current and previous month boundaries in November 2026', () => {
  const now = frozen(2026, 11);
  const current = periods.getReportingRange('THIS_MONTH', now);
  const previous = periods.getReportingRange('LAST_MONTH', now);
  assert.equal(current.start.toISOString(), '2026-10-31T18:30:00.000Z');
  assert.equal(current.end.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(previous.start.toISOString(), '2026-09-30T18:30:00.000Z');
  assert.equal(previous.end.toISOString(), current.start.toISOString());
});

test('December 2026 rolls correctly into January 2027', () => {
  const december = periods.getReportingRange('THIS_MONTH', frozen(2026, 12));
  const january = periods.getReportingRange('THIS_MONTH', frozen(2027, 1));
  assert.equal(december.end.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(january.start.toISOString(), december.end.toISOString());
  assert.equal(january.end.toISOString(), '2027-01-31T18:30:00.000Z');
});

test('current year and arbitrary historical month are available', () => {
  const year = periods.getReportingRange('THIS_YEAR', frozen(2027, 2));
  const historical = periods.getReportingRange('2026-12', frozen(2027, 1));
  assert.equal(year.start.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(year.end.toISOString(), '2027-12-31T18:30:00.000Z');
  assert.equal(historical.start.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(historical.end.toISOString(), '2026-12-31T18:30:00.000Z');
});

test('IST February period lengths handle common and leap years', () => {
  const common = periods.getReportingRange('2027-02', frozen(2027, 2));
  const leap = periods.getReportingRange('2028-02', frozen(2028, 2));
  assert.equal((common.end - common.start) / 86_400_000, 28);
  assert.equal((leap.end - leap.start) / 86_400_000, 29);
  assert.equal(periods.isInReportingPeriod('2028-02-29T18:29:59.999Z', '2028-02', frozen(2028, 2)), true);
  assert.equal(periods.isInReportingPeriod('2028-02-29T18:30:00.000Z', '2028-02', frozen(2028, 2)), false);
});

test('month choices cross the year boundary and reject unknown periods', () => {
  assert.deepEqual(periods.availableReportingMonths(frozen(2027, 1), 3), [
    '2027-01', '2026-12', '2026-11',
  ]);
  assert.equal(periods.getReportingRange('Q3_2026', frozen(2027, 1)).start.toISOString(), '2026-06-30T18:30:00.000Z');
  assert.equal(periods.getReportingRange('unsupported', frozen(2027, 1)), undefined);
  assert.equal(periods.reportingPeriodLabel('2027-01'), 'January 2027');
});
