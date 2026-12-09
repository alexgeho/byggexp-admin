import { useCallback, useEffect, useMemo, useState } from 'react';
import { Dropdown, message } from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  CheckOutlined,
  MoreOutlined,
  CalendarOutlined,
} from '@ant-design/icons';
import { Button } from '@/src/ui-kit';
import { useT } from '@/src/i18n/LanguageProvider';
import { useTaskStore } from '@/src/store/taskStore';
import { getProjectGoal, updateProjectGoal } from '@/src/api/goals';
import { formatApiError } from '@/src/utils/formError';
import { criticalPath, stageBar, timelineBounds, weekBounds, weekColumns, STAGE_PRESETS, UE_PRESETS } from './goalTimeline';
import './ProjectGoalsTab.scss';
import DateInput from '@/src/shared/components/DateInput';

const taskProjectId = (task) =>
  (typeof task.projectId === 'object' ? task.projectId?._id : task.projectId);
const taskLabel = (task) => task?.taskTitle || task?.title || 'Task';
const isDone = (task) => task?.status === 'completed';

// Circular progress ring.
function ProgressRing({ percent }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, percent)) / 100) * c;
  return (
    <svg className="goals-ring" width="84" height="84" viewBox="0 0 84 84">
      <circle cx="42" cy="42" r={r} className="goals-ring__track" />
      <circle
        cx="42"
        cy="42"
        r={r}
        className="goals-ring__value"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 42 42)"
      />
      <text x="42" y="47" textAnchor="middle" className="goals-ring__label">{percent}%</text>
    </svg>
  );
}

// Click a stage item's text to edit it in place; Enter/blur commits, Esc cancels.
function EditableTaskTitle({ value, onRename }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== value) onRename(v);
    else setDraft(value);
  };
  if (editing) {
    return (
      <input
        className="goals-task__edit"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); }
          if (e.key === 'Escape') { setDraft(value); setEditing(false); }
        }}
      />
    );
  }
  return (
    <span
      className="goals-task__title"
      role="button"
      tabIndex={0}
      title={t('Click to edit')}
      onClick={() => setEditing(true)}
      onKeyDown={(e) => { if (e.key === 'Enter') setEditing(true); }}
    >{value}</span>
  );
}

// Add a stage item: primarily just TYPE a line and press Enter (creates a
// checkable task in this stage). Picking one of the project's already-existing
// tasks is still possible, but tucked behind a small ▾ so the big task list
// doesn't get in the way of quick typing.
function StageTaskAdder({ t, unassignedTasks, onPick, onCreate }) {
  const [text, setText] = useState('');
  const add = () => {
    const v = text.trim();
    if (!v) return;
    onCreate(v);
    setText('');
  };
  return (
    <div className="goals-stage__adder">
      <input
        className="goals-stage__addinput"
        placeholder={t('Add or create a task…')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
      />
      {text.trim() ? (
        <button type="button" className="goals-stage__addbtn" title={t('Add')} onClick={add}><PlusOutlined /></button>
      ) : unassignedTasks.length ? (
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: unassignedTasks.map((task) => ({ key: String(task._id), label: taskLabel(task) })),
            onClick: ({ key }) => onPick(key),
          }}
        >
          <button type="button" className="goals-stage__addbtn goals-stage__addbtn--pick" title={t('Add an existing task')}>▾</button>
        </Dropdown>
      ) : null}
    </div>
  );
}

