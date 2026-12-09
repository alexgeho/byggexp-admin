'use client';

import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { useParams } from '@/src/shared/routing/routerCompat';
import { useT } from '@/src/i18n/LanguageProvider';
import apiClient from '@/src/api/apiClient';
import { formatAdminDateRange } from '@/src/utils/formatDateTime';
import { formatAmount } from '@/src/utils/formatCurrency';
import { EVENT_COLORS, getWeekNumber } from '@/src/features/schedule/scheduleUtils';
import './SchedulePublicView.scss';

const DAY_PX = 18;

// An order's schedule from a shared link (owner 09.12): the stages
// (sub-orders) as bars on a week grid, read-only, no login. What shows per
// stage — people, names, budget, invoices — is set on the link.
export default function SchedulePublicView() {
  const { token } = useParams();
  const t = useT();
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    apiClient.get(`/public/schedule/${token}`)
      .then(({ data: d }) => { setData(d); setState('ok'); })
      .catch(() => setState('error'));
  }, [token]);

  const range = useMemo(() => {
    const stages = (data?.stages || []).filter((s) => s.beginningDate && s.endDate);
    if (!stages.length) return null;
    const start = dayjs(stages.reduce((m, s) => (s.beginningDate < m ? s.beginningDate : m), stages[0].beginningDate)).startOf('week').add(1, 'day');
    const from = start.isAfter(dayjs(stages[0].beginningDate)) ? start.subtract(7, 'day') : start;
    const last = stages.reduce((m, s) => (s.endDate > m ? s.endDate : m), stages[0].endDate);
    const days = Math.max(dayjs(last).diff(from, 'day') + 8, 28);
    const weeks = [];
    for (let d = 0; d < days; d += 7) weeks.push(from.add(d, 'day'));
    return { from, days, weeks };
  }, [data]);

  if (state === 'loading') return <div className="plan-pub__center">{t('Loading…')}</div>;
  if (state === 'error' || !data) return <div className="plan-pub__center">{t('This link has expired or is invalid')}</div>;

  const show = data.show || {};
  const today = dayjs().startOf('day');
  const x = (d) => dayjs(d).diff(range.from, 'day') * DAY_PX;

  return (
    <div className="plan-pub">
      <header className="plan-pub__head">
        <div>
          {data.companyName ? <div className="plan-pub__kicker">{data.companyName}</div> : null}
          <h1>{data.orderName}</h1>
          <div className="plan-pub__sub">
            {[data.address, data.beginningDate && data.endDate ? formatAdminDateRange(data.beginningDate, data.endDate, ' – ') : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
        {data.logoUrl ? <img className="plan-pub__logo" src={data.logoUrl} alt="" /> : null}
      </header>

      {!range ? <p className="plan-pub__center">{t('No stages yet')}</p> : (
        <div className="plan-pub__frame">
          <div className="plan-pub__grid" style={{ '--days': range.days, '--day': `${DAY_PX}px` }}>
            <div className="plan-pub__corner">{t('Stages')}</div>
            <div className="plan-pub__weeks">
              {range.weeks.map((w) => (
                <div key={w.format('YYYY-MM-DD')} className="plan-pub__week" style={{ width: 7 * DAY_PX }}>
                  {t('Week')} {getWeekNumber(w.toDate())}
                </div>
              ))}
            </div>
            {data.stages.map((s, i) => (
              <div className="plan-pub__row" key={s.id}>
                <div className="plan-pub__name">
                  <div>
                    <strong>{s.name}</strong>
                    {show.people && s.peopleCount != null ? <span className="plan-pub__muted"> {t('{n} people').replace('{n}', s.peopleCount)}</span> : null}
                  </div>
                  <div className="plan-pub__muted">{s.beginningDate && s.endDate ? formatAdminDateRange(s.beginningDate, s.endDate, ' – ') : ''}</div>
                  {show.names && s.people?.length ? <div className="plan-pub__muted plan-pub__names">{s.people.join(', ')}</div> : null}
                  {show.budget && s.budget ? <div className="plan-pub__muted">{t('Budget')}: {formatAmount(s.budget)} kr</div> : null}
                  {show.invoices && s.invoices?.length ? s.invoices.map((inv, k) => (
                    <div key={k} className="plan-pub__muted">
                      {t('Invoice')}: {formatAmount(inv.amount, { decimals: false })} kr · {inv.status === 'invoiced' ? t('Invoiced') : t('Planned invoice')}
                    </div>
                  )) : null}
                </div>
                <div className="plan-pub__track">
                  {range.weeks.map((w) => <span key={w.format('YYYY-MM-DD')} className="plan-pub__line" style={{ left: x(w) }} />)}
                  {today.isAfter(range.from) ? <span className="plan-pub__today" style={{ left: x(today) }} /> : null}
                  {s.beginningDate && s.endDate ? (
                    <span
                      className="plan-pub__bar"
                      style={{
                        left: x(s.beginningDate),
                        width: Math.max((dayjs(s.endDate).diff(dayjs(s.beginningDate), 'day') + 1) * DAY_PX, DAY_PX),
                        background: EVENT_COLORS[i % EVENT_COLORS.length],
                      }}
                    >
                      {s.name}
                      {show.invoices && s.invoices?.length ? (
                        <span className="plan-pub__invoice">
                          {s.invoices.every((inv) => inv.status === 'invoiced') ? '✓ ' : ''}
                          {formatAmount(s.invoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0), { decimals: false })} kr
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
