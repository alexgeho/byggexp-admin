import { useCallback, useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { Button, Input } from '@/src/ui-kit';
import { useT } from '@/src/i18n/LanguageProvider';
import apiClient from '@/src/api/apiClient';
import { formatApiError } from '@/src/utils/formError';
import DateInput from '@/src/shared/components/DateInput';
import { useNavigate } from '@/src/shared/routing/routerCompat';
import { stageBar, timelineBounds } from './goalTimeline';
import { asStage, dateTicks, dayOf, daysBetween, followingShift } from './subprojectTimeline';
import './ProjectGoalsTab.scss';
import './ProjectSubprojectsTab.scss';

// Sub-projects of an order on one Gantt (owner 09.12): each sub-project is an
// order of its own (staff, hours, economy, deadlines live there), linked to
// this one. Moving an end date asks whether the following ones move too.
export default function ProjectSubprojectsTab({ project, projectId }) {
  const t = useT();
  const navigate = useNavigate();
  const { modal, message } = App.useApp();
  const [subs, setSubs] = useState([]);
  const [draft, setDraft] = useState({ name: '', start: '', end: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await apiClient.get(`/projects/${projectId}/subprojects`);
    setSubs(Array.isArray(data) ? data : []);
  }, [projectId]);

  useEffect(() => { load().catch(() => setSubs([])); }, [load]);

  const bounds = useMemo(() => timelineBounds(subs.map(asStage)), [subs]);
  const ticks = useMemo(() => dateTicks(bounds), [bounds]);

  const put = (id, patch) => apiClient.put(`/projects/${id}`, patch);

  const add = async () => {
    if (!draft.name.trim()) return;
    setBusy(true);
    try {
      // A new sub-project starts where the last one ends unless a date is set.
      const last = subs[subs.length - 1];
      await apiClient.post('/projects', {
        name: draft.name.trim(),
        parentProjectId: projectId,
        location: project?.location || '',
        ...(project?.clientId ? { clientId: typeof project.clientId === 'object' ? project.clientId._id : project.clientId } : {}),
        beginningDate: draft.start || dayOf(last?.endDate) || undefined,
        endDate: draft.end || undefined,
      });
      setDraft({ name: '', start: '', end: '' });
      await load();
    } catch (err) {
      message.error(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const setStart = async (sub, value) => {
    try {
      await put(sub._id, { beginningDate: value || null });
      await load();
    } catch (err) {
      message.error(formatApiError(err));
    }
  };

  const setEnd = async (sub, value) => {
    const oldEnd = dayOf(sub.endDate);
    const moves = oldEnd && value ? followingShift(subs, sub._id, oldEnd, value) : [];
    const save = async (shift) => {
      try {
        await put(sub._id, { endDate: value || null });
        if (shift) await Promise.all(moves.map((m) => put(m.id, { beginningDate: m.beginningDate, ...(m.endDate ? { endDate: m.endDate } : {}) })));
        await load();
      } catch (err) {
        message.error(formatApiError(err));
      }
    };
    if (!moves.length) {
      save(false);
      return;
    }
    const days = daysBetween(oldEnd, value);
    modal.confirm({
      title: t('Move the following sub-projects?'),
      content: `${days > 0 ? '+' : ''}${days} ${t('days')}: ${moves.map((m) => subs.find((s) => s._id === m.id)?.name).join(', ')}`,
      okText: t('Move'),
      cancelText: t('Do not move'),
      onOk: () => save(true),
      onCancel: () => save(false),
    });
  };

  return (
    <div className="goals-tab subprojects-tab">
      <div className="goals-timeline">
        {subs.length ? (
          <div className="goals-timeline__rows">
            <div className="subprojects-row subprojects-row--head">
              <span>{t('Sub-project')}</span>
              <span>{t('Start')}</span>
              <span>{t('End')}</span>
              <div className="subprojects-ticks">
                {ticks.map((x) => <span key={x.key} style={{ left: `${x.left}%` }}>{x.label}</span>)}
              </div>
            </div>
            {subs.map((sub) => {
              const bar = stageBar(asStage(sub), bounds);
              return (
                <div key={sub._id} className="subprojects-row">
                  <button type="button" className="subprojects-row__name" onClick={() => navigate(`/projects/${sub._id}`)} title={sub.name}>
                    {sub.name}
                  </button>
                  <DateInput value={dayOf(sub.beginningDate)} max={dayOf(sub.endDate) || undefined} onChange={(e) => setStart(sub, e.target.value)} />
                  <DateInput value={dayOf(sub.endDate)} min={dayOf(sub.beginningDate) || undefined} onChange={(e) => setEnd(sub, e.target.value)} />
                  <div className="goals-tl-row__track">
                    {ticks.map((x) => <i key={x.key} className="subprojects-gridline" style={{ left: `${x.left}%` }} />)}
                    {bar ? (
                      <div
                        className="goals-tl-bar"
                        style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                        title={`${dayOf(sub.beginningDate)} → ${dayOf(sub.endDate) || dayOf(sub.beginningDate)}`}
                      />
                    ) : <span className="goals-tl-row__unscheduled">{t('Unscheduled')}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="goals-timeline__empty">{t('Split the order into sub-projects: concrete, frame, carpentry, electrics…')}</p>
        )}
      </div>
      <div className="subprojects-row subprojects-row--add">
        <Input
          value={draft.name}
          placeholder={t('New sub-project')}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          onPressEnter={add}
        />
        <DateInput value={draft.start} max={draft.end || undefined} onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))} />
        <DateInput value={draft.end} min={draft.start || undefined} onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))} />
        <Button icon={<PlusOutlined />} onClick={add} loading={busy} disabled={!draft.name.trim() || busy}>{t('Add sub-project')}</Button>
      </div>
    </div>
  );
}
