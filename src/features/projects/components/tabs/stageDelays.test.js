import { describe, expect, it } from 'vitest';
import { stageDelays, weekdaysLate } from './stageDelays';

describe('stage delays', () => {
  it('counts weekdays past the planned end', () => {
    expect(weekdaysLate('2027-01-08', '2027-01-13')).toBe(3); // Fri → Wed: Mon, Tue, Wed
    expect(weekdaysLate('2027-01-08', '2027-01-08')).toBe(0);
    expect(weekdaysLate('2027-01-08', '2027-01-05')).toBe(0);
  });

  it('prices a late stage: days × people × 8 h × rate', () => {
    const rows = stageDelays([
      { _id: 'a', name: 'Stomme', plannedEndDate: '2027-01-08', endDate: '2027-01-13', workers: ['1', '2'], projectAdmins: ['2'] },
      { _id: 'b', name: 'El', plannedEndDate: '2027-01-08', endDate: '2027-01-08', workers: ['1'] },
    ], 400);
    expect(rows).toEqual([{ id: 'a', name: 'Stomme', days: 3, people: 2, cost: 3 * 2 * 8 * 400 }]);
  });
});
