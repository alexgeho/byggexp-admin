// Pure helpers for the sub-project Gantt of an order (owner 09.12): a big order
// (build a house) split into sub-projects (concrete, frame, carpentry,
// electrics…), each with its own start and end date.
import { parseDay } from './goalTimeline';

const DAY = 86400000;

export const dayOf = (d) => (d ? String(d).slice(0, 10) : '');
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// The day after a 'YYYY-MM-DD' date: the next stage starts the day after the
// previous one ends (owner 09.12). '' when there is no date.
export const nextDay = (d) => {
  const t = parseDay(dayOf(d));
  return t == null ? '' : iso(t + DAY);
};

// One colour per stage so neighbouring bars are told apart (owner 09.12).
export const STAGE_COLORS = ['#2f6fed', '#e8590c', '#12b886', '#7048e8', '#f59f00', '#0c8599', '#d6336c', '#5c940d'];
export const stageColor = (i) => STAGE_COLORS[i % STAGE_COLORS.length];

// Sub-project → the { startDate, endDate } shape the shared timeline helpers use.
export const asStage = (p) => ({ startDate: dayOf(p.beginningDate), endDate: dayOf(p.endDate) });

// Axis ticks with dates (not weeks): every 7 days for a short order, month
// starts for a long one. Each tick: { key, left%, label }.
export const dateTicks = (bounds, locale = 'sv-SE') => {
  if (!bounds) return [];
  const pos = (t) => ((t - bounds.min) / DAY / bounds.totalDays) * 100;
  const ticks = [];
  if (bounds.totalDays <= 62) {
    for (let t = bounds.min; t <= bounds.max; t += 7 * DAY) {
      ticks.push({ key: t, left: pos(t), label: new Date(t).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }) });
    }
    return ticks;
  }
  const d = new Date(bounds.min);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  while (t <= bounds.max) {
    if (t >= bounds.min) {
      ticks.push({ key: t, left: pos(t), label: new Date(t).toLocaleDateString(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
    }
    const m = new Date(t);
    t = Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1);
  }
  return ticks;
};

// A sub-project's end moved from oldEnd to newEnd: the sub-projects that start
// on/after the old end move by the same number of days. Returns
// [{ id, beginningDate, endDate }] for those (empty when nothing follows).
export const followingShift = (subs, id, oldEnd, newEnd) => {
  const from = parseDay(oldEnd);
  const to = parseDay(newEnd);
  if (from == null || to == null || from === to) return [];
  const delta = to - from;
  return subs
    .filter((p) => String(p._id) !== String(id))
    .filter((p) => {
      const s = parseDay(dayOf(p.beginningDate));
      return s != null && s >= from;
    })
    .map((p) => {
      const s = parseDay(dayOf(p.beginningDate));
      const e = parseDay(dayOf(p.endDate));
      return { id: p._id, beginningDate: iso(s + delta), endDate: e == null ? '' : iso(e + delta) };
    });
};

export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY);
