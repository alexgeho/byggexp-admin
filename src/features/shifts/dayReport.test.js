import { describe, expect, it } from 'vitest';
import {
  dayReportItems, leaveOnDate, receiptsOnDate, summarizeDay, tripCheck, tripDeviationText, tripText,
} from './dayReport';

const H = 3600000;

describe('summarizeDay', () => {
  it('splits the day: normal = total − övertid − OB', () => {
    const day = summarizeDay([{ manualDurationMs: 11 * H, durationMs: 9 * H, overtimeMs: 2 * H, overtimeStatus: 'pending', obMs: 1 * H, obStatus: 'approved' }]);
    expect(day.normalMs).toBe(8 * H);
    expect(day.overtimeMs).toBe(2 * H);
    expect(day.obMs).toBe(1 * H);
    expect(day.overtimeStatus).toBe('pending');
    expect(day.obStatus).toBe('approved');
  });

  it('merges a day across projects; waiting wins, full per diem wins', () => {
    const day = summarizeDay([
      { durationMs: 4 * H, obMs: H, obStatus: 'approved', perDiem: 'half', travelKm: 20, dayNote: 'A' },
      { durationMs: 4 * H, obMs: H, obStatus: 'pending', perDiem: 'full', travelKm: 5, travelMinutes: 30, dayNote: 'A' },
    ]);
    expect(day.obStatus).toBe('pending');
    expect(day.perDiem).toBe('full');
    expect(day.travelKm).toBe(25);
    expect(day.notes).toEqual(['A']);
  });
});

describe('dayReportItems', () => {
  it('leaves out empty lines', () => {
    expect(dayReportItems(summarizeDay([{ durationMs: 0 }]))).toEqual([]);
    const keys = dayReportItems(summarizeDay([{ durationMs: 8 * H, travelMinutes: 90, perDiem: 'half' }]), { receipts: [{}] })
      .map((item) => item.key);
    expect(keys).toEqual(['normal', 'travel', 'perDiem', 'receipts']);
  });

  it('formats with a decimal comma', () => {
    const items = dayReportItems(summarizeDay([{ durationMs: 7.5 * H, travelKm: 12.5 }]));
    expect(items.find((i) => i.key === 'normal').value).toBe('7,5 h');
    expect(items.find((i) => i.key === 'km').value).toBe('13 km');
  });
});

describe('leaveOnDate / receiptsOnDate', () => {
  const leaves = [
    { userId: 'u1', startDate: '2026-10-05', endDate: '2026-10-07', type: 'sick', status: 'pending' },
    { userId: 'u1', startDate: '2026-10-09', endDate: '2026-10-09', type: 'vab', status: 'rejected' },
  ];
  it('finds the request covering the day, not rejected ones', () => {
    expect(leaveOnDate(leaves, 'u1', '2026-10-06')?.type).toBe('sick');
    expect(leaveOnDate(leaves, 'u1', '2026-10-09')).toBeNull();
    expect(leaveOnDate(leaves, 'u2', '2026-10-06')).toBeNull();
  });
  it('matches receipts by worker and date', () => {
    const expenses = [{ userId: 'u1', date: '2026-10-06T00:00:00.000Z' }, { userId: 'u1', date: '2026-10-07' }];
    expect(receiptsOnDate(expenses, 'u1', '2026-10-06')).toHaveLength(1);
  });
});

describe('körjournal trips in Dagens rapport', () => {
  it('collects the trips of the day and writes one line per trip', () => {
    const day = summarizeDay([
      { travelKm: 30, trips: [{ from: 'Hem', to: 'Ekvägen 1', purpose: 'Villa Ek', km: 12.5 }] },
      { trips: [{ to: 'Beijer', km: 0 }] },
    ]);
    expect(day.trips).toHaveLength(2);
    expect(tripText(day.trips[0])).toBe('Hem → Ekvägen 1 · Villa Ek · 12,5 km · Manuell');
    expect(tripText(day.trips[1])).toBe('Beijer');
  });
});

describe('GPS trips', () => {
  it('shows the source: GPS, more km than measured, Manuell', () => {
    const trip = { from: 'Hem', to: 'A', purpose: 'P' };
    expect(tripText({ ...trip, km: 12.3, source: 'gps', gpsKm: 12.3 })).toBe('Hem → A · P · 12,3 km · GPS');
    expect(tripText({ ...trip, km: 30, source: 'gps', gpsKm: 20 })).toBe('Hem → A · P · 30 km · GPS 20 km ↑');
    expect(tripCheck({ km: 22, source: 'gps', gpsKm: 20 })).toBe('gps');
    expect(tripCheck({ km: 4.1, source: 'gps', gpsKm: 3 })).toBe('gps-over');
    expect(tripCheck({ km: 9, source: 'gps' })).toBe('manual');
  });
});

describe('tripDeviationText (route control, owner 05.12)', () => {
  it('km and minutes off the planned route', () => {
    expect(tripDeviationText({ deviation: { km: 7.2, minutes: 19 } })).toBe('Avvikelse +7,2 km · 19 min');
  });
  it('only one of them', () => {
    expect(tripDeviationText({ deviation: { km: 0, minutes: 5 } })).toBe('Avvikelse 5 min');
    expect(tripDeviationText({ deviation: { km: 1.5, minutes: 0 } })).toBe('Avvikelse +1,5 km');
  });
  it('stayed on the route → nothing', () => {
    expect(tripDeviationText({})).toBe('');
    expect(tripDeviationText({ deviation: { km: 0, minutes: 0 } })).toBe('');
  });
});

describe('tripText with the order name (owner 05.12, minimal)', () => {
  const trip = { from: 'A', to: 'B', purpose: 'Leverans', km: 10 };
  it('leaves out a route that only repeats the order', () => {
    expect(tripText(trip, 'A → B')).toBe('Leverans · 10 km · Manuell');
  });
  it('keeps a different route', () => {
    expect(tripText(trip, 'Villa Ek')).toBe('A → B · Leverans · 10 km · Manuell');
  });
});
