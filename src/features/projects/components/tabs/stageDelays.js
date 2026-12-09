import { getEntityId } from '@/src/utils/entityId';

const dayOf = (v) => (v ? String(v).slice(0, 10) : '');

// Weekdays after `from` up to and including `to` (YYYY-MM-DD); 0 if not later.
export function weekdaysLate(from, to) {
  if (!from || !to || to <= from) return 0;
  let n = 0;
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (d < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) n += 1;
  }
  return n;
}

const peopleOf = (p) => new Set([...(p.workers || []), ...(p.projectAdmins || [])]
  .map((w) => String((w && typeof w === 'object' ? getEntityId(w) : w) || ''))
  .filter(Boolean)).size;

// Each late stage: days past its first planned end × its people × 8 h × the
// stage's cost rate (or the order's).
export function stageDelays(stages, orderCostRate = 0) {
  return (stages || []).flatMap((st) => {
    const days = weekdaysLate(dayOf(st.plannedEndDate), dayOf(st.endDate));
    if (!days) return [];
    const people = peopleOf(st);
    const rate = Number(st.costRatePerHour) || Number(orderCostRate) || 0;
    return [{ id: getEntityId(st), name: st.name, days, people, cost: Math.round(days * people * 8 * rate) }];
  });
}
