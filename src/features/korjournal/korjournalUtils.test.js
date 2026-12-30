import { describe, expect, it } from 'vitest';
import { korjournalTotals, tripSourceLabel } from './korjournalUtils';

describe('körjournal page', () => {
  it('writes the source as the report does', () => {
    expect(tripSourceLabel({ check: 'gps', gpsKm: 12 })).toBe('GPS');
    expect(tripSourceLabel({ check: 'gps-over', gpsKm: 10 })).toBe('GPS 10 km ↑');
    expect(tripSourceLabel({ check: 'manual' })).toBe('Manuell');
  });

  it('counts GPS km as measured, never more than entered', () => {
    expect(korjournalTotals([
      { km: 20, gpsKm: 12, check: 'gps-over' },
      { km: 8, gpsKm: 9, check: 'gps' },
      { km: 5.5, gpsKm: null, check: 'manual' },
    ])).toEqual({ totalKm: 33.5, gpsKm: 20, manualKm: 13.5 });
    expect(korjournalTotals([])).toEqual({ totalKm: 0, gpsKm: 0, manualKm: 0 });
  });
});
