// Client-side column sorters for antd tables (owner 11.12: every column of a
// document list sorts, not only «No.»). Empty values always go last.

const isEmpty = (value) => value === null || value === undefined || value === '';

const compareWithEmptyLast = (a, b, compare) => {
  if (isEmpty(a) && isEmpty(b)) return 0;
  if (isEmpty(a)) return 1;
  if (isEmpty(b)) return -1;
  return compare(a, b);
};

const read = (record, getter) => (typeof getter === 'function' ? getter(record) : record?.[getter]);

export const byText = (getter) => (a, b) => compareWithEmptyLast(
  String(read(a, getter) ?? '').trim() || null,
  String(read(b, getter) ?? '').trim() || null,
  (x, y) => x.localeCompare(y, 'sv', { sensitivity: 'base', numeric: true }),
);

export const byNumber = (getter) => (a, b) => compareWithEmptyLast(
  read(a, getter),
  read(b, getter),
  (x, y) => Number(x) - Number(y),
);

// ISO dates (YYYY-MM-DD or full timestamps) compare correctly as strings.
export const byDate = (getter) => (a, b) => compareWithEmptyLast(
  read(a, getter),
  read(b, getter),
  (x, y) => String(x).localeCompare(String(y)),
);

// Default sorter for any AdminTable column (owner 11.12: every column of every
// entity list sorts). Reads the column's dataIndex (or key); numbers compare as
// numbers, everything else as text (ISO dates sort correctly as text).
const readPath = (record, path) => (Array.isArray(path)
  ? path.reduce((value, part) => (value == null ? value : value[part]), record)
  : record?.[path]);

const flatten = (value) => {
  if (value == null) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(flatten).join(' ');
  if (typeof value === 'object') {
    return String(value.name ?? value.title ?? value.companyName ?? value.label
      ?? [value.firstName, value.lastName].filter(Boolean).join(' '));
  }
  return String(value);
};

export const autoSorter = (column) => {
  const path = column?.dataIndex ?? column?.key;
  if (path === undefined || path === null || path === '') return null;
  return (a, b) => {
    const x = flatten(readPath(a, path));
    const y = flatten(readPath(b, path));
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    const numX = typeof x === 'string' && /^-?\d+([.,]\d+)?$/.test(x.trim()) ? Number(x.replace(',', '.')) : null;
    const numY = typeof y === 'string' && /^-?\d+([.,]\d+)?$/.test(y.trim()) ? Number(y.replace(',', '.')) : null;
    if (numX !== null && numY !== null) return numX - numY;
    return compareWithEmptyLast(
      String(x ?? '').trim() || null,
      String(y ?? '').trim() || null,
      (p, q) => p.localeCompare(q, 'sv', { sensitivity: 'base', numeric: true }),
    );
  };
};
