// Swedish public holidays plus the eves that are days off in construction
// (julafton, nyårsafton, midsommarafton). The hours grid treats them like
// Saturday/Sunday: grey, no planned hours (owner 2026-12-30). Same list as the
// backend (src/common/swedish-holidays.ts).

const cache = new Map();

const key = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const shift = (y, m, d, days) => new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);

export function easterSunday(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
}

export function swedishDaysOff(y) {
  if (cache.has(y)) return cache.get(y);
  const [em, ed] = easterSunday(y);
  let midsummerEve = 19;
  while (new Date(Date.UTC(y, 5, midsummerEve)).getUTCDay() !== 5) midsummerEve += 1;
  const allSaints = shift(y, 10, 31, (6 - new Date(Date.UTC(y, 9, 31)).getUTCDay() + 7) % 7);
  const set = new Set([
    key(y, 1, 1), key(y, 1, 6),
    shift(y, em, ed, -2), key(y, em, ed), shift(y, em, ed, 1),
    key(y, 5, 1), shift(y, em, ed, 39), shift(y, em, ed, 49),
    key(y, 6, 6), key(y, 6, midsummerEve), key(y, 6, midsummerEve + 1),
    allSaints,
    key(y, 12, 24), key(y, 12, 25), key(y, 12, 26), key(y, 12, 31),
  ]);
  cache.set(y, set);
  return set;
}

export function isSwedishDayOff(date) {
  const y = Number(String(date).slice(0, 4));
  if (!Number.isFinite(y)) return false;
  return swedishDaysOff(y).has(String(date).slice(0, 10));
}
