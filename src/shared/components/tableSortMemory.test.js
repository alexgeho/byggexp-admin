// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  sortStorageKey, readSort, writeSort, sortFromSorter, applySort, columnSortKey,
} from './tableSortMemory';

describe('table sort memory (owner 30.12)', () => {
  beforeEach(() => window.localStorage.clear());

  it('keys by page with ids collapsed and by the table columns', () => {
    const cols = [{ key: 'name' }, { dataIndex: ['a', 'b'] }];
    expect(sortStorageKey('/company/projects/6a6624b511e14c117d0f9491', cols))
      .toBe(sortStorageKey('/company/projects/6a6624b511e14c117d0f9999', cols));
    expect(sortStorageKey('/company/users', cols)).toContain('name,a.b');
  });

  it('remembers and restores the chosen sort', () => {
    const key = sortStorageKey('/company/users', [{ key: 'name' }]);
    writeSort(key, sortFromSorter({ columnKey: 'name', order: 'descend' }));
    expect(readSort(key)).toEqual({ columnKey: 'name', order: 'descend' });
  });

  it('applies the sort to sortable columns only, others to null', () => {
    const cols = [
      { key: 'name', sorter: () => 0 },
      { dataIndex: 'email', sorter: () => 0 },
      { key: 'actions' },
      { key: 'fixed', sorter: () => 0, sortOrder: 'ascend' },
    ];
    const out = applySort(cols, { columnKey: 'email', order: 'ascend' });
    expect(out.map((c) => c.sortOrder)).toEqual([null, 'ascend', undefined, 'ascend']);
    expect(applySort(cols, null)).toBe(cols);
  });

  it('a cleared sort is remembered as no sort', () => {
    expect(sortFromSorter({ columnKey: 'name', order: undefined })).toEqual({ columnKey: null, order: null });
    expect(columnSortKey({ dataIndex: 'x' })).toBe('x');
  });
});
