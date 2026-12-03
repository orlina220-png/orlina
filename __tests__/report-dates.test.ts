import { describe, expect, it } from 'vitest';
import { cairoDateKey, cairoDayStart, excelCairoDate, nextReportDate, validReportDate } from '../lib/report-dates';

describe('Cairo report dates', () => {
  it('rejects impossible dates and advances across month and year boundaries', () => {
    expect(validReportDate('2025-02-29')).toBe(false);
    expect(validReportDate('2024-02-29')).toBe(true);
    expect(validReportDate('not-a-date')).toBe(false);
    expect(nextReportDate('2025-12-31')).toBe('2026-01-01');
  });
  it('uses Cairo midnight rather than UTC midnight for day filtering', () => {
    expect(cairoDayStart('2025-07-15').toISOString()).toBe('2025-07-14T21:00:00.000Z');
    const start = cairoDayStart('2025-07-15');
    expect(cairoDateKey(start)).toBe('2025-07-15');
    expect(cairoDateKey(new Date(start.getTime() - 1))).toBe('2025-07-14');
  });
  it('includes the entire local day across short and long daylight-saving days', () => {
    expect(cairoDayStart('2025-04-26').getTime() - cairoDayStart('2025-04-25').getTime()).toBe(23 * 60 * 60 * 1000);
    expect(cairoDayStart('2025-10-31').getTime() - cairoDayStart('2025-10-30').getTime()).toBe(25 * 60 * 60 * 1000);
  });
  it('writes Cairo wall-clock dates as typed Excel dates', () => {
    expect(excelCairoDate(new Date('2025-07-14T22:30:00Z')).toISOString()).toBe('2025-07-15T01:30:00.000Z');
  });
});
