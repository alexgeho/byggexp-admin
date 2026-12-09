'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ClearOutlined, EditOutlined, UndoOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useParams } from '@/src/shared/routing/routerCompat';
import { useLanguage, useT } from '@/src/i18n/LanguageProvider';
import apiClient from '@/src/api/apiClient';
import { formatAdminDateRange } from '@/src/utils/formatDateTime';
import { formatAmount } from '@/src/utils/formatCurrency';
import { EVENT_COLORS, getWeekNumber } from '@/src/features/schedule/scheduleUtils';
import './SchedulePublicView.scss';

// Zoom steps (px per day): − / + on the page, like Planering (owner 09.12).
const ZOOM = [6, 9, 12, 18, 26, 36, 48];
// Pencil colours (owner 09.12: «не красным, а другими цветами»).
const PENS = ['#1f6feb', '#16a34a', '#f59e0b', '#7c3aed', '#111827'];
const PEN = PENS[0];

// An order's schedule from a shared link (owner 09.12): the stages
// (sub-orders) as bars on a week grid, read-only, no login. What shows per
// stage — people, names, budget, invoices — is set on the link.
export default function SchedulePublicView() {
  const { token } = useParams();
  const t = useT();
  const { lang } = useLanguage();
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');
  const [zoom, setZoom] = useState(3);
  const DAY_PX = ZOOM[zoom];
  const frameRef = useRef(null);
  const drag = useRef(null);
  // Pencil (owner 09.12): guests draw on the plan and send it; the marks are
  // saved on the link and everyone who opens it sees them.
  const [drawing, setDrawing] = useState(false);
  const [pending, setPending] = useState([]);
  const [sending, setSending] = useState(false);
  const [pen, setPen] = useState(PEN);
  const [erasing, setErasing] = useState(false);
  const live = useRef(null);
  const svgRef = useRef(null);

  // Drag the plan sideways with the mouse (a touch screen scrolls natively).
  const onPointerDown = (e) => {
    if (drawing || e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: frameRef.current.scrollLeft };
    frameRef.current.classList.add('is-dragging');
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    frameRef.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
  };
  const endDrag = () => {
    drag.current = null;
    frameRef.current?.classList.remove('is-dragging');
  };

  const pointOf = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / ZOOM[zoom]) * 100) / 100, Math.round(e.clientY - r.top)];
  };
  // Eraser: a mark within 10 px of the pointer is rubbed out (sent marks too).
  const rubOut = (e) => {
    const [px, py] = pointOf(e);
    const near = (st) => st.points.some(([x, y]) => Math.hypot((x - px) * ZOOM[zoom], y - py) < 10);
    setPending((list) => list.filter((st) => !near(st)));
    const hit = (data.strokes || []).filter(near);
    if (!hit.length) return;
    setData((d) => ({ ...d, strokes: (d.strokes || []).filter((st) => !hit.includes(st)) }));
    hit.forEach((st) => { if (st.id) apiClient.delete(`/public/schedule/${token}/strokes/${st.id}`).catch(() => null); });
  };
  const penDown = (e) => {
    if (!drawing) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (erasing) { live.current = 'erase'; rubOut(e); return; }
    live.current = { color: pen, points: [pointOf(e)] };
    setPending((list) => [...list, live.current]);
  };
  const penMove = (e) => {
    if (live.current === 'erase') { rubOut(e); return; }
    if (!live.current) return;
    const stroke = live.current;
    stroke.points = [...stroke.points, pointOf(e)];
    setPending((list) => [...list.slice(0, -1), { ...stroke }]);
  };
  const penUp = () => { live.current = null; };
  const sendDrawing = async () => {
    const strokes = pending.filter((st) => st.points.length > 1);
    if (!strokes.length) return;
    setSending(true);
    try {
      const { data: res } = await apiClient.post(`/public/schedule/${token}/strokes`, { strokes });
      setData((d) => ({ ...d, strokes: [...(d.strokes || []), ...(res?.strokes || strokes)] }));
      setPending([]);
      setDrawing(false);
    } finally {
      setSending(false);
    }
  };

  // Zoom keeps the same day in the middle of the frame.
  const changeZoom = (step) => {
    const next = Math.min(ZOOM.length - 1, Math.max(0, zoom + step));
    if (next === zoom) return;
    const el = frameRef.current;
    const names = el?.querySelector('.plan-pub__corner')?.offsetWidth || 0;
    const mid = el ? (el.scrollLeft + (el.clientWidth - names) / 2) / ZOOM[zoom] : 0;
    setZoom(next);
    requestAnimationFrame(() => {
      if (el) el.scrollLeft = mid * ZOOM[next] - (el.clientWidth - names) / 2;
    });
  };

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
    // Month row over the weeks, like Planering (owner 09.12).
    const end = from.add(days, 'day');
    const months = [];
    for (let m = from.startOf('month'); m.isBefore(end); m = m.add(1, 'month')) {
      const a = m.isBefore(from) ? from : m;
      const b = m.add(1, 'month').isAfter(end) ? end : m.add(1, 'month');
      months.push({ key: m.format('YYYY-MM'), start: a, days: b.diff(a, 'day'), label: m.toDate() });
    }
    return { from, days, weeks, months };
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
        <>
        <div className="plan-pub__tools">
          <button type="button" className="plan-pub__zoom" aria-label={t('Zoom out')} disabled={zoom === 0} onClick={() => changeZoom(-1)}><ZoomOutOutlined /></button>
          <button type="button" className="plan-pub__zoom" aria-label={t('Zoom in')} disabled={zoom === ZOOM.length - 1} onClick={() => changeZoom(1)}><ZoomInOutlined /></button>
          <button
            type="button"
            className={`plan-pub__zoom${drawing ? ' is-on' : ''}`}
            aria-label={t('Draw')}
            title={t('Draw')}
            onClick={() => { setDrawing((v) => !v); setPending([]); setErasing(false); }}
          >
            <EditOutlined />
          </button>
          {drawing ? (
            <>
              {PENS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`plan-pub__zoom plan-pub__pen${pen === c && !erasing ? ' is-on' : ''}`}
                  aria-label={c}
                  onClick={() => { setPen(c); setErasing(false); }}
                >
                  <span style={{ background: c }} />
                </button>
              ))}
              <button type="button" className={`plan-pub__zoom${erasing ? ' is-on' : ''}`} aria-label={t('Erase')} title={t('Erase')} onClick={() => setErasing((v) => !v)}><ClearOutlined /></button>
              <button type="button" className="plan-pub__zoom" aria-label={t('Undo')} title={t('Undo')} disabled={!pending.length} onClick={() => setPending((list) => list.slice(0, -1))}><UndoOutlined /></button>
              <button type="button" className="plan-pub__send" disabled={!pending.length || sending} onClick={sendDrawing}>{t('Send')}</button>
            </>
          ) : null}
        </div>
        <div
          className="plan-pub__frame"
          ref={frameRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
        >
          <div className="plan-pub__grid" style={{ '--days': range.days, '--day': `${DAY_PX}px` }}>
            <div className="plan-pub__corner">{t('Stages')}</div>
            <div className="plan-pub__months">
              {range.months.map((m) => (
                <div key={m.key} className="plan-pub__month" style={{ width: m.days * DAY_PX }}>
                  <span>{m.label.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</span>
                </div>
              ))}
            </div>
            <div className="plan-pub__weeks">
              {range.weeks.map((w) => (
                <div key={w.format('YYYY-MM-DD')} className="plan-pub__week" style={{ width: 7 * DAY_PX }}>
                  {7 * DAY_PX >= 84 ? `${t('Week')} ${getWeekNumber(w.toDate())}` : getWeekNumber(w.toDate())}
                </div>
              ))}
            </div>
            {data.stages.map((s, i) => (
              <div className="plan-pub__row" key={s.id}>
                <div className="plan-pub__name" style={{ gridRow: i + 3, gridColumn: 1 }}>
                  <div>
                    <strong>{s.name}</strong>
                    {show.people && s.peopleCount != null ? <span className="plan-pub__muted"> {t('{n} people').replace('{n}', s.peopleCount)}</span> : null}
                  </div>
                  <div className="plan-pub__muted">{s.beginningDate && s.endDate ? formatAdminDateRange(s.beginningDate, s.endDate, ' – ') : ''}</div>
                  {show.names && s.people?.length ? <div className="plan-pub__muted plan-pub__names">{s.people.join(', ')}</div> : null}
                </div>
                <div className="plan-pub__track" style={{ gridRow: i + 3, gridColumn: 2 }}>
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
                      {show.budget && s.budget && !(show.invoices && s.invoices?.length) ? (
                        <span className="plan-pub__invoice">{t('Budget')} {formatAmount(s.budget, { decimals: false })} kr</span>
                      ) : null}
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
            <svg
              ref={svgRef}
              className={`plan-pub__ink${drawing ? ' is-drawing' : ''}${erasing ? ' is-erasing' : ''}`}
              style={{ gridRow: `3 / span ${data.stages.length}` }}
              onPointerDown={penDown}
              onPointerMove={penMove}
              onPointerUp={penUp}
              onPointerCancel={penUp}
            >
              {[...(data.strokes || []), ...pending].map((st, i) => (
                <polyline
                  key={st.id || `p${i}`}
                  points={st.points.map(([px, py]) => `${px * DAY_PX},${py}`).join(' ')}
                  stroke={st.color || PEN}
                  strokeWidth="3"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          </div>
        </div>
        </>
      )}
    </div>
  );
}
