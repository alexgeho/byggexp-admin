import { describe, it, expect, vi } from 'vitest';
import dayjs from 'dayjs';
import { fmt, isoWeek, netDayHours, periodRange } from './hoursUtils';

describe('fmt (sv decimal, 1dp)', () => {
  it('uses a comma separator', () => {
    expect(fmt(1.5)).toBe('1,5');
    expect(fmt(1.234)).toBe('1,2'); // rounded to 1dp
    expect(fmt(8.72)).toBe('8,7');
  });
  it('renders whole numbers without decimals', () => {
    expect(fmt(2)).toBe('2');
  });
  it('is null-safe', () => {
    expect(fmt(null)).toBe('');
    expect(fmt(undefined)).toBe('');
  });
});

describe('isoWeek', () => {
  it('week containing the year\'s first Thursday is week 1', () => {
    expect(isoWeek(dayjs('2026-01-01'))).toBe(1); // Thu
  });
  it('the following Monday is week 2', () => {
    expect(isoWeek(dayjs('2026-01-05'))).toBe(2);
  });
});

describe('netDayHours (unpaid lunch)', () => {
  it('is a no-op when lunch is 0', () => {
    expect(netDayHours(8, 0)).toBe(8);
    expect(netDayHours(3, 0)).toBe(3);
  });
  it('deducts lunch on full days (raw >= threshold)', () => {
    expect(netDayHours(8, 1, 6)).toBe(7);
    expect(netDayHours(6, 1, 6)).toBe(5); // exactly at threshold still deducts
  });
  it('does not deduct on short days below the threshold', () => {
    expect(netDayHours(3, 1, 6)).toBe(3);
    expect(netDayHours(5.5, 1, 6)).toBe(5.5);
  });
  it('never goes below zero', () => {
    expect(netDayHours(6, 8, 6)).toBe(0);
  });
  it('handles fractional lunch and null-ish input', () => {
    expect(netDayHours(8, 0.5, 6)).toBe(7.5);
    expect(netDayHours(null, 1, 6)).toBe(0);
  });
});

describe('periodRange', () => {
  it('custom mode returns the provided range', () => {
    const from = dayjs('2026-03-01');
    const to = dayjs('2026-03-31');
    const [start, end] = periodRange('custom', { from, to });
    expect(start).toBe(from);
    expect(end).toBe(to);
  });

  it('2-week mode spans 14 days', () => {
    const [start, end] = periodRange('2w', null, 0);
    expect(end.diff(start, 'day')).toBe(13);
  });

  it('2 weeks = last Monday-week + this week, Mon–Sun (owner 22.12)', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 22, 10, 0)); // Tue 22 Dec 2026
      let [start, end] = periodRange('2w', null, 0);
      expect(start.format('YYYY-MM-DD')).toBe('2026-12-14'); expect(start.day()).toBe(1);
      expect(end.format('YYYY-MM-DD')).toBe('2026-12-27'); expect(end.day()).toBe(0);
      [start, end] = periodRange('2w', null, 1);
      expect(start.format('YYYY-MM-DD')).toBe('2026-12-28');
      expect(end.format('YYYY-MM-DD')).toBe('2027-01-10');
      vi.setSystemTime(new Date(2026, 11, 27, 22, 0)); // Sunday
      [start] = periodRange('2w', null, 0);
      expect(start.format('YYYY-MM-DD')).toBe('2026-12-14');
      vi.setSystemTime(new Date(2026, 11, 28, 6, 0)); // Monday
      [start] = periodRange('2w', null, 0);
      expect(start.format('YYYY-MM-DD')).toBe('2026-12-21');
    } finally {
      vi.useRealTimers();
    }
  });

  it('month = the last month up to today', () => {
    const [start, end] = periodRange('month', null, 0);
    expect(end.format('YYYY-MM-DD')).toBe(dayjs().format('YYYY-MM-DD'));
    expect(start.format('YYYY-MM-DD')).toBe(dayjs().subtract(1, 'month').add(1, 'day').format('YYYY-MM-DD'));
  });

  it('month steps a whole month with the arrows', () => {
    const [, end] = periodRange('month', null, -1);
    expect(end.format('YYYY-MM-DD')).toBe(dayjs().subtract(1, 'month').format('YYYY-MM-DD'));
  });
});

