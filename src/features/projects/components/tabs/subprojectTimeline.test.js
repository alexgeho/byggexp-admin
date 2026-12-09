import { describe, expect, it } from 'vitest';
import { asStage, dateTicks, daysBetween, followingShift, nextDay, stageColor } from './subprojectTimeline';
import { timelineBounds } from './goalTimeline';

const subs = [
  { _id: 'a', beginningDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-10T00:00:00.000Z' },
  { _id: 'b', beginningDate: '2026-12-11T00:00:00.000Z', endDate: '2026-12-20T00:00:00.000Z' },
  { _id: 'c', beginningDate: '2026-12-21T00:00:00.000Z', endDate: '2027-01-05T00:00:00.000Z' },
  { _id: 'early', beginningDate: '2026-12-02T00:00:00.000Z', endDate: '2026-12-04T00:00:00.000Z' },
];

describe('followingShift', () => {
  it('moves every sub-project that starts after the old end by the same days', () => {
    expect(followingShift(subs, 'a', '2026-12-10', '2026-12-13')).toEqual([
      { id: 'b', beginningDate: '2026-12-14', endDate: '2026-12-23' },
      { id: 'c', beginningDate: '2026-12-24', endDate: '2027-01-08' },
    ]);
  });
  it('moves earlier too, and nothing when the end did not change', () => {
    expect(followingShift(subs, 'b', '2026-12-20', '2026-12-18')).toEqual([
      { id: 'c', beginningDate: '2026-12-19', endDate: '2027-01-03' },
    ]);
    expect(followingShift(subs, 'b', '2026-12-20', '2026-12-20')).toEqual([]);
  });
  it('counts days', () => {
    expect(daysBetween('2026-12-10', '2026-12-13')).toBe(3);
  });
});

describe('dateTicks', () => {
  it('labels a short order with dates every 7 days, a long one with months', () => {
    const short = timelineBounds([asStage(subs[0]), asStage(subs[1])]);
    expect(dateTicks(short).map((x) => x.left)).toEqual([0, 35, 70]);
    const long = timelineBounds([{ startDate: '2026-12-15', endDate: '2027-04-10' }]);
    expect(dateTicks(long)).toHaveLength(4);
  });
});

describe('nextDay / stageColor', () => {
  it('starts the next stage the day after, across months', () => {
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2026-12-23T00:00:00.000Z')).toBe('2026-12-24');
    expect(nextDay('')).toBe('');
  });
  it('gives neighbouring stages different colours', () => {
    expect(stageColor(0)).not.toBe(stageColor(1));
    expect(stageColor(8)).toBe(stageColor(0));
  });
});
