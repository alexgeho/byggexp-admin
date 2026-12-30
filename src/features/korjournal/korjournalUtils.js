import { kmLabel } from '@/src/features/shifts/dayReport';

const round1 = (n) => Math.round(n * 10) / 10;

// Source of a körjournal row, written as everywhere else (day report, PDF,
// Excel, app): «GPS», «GPS 10 km ↑» (more km entered than measured), «Manuell».
// `row.check` is the backend's tripCheck.
export function tripSourceLabel(row) {
  if (row?.check === 'gps') return 'GPS';
  if (row?.check === 'gps-over') return `GPS ${kmLabel(Number(row.gpsKm) || 0)} ↑`;
  return 'Manuell';
}

// Totals of the rows on screen, by the report's rule: GPS-confirmed km are the
// measured km (never more than entered), the rest is manual.
export function korjournalTotals(rows = []) {
  const totalKm = round1(rows.reduce((s, r) => s + (Number(r.km) || 0), 0));
  const gpsKm = round1(rows.reduce((s, r) => (
    r.check === 'manual' ? s : s + Math.min(Number(r.km) || 0, Number(r.gpsKm) || 0)
  ), 0));
  return { totalKm, gpsKm, manualKm: round1(totalKm - gpsKm) };
}