export default function ProjectGoalsTab({ projectId }) {
  const t = useT();
  const { tasks, fetchAllAccessible, complete, reopen, create: createTask, update: updateTask } = useTaskStore();
  const [title, setTitle] = useState('');
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [customCount, setCustomCount] = useState('');
  const [view, setView] = useState('roadmap');

  const critical = useMemo(() => criticalPath(stages), [stages]);
  const bounds = useMemo(() => weekBounds(timelineBounds(stages)), [stages]);
  const weeks = useMemo(() => weekColumns(bounds), [bounds]);

  useEffect(() => {
    void fetchAllAccessible().catch(() => {});
  }, [fetchAllAccessible]);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    getProjectGoal(projectId)
      .then((goal) => {
        setTitle(goal?.title || '');
        setStages(
          (goal?.stages || [])
            .slice()
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((s, i) => ({
              key: s._id || `s${i}`,
              title: s.title || '',
              taskIds: (s.taskIds || []).map(String),
              startDate: s.startDate || '',
              endDate: s.endDate || '',
              dependsOn: Array.isArray(s.dependsOn) ? s.dependsOn.filter((n) => Number.isInteger(n)) : [],
            })),
        );
        setDirty(false);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectId]);

  const projectTasks = useMemo(
    () => (tasks || []).filter((task) => String(taskProjectId(task)) === String(projectId)),
    [tasks, projectId],
  );
  const taskById = useMemo(() => {
    const map = new Map();
    projectTasks.forEach((task) => map.set(String(task._id), task));
    return map;
  }, [projectTasks]);

  // Resolve each stage's tasks and completion, then derive status + overall %.
  const stageInfo = useMemo(() => {
    const rows = stages.map((stage) => {
      const stageTasks = stage.taskIds.map((id) => taskById.get(String(id))).filter(Boolean);
      const done = stageTasks.filter(isDone).length;
      const total = stageTasks.length;
      const complete = total > 0 && done === total;
      return { stageTasks, done, total, complete };
    });
    // "In progress" is the first stage that actually HAS tasks but isn't finished.
    // An empty stage (no tasks) hasn't started — it stays "Upcoming", never
    // "In progress" (which was confusing on a fresh 0/0 stage).
    const firstActive = rows.findIndex((r) => r.total > 0 && !r.complete);
    const withStatus = rows.map((r, i) => ({
      ...r,
      status: r.complete
        ? 'done'
        : i === firstActive
          ? 'in_progress'
          : 'upcoming',
    }));
    const totalTasks = withStatus.reduce((s, r) => s + r.total, 0);
    const doneTasks = withStatus.reduce((s, r) => s + r.done, 0);
    const percent = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
    return { rows: withStatus, totalTasks, doneTasks, percent };
  }, [stages, taskById]);

  const assignedIds = useMemo(() => {
    const set = new Set();
    stages.forEach((s) => s.taskIds.forEach((id) => set.add(String(id))));
    return set;
  }, [stages]);
  const unassignedTasks = useMemo(
    () => projectTasks.filter((task) => !assignedIds.has(String(task._id))),
    [projectTasks, assignedIds],
  );

  const mutate = useCallback((updater) => {
    setStages((prev) => updater(prev));
    setDirty(true);
  }, []);

  const blankStage = (i, keySuffix) => ({ key: `s${i}-${keySuffix}`, title: `${t('Stage')} ${i + 1}`, taskIds: [], startDate: '', endDate: '', dependsOn: [] });
  const splitInto = (n) => mutate(() => Array.from({ length: n }, (_, i) => blankStage(i, n)));
  // One click: the order's trades as stages (owner's note 09.12), a week each
  // from this Monday so the Gantt shows right away; dates stay editable.
  const tradeStages = () => mutate(() => {
    const d = new Date();
    const mon = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const iso = (t) => new Date(t).toISOString().slice(0, 10);
    return STAGE_PRESETS.map((title, i) => ({
      ...blankStage(i, 'trade'),
      title,
      startDate: iso(mon + i * 7 * 86400000),
      endDate: iso(mon + (i * 7 + 4) * 86400000),
    }));
  });
  const addStage = () => mutate((prev) => [...prev, blankStage(prev.length, Date.now() % 100000)]);
  // Removing a stage shifts every later index, so remap dependsOn: drop refs to
  // the removed stage and decrement refs that pointed past it.
  const removeStage = (idx) => mutate((prev) => prev
    .filter((_, i) => i !== idx)
    .map((s) => ({ ...s, dependsOn: (s.dependsOn || []).filter((d) => d !== idx).map((d) => (d > idx ? d - 1 : d)) })));
  const renameStage = (idx, value) => mutate((prev) => prev.map((s, i) => (i === idx ? { ...s, title: value } : s)));
  const setStageDate = (idx, field, value) => mutate((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  // A stage may only depend on stages before it (keeps the DAG acyclic and the
  // roadmap order meaningful); toggle one dependency index on/off.
  const toggleDep = (idx, depIdx) => mutate((prev) => prev.map((s, i) => {
    if (i !== idx) return s;
    const has = (s.dependsOn || []).includes(depIdx);
    return { ...s, dependsOn: has ? s.dependsOn.filter((d) => d !== depIdx) : [...(s.dependsOn || []), depIdx] };
  }));
  // Swapping two stages swaps their indices everywhere they are referenced.
  const moveStage = (idx, dir) => mutate((prev) => {
    const j = idx + dir;
    if (j < 0 || j >= prev.length) return prev;
    const next = prev.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    return next.map((s) => ({
      ...s,
      dependsOn: (s.dependsOn || []).map((d) => (d === idx ? j : d === j ? idx : d)),
    }));
  });
  const assignTask = (idx, taskId) => mutate((prev) => prev.map((s, i) => {
    const stripped = { ...s, taskIds: s.taskIds.filter((id) => String(id) !== String(taskId)) };
    return i === idx ? { ...stripped, taskIds: [...stripped.taskIds, String(taskId)] } : stripped;
  }));
  const unassignTask = (idx, taskId) => mutate((prev) => prev.map((s, i) =>
    (i === idx ? { ...s, taskIds: s.taskIds.filter((id) => String(id) !== String(taskId)) } : s)));

  // Type-to-create: make a brand-new project task from free text and drop it
  // straight into this stage (the store refetches, so it renders once loaded).
  const createTaskInStage = async (idx, text) => {
    const taskTitle = (text || '').trim();
    if (!taskTitle) return;
    try {
      const created = await createTask({ projectId, taskTitle, status: 'open', priority: 'normal' });
      const newId = created?._id || created?.task?._id;
      if (newId) assignTask(idx, String(newId));
    } catch {
      /* store already surfaced the error */
    }
  };

  const toggleTask = async (task) => {
    try {
      if (isDone(task)) await reopen(task._id);
      else await complete(task._id);
    } catch (err) {
      message.error(formatApiError(err, 'Failed to update task'));
    }
  };

  const save = async ({ silent = false } = {}) => {
    setSaving(true);
    try {
      await updateProjectGoal(projectId, {
        title,
        stages: stages.map((s, i) => ({
          title: s.title,
          taskIds: s.taskIds,
          order: i,
          startDate: s.startDate || '',
          endDate: s.endDate || '',
          dependsOn: s.dependsOn || [],
        })),
      });
      setDirty(false);
      if (!silent) message.success(t('Goal saved'));
    } catch (err) {
      if (!silent) message.error(formatApiError(err, 'Failed to save goal'));
    } finally {
      setSaving(false);
    }
  };

  // Auto-save: a short moment after any change (adding an item with Enter,
  // renaming, reordering, editing task text…) persist silently, so nothing is
  // lost if you don't press "Save changes".
  useEffect(() => {
    if (!dirty || !projectId) return undefined;
    const tmo = setTimeout(() => { void save({ silent: true }); }, 1000);
    return () => clearTimeout(tmo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, projectId, stages, title]);

  // Inline-edit an existing stage item: persist the new title on the task
  // itself (the store refreshes the list, so the label updates in place).
  const renameTask = async (taskId, taskTitle) => {
    try {
      await updateTask(taskId, { taskTitle });
    } catch {
      /* store already surfaced the error */
    }
  };

  // The accent (blue edge + shadow) marks the step to work on next and moves
  // down the page: the goal while it has no name, then the "split into stages"
  // block, then the first stage that is not finished yet.
  const accentStage = stageInfo.rows.findIndex((r) => !r.complete);
  const accent = stages.length
    ? (accentStage >= 0 ? `stage-${accentStage}` : 'none')
    : (title.trim() ? 'empty' : 'goal');

  const STATUS_LABEL = {
    done: t('Done'),
    in_progress: t('In progress'),
    upcoming: t('Upcoming'),
  };

  return (
    <div className="goals-tab">
      <div className={`goals-header${accent === 'goal' ? ' goals-accent' : ''}`}>
        <div className="goals-header__main">
          <input
            className="goals-title-input"
            placeholder={t('Goal (e.g. Deliver the project on time)')}
            value={title}
            onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
          />
          <div className="goals-header__sub">
            {stageInfo.doneTasks}/{stageInfo.totalTasks} {t('tasks done')} · {stages.length} {t('stages')}
          </div>
          {stages.length > 0 ? (
            <div className="goals-viewtabs" role="tablist">
              <button type="button" className={view === 'roadmap' ? 'on' : ''} onClick={() => setView('roadmap')}>{t('Roadmap')}</button>
              <button type="button" className={view === 'timeline' ? 'on' : ''} onClick={() => setView('timeline')}>{t('Timeline')}</button>
            </div>
          ) : null}
        </div>
        <ProgressRing percent={stageInfo.percent} />
      </div>

      {stages.length === 0 ? (
        <div className={`goals-empty${accent === 'empty' ? ' goals-accent' : ''}`}>
          <p className="goals-empty__text">{t('Break this goal into stages, then group the project tasks under them.')}</p>
          <div className="goals-empty__split">
            <span>{t('Split into')}</span>
            <span className="goals-split-custom">
              <input
                type="number"
                min={1}
                max={50}
                className="goals-split-field"
                placeholder={t('N')}
                value={customCount}
                onChange={(e) => setCustomCount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && Number(customCount) > 0) splitInto(Math.min(50, Number(customCount)));
                }}
              />
              <button
                type="button"
                className="goals-split-btn goals-split-btn--go"
                disabled={!(Number(customCount) > 0)}
                onClick={() => splitInto(Math.min(50, Number(customCount)))}
              >
                {t('Split')}
              </button>
            </span>
            <Button icon={<PlusOutlined />} onClick={addStage}>{t('Add stage')}</Button>
            <Button variant="secondary" onClick={tradeStages}>{t('Trade stages')}</Button>
          </div>
        </div>
      ) : (
        <>
          {view === 'timeline' ? (
            <div className="goals-timeline">
              {!bounds ? (
                <p className="goals-timeline__empty">{t('Set start and end dates on stages (in Roadmap) to see the timeline.')}</p>
              ) : (
                <div className="goals-timeline__rows">
                  <div className="goals-tl-row goals-tl-row--weeks">
                    <div className="goals-tl-row__name" />
                    <div className="goals-tl-row__weeks">
                      {weeks.map((w) => (
                        <span key={w.left} style={{ left: `${w.left}%`, width: `${w.width}%` }}>V {w.week}</span>
                      ))}
                    </div>
                  </div>
                  {stages.map((stage, idx) => {
                    const bar = stageBar(stage, bounds);
                    const crit = critical.has(idx);
                    const info = stageInfo.rows[idx] || { status: 'upcoming' };
                    return (
                      <div key={stage.key} className="goals-tl-row">
                        <div className="goals-tl-row__name">{idx + 1}. {stage.title || `${t('Stage')} ${idx + 1}`}{UE_PRESETS.includes(stage.title) ? <span className="goals-tl-row__ue">UE</span> : null}</div>
                        <div className="goals-tl-row__track" style={{ backgroundSize: `${weeks.length ? 100 / weeks.length : 100}% 100%` }}>
                          {bar ? (
                            <div
                              className={`goals-tl-bar goals-tl-bar--${info.status}${crit ? ' goals-tl-bar--crit' : ''}`}
                              style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                              title={`${stage.startDate} → ${stage.endDate || stage.startDate}`}
                            >
                              <span className="goals-tl-bar__lbl">{stage.startDate} → {stage.endDate || stage.startDate}</span>
                            </div>
                          ) : <span className="goals-tl-row__unscheduled">{t('Unscheduled')}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {critical.size ? <p className="goals-timeline__legend"><span className="dot" /> {t('Critical path')}</p> : null}
            </div>
          ) : (
          <div className="goals-roadmap">
            <datalist id="goals-stage-presets">
              {STAGE_PRESETS.map((p) => <option key={p} value={p}>{UE_PRESETS.includes(p) ? 'UE' : ''}</option>)}
            </datalist>
            {stages.map((stage, idx) => {
              const info = stageInfo.rows[idx] || { stageTasks: [], done: 0, total: 0, status: 'upcoming' };
              return (
                <div key={stage.key} className={`goals-stage goals-stage--${info.status}`}>
                  <div className="goals-stage__rail">
                    <span className="goals-stage__dot">{info.status === 'done' ? <CheckOutlined /> : idx + 1}</span>
                    {idx < stages.length - 1 ? <span className="goals-stage__line" /> : null}
                  </div>
                  <div className={`goals-stage__card${accent === `stage-${idx}` ? ' goals-accent' : ''}`}>
                    <div className="goals-stage__head">
                      <input
                        className="goals-stage__title"
                        list="goals-stage-presets"
                        value={stage.title}
                        placeholder={`${t('Stage')} ${idx + 1}`}
                        onChange={(e) => renameStage(idx, e.target.value)}
                      />
                      <span className={`goals-pill goals-pill--${info.status}`}>{STATUS_LABEL[info.status]}</span>
                      <span className="goals-stage__count">{info.done}/{info.total}</span>
                      {(stage.startDate || stage.endDate) ? (
                        <span className="goals-stage__when" title={t('Scheduled')}>
                          <CalendarOutlined />
                          {stage.startDate || '…'}{stage.endDate ? ` → ${stage.endDate}` : ''}
                        </span>
                      ) : null}
                      <Dropdown
                        trigger={['click']}
                        placement="bottomRight"
                        popupRender={() => (
                          <div className="goals-stage__menu">
                            <div className="goals-stage__menu-dates">
                              <label>{t('Start')}
                                <DateInput getPopupContainer={(n) => n.parentElement} value={stage.startDate || ''} max={stage.endDate || undefined} onChange={(e) => setStageDate(idx, 'startDate', e.target.value)} />
                              </label>
                              <label>{t('End')}
                                <DateInput getPopupContainer={(n) => n.parentElement} value={stage.endDate || ''} min={stage.startDate || undefined} onChange={(e) => setStageDate(idx, 'endDate', e.target.value)} />
                              </label>
                            </div>
                            {idx > 0 ? (
                              <div className="goals-deps">
                                <span className="goals-deps__lbl">{t('Depends on')}</span>
                                {stages.slice(0, idx).map((dep, di) => (
                                  <button
                                    key={dep.key}
                                    type="button"
                                    className={`goals-deps__chip${(stage.dependsOn || []).includes(di) ? ' on' : ''}`}
                                    onClick={() => toggleDep(idx, di)}
                                    title={dep.title || `${t('Stage')} ${di + 1}`}
                                  >{di + 1}</button>
                                ))}
                              </div>
                            ) : null}
                            <div className="goals-stage__menu-sep" />
                            <button type="button" className="goals-stage__menu-item" disabled={idx === 0} onClick={() => moveStage(idx, -1)}><ArrowUpOutlined /> {t('Move up')}</button>
                            <button type="button" className="goals-stage__menu-item" disabled={idx === stages.length - 1} onClick={() => moveStage(idx, 1)}><ArrowDownOutlined /> {t('Move down')}</button>
                            <button type="button" className="goals-stage__menu-item goals-stage__menu-item--danger" onClick={() => removeStage(idx)}><DeleteOutlined /> {t('Remove')}</button>
                          </div>
                        )}
                      >
                        <button type="button" className="goals-stage__kebab" title={t('Stage options')}><MoreOutlined /></button>
                      </Dropdown>
                    </div>
                    <div className="goals-stage__bar"><span style={{ width: `${info.total ? Math.round((info.done / info.total) * 100) : 0}%` }} /></div>

                    <ul className="goals-stage__tasks">
                      {info.stageTasks.map((task) => (
                        <li key={task._id} className={`goals-task${isDone(task) ? ' goals-task--done' : ''}`}>
                          <button type="button" className="goals-task__check" onClick={() => toggleTask(task)} aria-label={t('Toggle complete')}>
                            {isDone(task) ? <CheckOutlined /> : null}
                          </button>
                          <EditableTaskTitle value={taskLabel(task)} onRename={(v) => renameTask(task._id, v)} />
                          <button type="button" className="goals-task__remove" title={t('Remove from stage')} onClick={() => unassignTask(idx, task._id)}>×</button>
                        </li>
                      ))}
                    </ul>

                    <StageTaskAdder
                      t={t}
                      unassignedTasks={unassignedTasks}
                      onPick={(taskId) => assignTask(idx, taskId)}
                      onCreate={(text) => createTaskInStage(idx, text)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          )}

          <div className="goals-footer">
            <Button icon={<PlusOutlined />} variant="secondary" onClick={addStage}>{t('Add stage')}</Button>
            <Button onClick={save} disabled={saving || !dirty} loading={saving}>{t('Save changes')}</Button>
          </div>
        </>
      )}

      {loading ? null : null}
    </div>
  );
}
