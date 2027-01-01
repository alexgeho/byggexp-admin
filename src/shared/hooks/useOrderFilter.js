import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '@/src/i18n/LanguageProvider';

// «Alla order» filter of a list whose rows carry `projectId` (owner 01.01:
// Inköpsfakturor, Utlägg). Client-side: the options are the orders that have
// rows, each with its count, like the status filter; the choice is remembered
// per page in localStorage, like the table sort (tableSortMemory.js).

export const ALL_ORDERS = 'all';
const PREFIX = 'admin-table-filter:';

export const orderOf = (row) => (row?.projectId ? String(row.projectId) : '');

export const filterByOrder = (rows, order) => (
  !order || order === ALL_ORDERS ? rows : rows.filter((row) => orderOf(row) === order)
);

// `rows` — the list already narrowed by the other filters (status), so the
// counts say how many rows each choice will show. `allRows` — the whole list:
// every order that has a row stays in the dropdown, even at 0.
export const orderFilterOptions = (allRows, rows, names, allLabel) => {
  const count = rows.reduce((acc, row) => {
    const id = orderOf(row);
    if (id) acc[id] = (acc[id] || 0) + 1;
    return acc;
  }, {});
  const ids = [...new Set(allRows.map(orderOf).filter(Boolean))];
  const orders = ids
    .map((id) => ({ value: id, label: names[id] || '—', count: count[id] || 0 }))
    .sort((a, b) => a.label.localeCompare(b.label, 'sv'));
  return [{ value: ALL_ORDERS, label: allLabel, count: rows.length }, ...orders];
};

const readStored = (key) => {
  try {
    return window.localStorage.getItem(key) || ALL_ORDERS;
  } catch {
    return ALL_ORDERS;
  }
};

export default function useOrderFilter(allRows, rows, names, { loaded = true } = {}) {
  const t = useT();
  const pathname = usePathname();
  const key = `${PREFIX}${pathname}|order`;
  const [value, setValue] = useState(ALL_ORDERS);
  useEffect(() => { setValue(readStored(key)); }, [key]);

  const onChange = useCallback((next) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // storage full / private mode: the choice just isn't remembered
    }
  }, [key]);

  // A remembered order that no longer has rows (deleted, moved) → «Alla order».
  const current = value !== ALL_ORDERS && loaded && !allRows.some((row) => orderOf(row) === value)
    ? ALL_ORDERS
    : value;

  const options = useMemo(
    () => orderFilterOptions(allRows, rows, names, t('All projects')),
    [allRows, rows, names, t],
  );

  return { value: current, onChange, options };
}
