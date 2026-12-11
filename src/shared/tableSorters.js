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
