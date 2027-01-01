import { describe, expect, it } from 'vitest';
import { filterByOrder, orderFilterOptions } from './useOrderFilter';

const rows = [
  { _id: 1, projectId: 'a', status: 'paid' },
  { _id: 2, projectId: 'a', status: 'registered' },
  { _id: 3, projectId: 'b', status: 'registered' },
  { _id: 4, projectId: null, status: 'paid' },
];
const names = { a: 'Östra', b: 'Aspen' };

describe('order filter', () => {
  it('filters rows by order, «all» keeps every row', () => {
    expect(filterByOrder(rows, 'a').map((r) => r._id)).toEqual([1, 2]);
    expect(filterByOrder(rows, 'all')).toBe(rows);
  });

  it('lists orders that have rows, sorted, counted on the other filter', () => {
    const paid = rows.filter((r) => r.status === 'paid');
    expect(orderFilterOptions(rows, paid, names, 'Alla order')).toEqual([
      { value: 'all', label: 'Alla order', count: 2 },
      { value: 'b', label: 'Aspen', count: 0 },
      { value: 'a', label: 'Östra', count: 1 },
    ]);
  });
});
