// Owner 30.12: a table keeps the sort the user picked — leave the page,
// come back, same order. One memory for every AdminTable, kept per page
// (ids in the path collapsed) and per table (its column keys).

const PREFIX = 'admin-table-sort:';
const ID_SEGMENT = /^(?:[0-9a-f]{24}|\d+|[0-9a-f-]{36})$/i;

export const columnSortKey = (column) => {
  if (!column) return null;
  if (column.key !== undefined && column.key !== null) return String(column.key);
  const { dataIndex } = column;
  if (Array.isArray(dataIndex)) return dataIndex.join('.');
  return dataIndex !== undefined && dataIndex !== null ? String(dataIndex) : null;
};

export const sortStorageKey = (pathname, columns) => {
  const path = String(pathname || '')
    .split('/')
    .map((seg) => (ID_SEGMENT.test(seg) ? ':id' : seg))
    .join('/');
  const cols = (columns || []).map(columnSortKey).filter(Boolean).join(',');
  return `${PREFIX}${path}|${cols}`;
};

export const readSort = (key) => {
  if (typeof window === 'undefined') return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || 'null');
    return saved && typeof saved === 'object' ? saved : null;
  } catch {
    return null;
  }
};

export const writeSort = (key, sort) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(sort));
  } catch {
    // storage full / private mode: the sort just isn't remembered
  }
};

// antd hands back one sorter or (multi-sort) a list; we keep the first.
export const sortFromSorter = (sorter) => {
  const first = Array.isArray(sorter) ? sorter.find((s) => s?.order) : sorter;
  if (!first?.order) return { columnKey: null, order: null };
  return {
    columnKey: first.columnKey != null ? String(first.columnKey) : columnSortKey(first.column),
    order: first.order,
  };
};

// Controlled sortOrder for every sortable column once a sort is known.
export const applySort = (columns, sort) => {
  if (!sort) return columns;
  return columns.map((column) => {
    if (!column.sorter || column.sortOrder !== undefined) return column;
    const order = sort.columnKey && columnSortKey(column) === sort.columnKey ? sort.order : null;
    return { ...column, sortOrder: order };
  });
};
