import { Tag, Typography } from 'antd';
import { useLanguage } from '@/src/i18n/LanguageProvider';
import { leaveTypeLabel } from '@/src/features/leave/leaveTypes';
import { dayReportItems, tripCheck, tripDeviationText, tripText } from '@/src/features/shifts/dayReport';
import TripDeviationMap from '@/src/features/shifts/components/TripDeviationMap';

const STATUS_LABELS = { pending: 'Awaiting', approved: 'Approved' };

const itemValue = (item, t, lang) => {
  if (item.key === 'leave') return leaveTypeLabel(item.leaveType, lang);
  if (item.key === 'perDiem') return t(item.value);
  return item.value ?? item.count;
};

// "Normal 8 h · Övertid 2 h (Väntar) · Restid 1 h · …" — for a cell's title.
export function dayReportText(day, extras, t, lang) {
  const parts = dayReportItems(day, extras).map((item) => {
    const status = item.status && STATUS_LABELS[item.status] ? ` (${t(STATUS_LABELS[item.status])})` : '';
    return `${t(item.label)} ${itemValue(item, t, lang)}${status}`;
  });
  const trips = (day.trips || []).map((trip) => [tripText(trip), tripDeviationText(trip)].filter(Boolean).join(' · '));
  return [...parts, ...trips, ...day.notes].join(' · ');
}

// Dagens rapport for one worker and day: every line that reaches the
// lönespecifikation, empty ones left out. Photos and receipts link to where
// they are (`photosHref` / `receiptsHref`). A trip that left its planned route
// gets a red «Avvikelse» tag and, with `withMap`, the map (`plannedRoute`: the
// order's route, owner 05.12).
export default function DayReport({ day, leave = null, receipts = [], photosHref, receiptsHref, withMap = false, plannedRoute = null, orderName = '' }) {
  const { t, lang } = useLanguage();
  const items = dayReportItems(day, { leave, receipts });
  const trips = (day.trips || [])
    .map((trip) => ({
      text: tripText(trip, orderName),
      over: tripCheck(trip) === 'gps-over',
      deviation: tripDeviationText(trip),
      points: Array.isArray(trip?.deviation?.points) ? trip.deviation.points : [],
    }))
    .filter((trip) => trip.text);
  if (!items.length && !day.notes.length && !trips.length) return null;
  const hrefs = { photos: photosHref, receipts: receiptsHref };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16, rowGap: 4 }}>
        {items.map((item) => {
          const value = itemValue(item, t, lang);
          const href = hrefs[item.key];
          return (
            <span key={item.key} style={{ whiteSpace: 'nowrap' }}>
              <Typography.Text type="secondary">{t(item.label)}</Typography.Text>{' '}
              {href ? (
                <Typography.Link href={href} onClick={(e) => e.stopPropagation()}>{value}</Typography.Link>
              ) : (
                <Typography.Text style={item.color ? { color: item.color } : undefined}>{value}</Typography.Text>
              )}
              {item.status && STATUS_LABELS[item.status] ? (
                <Typography.Text type="secondary">{` · ${t(STATUS_LABELS[item.status])}`}</Typography.Text>
              ) : null}
            </span>
          );
        })}
      </div>
      {trips.map((trip, i) => (
        <div key={`${i}-${trip.text}`} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span>
            <Typography.Text type={trip.over ? 'warning' : 'secondary'}>{trip.text}</Typography.Text>
            {trip.deviation ? (
              <Tag color="error" bordered={false} style={{ marginLeft: 8 }}>{trip.deviation}</Tag>
            ) : null}
          </span>
          {withMap && trip.deviation && trip.points.length ? (
            <TripDeviationMap points={trip.points} plannedRoute={plannedRoute} />
          ) : null}
        </div>
      ))}
      {day.notes.map((note) => (
        <Typography.Text key={note} type="secondary" style={{ whiteSpace: 'pre-line' }}>{note}</Typography.Text>
      ))}
    </div>
  );
}
