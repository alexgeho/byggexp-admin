import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dropdown, Empty, Spin, Tabs } from 'antd';
import GridWorkspaceHeader from '@/src/shared/components/GridWorkspaceHeader';
import AssignmentChangesLog from '@/src/features/schedule/components/AssignmentChangesLog';
import AssignmentEditModal from '@/src/features/schedule/components/AssignmentEditModal';
import TeamAssignModal from '@/src/features/schedule/components/TeamAssignModal';
import TeamManagerModal from '@/src/features/schedule/components/TeamManagerModal';
import ScheduleCalendar from '@/src/features/schedule/components/ScheduleCalendar';
import OrderQuickModal from '@/src/features/schedule/components/OrderQuickModal';
import { createOrderFromBooking } from '@/src/features/schedule/orderCreate';
import { appMessage } from '@/src/utils/appMessage';
import { bookingDay, dayDeltaOf, planMove } from '@/src/features/schedule/moveBookings';
import apiClient from '@/src/api/apiClient';
import { useT, useLanguage } from '@/src/i18n/LanguageProvider';
import dayjs from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';

dayjs.extend(isoWeek);
import { CopyOutlined, DeleteOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons';
import { useAssignmentStore } from '@/src/store/assignmentStore';
import Timeline, {
  DateHeader,
  SidebarHeader,
  TimelineHeaders,
  TimelineMarkers,
  TodayMarker,
} from 'react-calendar-timeline';
import { IconButton, PeriodNav, Segmented } from '@/src/ui-kit';
import { useAuthStore } from '@/src/store/authStore';
import { useProjectStore } from '@/src/store/projectStore';
import { usePaymentPlanStore } from '@/src/store/paymentPlanStore';
import { formatAmount } from '@/src/utils/formatCurrency';
import { useShiftStore } from '@/src/store/shiftStore';
import { useTaskStore } from '@/src/store/taskStore';
import { useSubcontractorStore } from '@/src/store/subcontractorStore';
import { useUserStore } from '@/src/store/userStore';
import { formatAdminDateRange } from '@/src/utils/formatDateTime';
import {
  SIDEBAR_WIDTH, LINE_HEIGHT, MIN_VISIBLE_RANGE_MS, MAX_VISIBLE_RANGE_MS,
  ZOOM_IN_FACTOR, ZOOM_OUT_FACTOR, EVENT_COLORS, enumerateDays,
  normalizeId, formatDayLabel, getWeekNumber,
  getProjectTimelineDates, getWorkerIdsForProject,
} from '@/src/features/schedule/scheduleUtils';
import DateInput from '@/src/shared/components/DateInput';
import PeopleTip from '@/src/shared/components/PeopleTip';

// parentProjectId (owner 09.12): the same Planering, inside an order's
// «Sub-projects» tab — orders mode only, showing that order's sub-projects.
export default function SchedulePage({ parentProjectId = null, onProjectClick = null } = {}) {
  const { loading: tasksLoading, fetchAllAccessible } = useTaskStore();
  const { loading: shiftsLoading, fetchAllAccessible: fetchShifts } = useShiftStore();
  const {
    projects: storeProjects,
    loading: projectsLoading,
    fetchAll,
    fetchByCompany: fetchProjectsByCompany,
    fetchMy,
  } = useProjectStore();
  const {
    users,
    loading: usersLoading,
    fetchAll: fetchAllUsers,
    fetchByCompany: fetchUsersByCompany,
  } = useUserStore();
  const user = useAuthStore((state) => state.user);

  const embedded = Boolean(parentProjectId);
  const projects = useMemo(() => (embedded
    ? storeProjects.filter((p) => normalizeId(p.parentProjectId) === String(parentProjectId))
      .sort((a, b) => String(a.beginningDate || '').localeCompare(String(b.beginningDate || '')))
    : storeProjects), [embedded, storeProjects, parentProjectId]);
  const [mode, setMode] = useState(embedded ? 'projects' : 'employees');
  // Inside an order: its payment plan, so a stage's invoice shows on its bar (owner 09.12).
  const paymentPlans = usePaymentPlanStore((s) => s.plans);
  useEffect(() => {
    if (embedded) void usePaymentPlanStore.getState().fetchByProject(parentProjectId);
  }, [embedded, parentProjectId]);
  const invoiceByStage = useMemo(() => {
    const m = new Map();
    if (!embedded) return m;
    paymentPlans
      .filter((plan) => String(plan.projectId?._id || plan.projectId) === String(parentProjectId))
      .forEach((plan) => (plan.rows || []).forEach((row) => {
        if (!row.subProjectId) return;
        const amount = Number(row.amount) || ((Number(row.percent) || 0) * (Number(plan.contractAmount) || 0)) / 100;
        const prev = m.get(String(row.subProjectId)) || { amount: 0, invoiced: true };
        m.set(String(row.subProjectId), { amount: prev.amount + amount, invoiced: prev.invoiced && row.status === 'invoiced' });
      }));
    return m;
  }, [embedded, paymentPlans, parentProjectId]);
  // Period model mirrors Shifts: 2 weeks / Month / Custom, navigated by offset.
  const [periodMode, setPeriodMode] = useState('2w'); // '1w' | '2w' | 'month' | 'custom' — always opens on 2 weeks (owner, 12.11)
  // Open on the view the user picked last time (per browser).
  const [viewPrefReady, setViewPrefReady] = useState(false);
  useEffect(() => {
    if (embedded) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem('planering-view') || '{}');
      if (['employees', 'projects'].includes(saved.mode)) setMode(saved.mode);
    } catch { /* storage blocked — keep defaults */ }
    setViewPrefReady(true); // batched with the restored values above
  }, [embedded]);
  useEffect(() => {
    if (!viewPrefReady || embedded) return;
    try { window.localStorage.setItem('planering-view', JSON.stringify({ periodMode, mode })); } catch { /* ignore */ }
  }, [periodMode, mode, viewPrefReady, embedded]);
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customRange, setCustomRange] = useState(() => ({
    from: dayjs().startOf('month'),
    to: dayjs().endOf('month'),
  }));
  const [visibleRange, setVisibleRange] = useState(() => ({
    start: dayjs().startOf('month').valueOf(),
    end: dayjs().endOf('month').valueOf(),
  }));

  const periodRange = useMemo(() => {
    if (periodMode === 'custom') {
      return { from: customRange.from.startOf('day'), to: customRange.to.endOf('day') };
    }
    if (periodMode === '1w') {
      const from = dayjs().startOf('isoWeek').add(periodOffset, 'week');
      return { from, to: from.add(6, 'day').endOf('day') };
    }
    if (periodMode === '2w') {
      const from = dayjs().startOf('isoWeek').add(periodOffset * 2, 'week');
      return { from, to: from.add(13, 'day').endOf('day') };
    }
    const anchor = dayjs().add(periodOffset, 'month');
    return { from: anchor.startOf('month'), to: anchor.endOf('month') };
  }, [periodMode, periodOffset, customRange]);

  // Inside an order: open on the whole span of its sub-projects at once (owner
  // 09.12 «зайти — увидеть сразу»), as a custom period; later steps are the user's.
  const spanSet = useRef(false);
  useEffect(() => {
    if (!embedded || spanSet.current || !projects.length) return;
    const starts = projects.map((p) => p.beginningDate).filter(Boolean).map((d) => dayjs(d));
    const ends = projects.map((p) => p.endDate || p.beginningDate).filter(Boolean).map((d) => dayjs(d));
    if (!starts.length) return;
    spanSet.current = true;
    const from = starts.reduce((m, d) => (d.isBefore(m) ? d : m));
    const to = ends.reduce((m, d) => (d.isAfter(m) ? d : m), from);
    setCustomRange({ from: from.startOf('day'), to: to.endOf('day') });
    setPeriodMode('custom');
  }, [embedded, projects]);

  const { lang } = useLanguage();
  // Month + year of the shown period — sits above «Personal (N)» in the corner (owner 12.11).
  const monthLabel = useMemo(() => {
    const fmt = (d) => d.toDate().toLocaleDateString(lang, { month: 'long', year: 'numeric' });
    const a = fmt(periodRange.from);
    const b = fmt(periodRange.to);
    if (a === b) return a;
    return periodRange.from.year() === periodRange.to.year()
      ? `${periodRange.from.toDate().toLocaleDateString(lang, { month: 'long' })} – ${b}`
      : `${a} – ${b}`;
  }, [periodRange, lang]);
  const periodLabel = useMemo(() => {
    const short = { day: 'numeric', month: 'short' };
    const from = periodRange.from.toDate().toLocaleDateString(lang, short);
    const to = periodRange.to.toDate().toLocaleDateString(lang, { ...short, year: 'numeric' });
    return `${from} – ${to}`;
  }, [periodRange, lang]);

  const {
    assignments,
    fetchRange: fetchAssignments,
    create: createAssignment,
    update: updateAssignment,
    remove: removeAssignment,
  } = useAssignmentStore();
  const [editBar, setEditBar] = useState(null);
  const t = useT();
  const [absences, setAbsences] = useState([]);
  const [teams, setTeams] = useState([]);
  const [teamAssignOpen, setTeamAssignOpen] = useState(false);
  const [teamsOpen, setTeamsOpen] = useState(false);
  const [orderInit, setOrderInit] = useState(null); // { date, start, end, workerIds } from a dragged range
  // Undo for the last change (Ångra): bookings to bring back + bookings to remove again.
  const reloadProjectsRef = useRef(null);
  // Deleting a whole order is deferred: it runs when the «Ångra» bar goes away (owner 12.11).
  const pendingRef = useRef(null);
  const flushPending = useCallback(() => {
    const p = pendingRef.current;
    pendingRef.current = null;
    if (p) p();
  }, []);
  useEffect(() => () => flushPending(), [flushPending]);
  const [undo, setUndo] = useState(null); // { label, restore: [doc], removeIds: [id], update: [{id, prev}] }
  const undoTimer = useRef(null);
  // `extra` = what a new booking created besides the bookings: { projectId, clientId } — undone too (owner 12.11 «Ångra»).
  const recordUndo = useCallback((label, restore = [], removeIds = [], update = [], extra = {}) => {
    if (!restore.length && !removeIds.length && !update.length && !extra.projectId) return;
    flushPending();
    clearTimeout(undoTimer.current);
    setUndo({ label, restore, removeIds, update, ...extra });
    undoTimer.current = setTimeout(() => setUndo(null), 12000);
  }, [flushPending]);
  const [scheduleTab, setScheduleTab] = useState('planering');

  const isLoading = tasksLoading || projectsLoading || usersLoading || shiftsLoading;

  useEffect(() => {
    if (!user) {
      return;
    }

    const loadScheduleData = async () => {
      const projectRequest = user.role === 'superadmin'
        ? fetchAll()
        : user.role === 'companyAdmin' && user.companyId
          ? fetchProjectsByCompany(user.companyId)
          : fetchMy();

      const userRequest = user.role === 'superadmin'
        ? fetchAllUsers()
        : user.companyId
          ? fetchUsersByCompany(user.companyId)
          : Promise.resolve([]);

      await Promise.all([
        fetchAllAccessible(),
        fetchShifts().catch(() => null),
        projectRequest,
        userRequest,
      ]);
    };

    loadScheduleData().catch((error) => {
      console.error('Failed to load schedule data:', error);
    });
  }, [
    fetchAll,
    fetchAllAccessible,
    fetchShifts,
    fetchAllUsers,
    fetchProjectsByCompany,
    fetchUsersByCompany,
    fetchMy,
    user,
  ]);

  const refetchAssignments = useCallback(() => {
    fetchAssignments(periodRange.from.format('YYYY-MM-DD'), periodRange.to.format('YYYY-MM-DD'));
  }, [periodRange, fetchAssignments]);

  useEffect(() => {
    refetchAssignments();
  }, [refetchAssignments]);

  const docsOf = useCallback((ids) => {
    const set = new Set((ids || []).map(String));
    return assignments.filter((a) => set.has(String(a._id || a.id)));
  }, [assignments]);
  const toPayload = (a) => ({
    userId: normalizeId(a.userId),
    ...(normalizeId(a.projectId) ? { projectId: normalizeId(a.projectId) } : {}),
    date: typeof a.date === 'string' ? a.date.slice(0, 10) : dayjs(a.date).format('YYYY-MM-DD'),
    hours: Number(a.hours) || 8,
    ...(a.startTime ? { startTime: a.startTime } : {}),
    ...(a.note ? { note: a.note } : {}),
  });
  const runUndo = useCallback(async () => {
    if (!undo) return;
    const u = undo;
    setUndo(null);
    clearTimeout(undoTimer.current);
    if (u.pendingDelete) {
      pendingRef.current = null;
      useProjectStore.setState({ projects: u.pendingDelete.projects });
      refetchAssignments();
      return;
    }
    await Promise.all([
      ...u.removeIds.map((id) => removeAssignment(id).catch(() => null)),
      ...u.restore.map((a) => createAssignment(toPayload(a)).catch(() => null)),
      ...u.update.map(({ id, prev }) => updateAssignment(id, prev).catch(() => null)),
    ]);
    if (u.projectId) await apiClient.delete(`/projects/${u.projectId}`).catch(() => null);
    if (u.clientId) await apiClient.delete(`/clients/${u.clientId}`).catch(() => null);
    if (u.projectId) reloadProjectsRef.current?.();
    refetchAssignments();
  }, [undo, removeAssignment, createAssignment, updateAssignment, refetchAssignments]);

  // Approved leave (Frånvaro) is shown on the staff rows; those days can't be assigned.
  useEffect(() => {
    apiClient.get('/leave', { params: { status: 'approved' } })
      .then((r) => setAbsences(Array.isArray(r.data) ? r.data : []))
      .catch(() => setAbsences([]));
  }, [periodRange]);

  const loadTeams = useCallback(() => apiClient.get('/teams')
    .then((r) => setTeams(Array.isArray(r.data) ? r.data : []))
    .catch(() => setTeams([])), []);
  useEffect(() => { loadTeams(); }, [loadTeams]);

  // Reset the timeline viewport to the selected period (zoom then adjusts it).
  useEffect(() => {
    setVisibleRange({ start: periodRange.from.valueOf(), end: periodRange.to.valueOf() });
  }, [periodRange]);

  // react-calendar-timeline measures its width from the container and only
  // re-measures on a window resize. Collapsing the sidebar widens the container
  // WITHOUT a window resize, leaving a white gap on the right — so watch our own
  // width and nudge the timeline to recompute when it changes.
  const rootRef = useRef(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    let last = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth === last) return;
      last = el.offsetWidth;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  const projectMap = useMemo(() => {
    return projects.reduce((acc, project) => {
      const id = normalizeId(project);
      if (id) {
        acc[id] = project;
      }
      return acc;
    }, {});
  }, [projects]);

  const userMap = useMemo(() => {
    return users.reduce((acc, employee) => {
      const id = normalizeId(employee);
      if (id) {
        acc[id] = employee;
      }
      return acc;
    }, {});
  }, [users]);

  // «3 pers.» — the order's team: workers and project admins.
  const peopleLabel = useCallback((project) => {
    const n = new Set([...(project?.workers || []), ...(project?.projectAdmins || [])].map(normalizeId).filter(Boolean)).size;
    return t('{n} people').replace('{n}', n);
  }, [t]);

  // Names of the order's team, for the hover on its row and bar (owner 09.12).
  const peopleNames = useCallback((project) => {
    const ids = new Set([...(project?.workers || []), ...(project?.projectAdmins || [])].map(normalizeId).filter(Boolean));
    return [...ids].map((id) => userMap[id]?.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [userMap]);

  const projectRows = useMemo(() => {
    return projects.map((project) => {
      const id = normalizeId(project);
      return {
        id,
        title: project.name || 'Untitled project',
        // Orders show how many people work them, not the status (owner 09.12).
        subtitle: peopleLabel(project),
        people: peopleNames(project),
        // Only the order's own dates — no created/updated fallback in the label.
        rangeLabel: project.beginningDate && project.endDate ? formatAdminDateRange(project.beginningDate, project.endDate, ' – ') : '-',
        height: LINE_HEIGHT,
      };
    }).filter((group) => group.id);
  }, [projects, peopleLabel, peopleNames]);

  const employeeRows = useMemo(() => {
    const workerIds = new Set();

    projects.forEach((project) => {
      getWorkerIdsForProject(project).forEach((workerId) => workerIds.add(workerId));
    });

    users
      .filter((employee) => employee.role === 'worker')
      .forEach((employee) => {
        const employeeId = normalizeId(employee);
        if (employeeId) {
          workerIds.add(employeeId);
        }
      });

    return Array.from(workerIds)
      // Hide GDPR-erased (anonymised) accounts — they linger on projects but
      // shouldn't appear as schedulable people.
      .filter((workerId) => {
        const employee = userMap[workerId];
        return !employee?.erasedAt && employee?.name !== 'Raderad användare';
      })
      .map((workerId) => {
        const employee = userMap[workerId];

        return {
          id: workerId,
          title: employee?.name || 'Unassigned employee',
          subtitle: employee?.profession || employee?.role || 'Employee',
          avatarUrl: employee?.avatarUrl,
          height: LINE_HEIGHT,
        };
      });
  }, [projects, userMap, users]);

  // People column with checkboxes next to the timeline (owner 12.11): switched-off people are hidden.
  const [hiddenPeople, setHiddenPeople] = useState([]);
  const [hiddenReady, setHiddenReady] = useState(false);
  useEffect(() => {
    try { setHiddenPeople(JSON.parse(window.localStorage.getItem('planering-hidden') || '[]')); } catch { /* keep all on */ }
    setHiddenReady(true);
  }, []);
  useEffect(() => {
    if (!hiddenReady) return;
    try { window.localStorage.setItem('planering-hidden', JSON.stringify(hiddenPeople)); } catch { /* ignore */ }
  }, [hiddenPeople, hiddenReady]);
  const togglePerson = (id) => setHiddenPeople((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));
  const shownEmployees = useMemo(
    () => employeeRows.filter((r) => !hiddenPeople.includes(String(r.id))),
    [employeeRows, hiddenPeople],
  );
  const groups = mode === 'employees' ? employeeRows : projectRows;

  const projectColorMap = useMemo(() => {
    const m = new Map();
    projects.forEach((p, i) => {
      const id = normalizeId(p);
      if (id) m.set(id, EVENT_COLORS[i % EVENT_COLORS.length]);
    });
    return m;
  }, [projects]);

  // Personal mode: every person gets their own cool colour so rows read apart.
  // Stable colour per person: ordered by id (creation order), not by the row
  // order on screen — so a person keeps their colour when rows re-sort.
  const workerColorMap = useMemo(() => {
    const m = new Map();
    [...employeeRows.map((r) => String(r.id))].sort().forEach((id, i) => m.set(id, EVENT_COLORS[i % EVENT_COLORS.length]));
    return m;
  }, [employeeRows]);

  const dayKey = (v) => (typeof v === 'string' ? v.slice(0, 10) : dayjs(v).format('YYYY-MM-DD'));

  // worker|day → total planned hours (for the overbooked flag) and which cells are taken.
  const hoursByCell = useMemo(() => {
    const m = new Map();
    assignments.forEach((a) => {
      const k = `${normalizeId(a.userId)}|${dayKey(a.date)}`;
      m.set(k, (m.get(k) || 0) + (Number(a.hours) || 8));
    });
    return m;
  }, [assignments]);

  const absentCells = useMemo(() => {
    const set = new Set();
    absences.forEach((leave) => {
      const uid = normalizeId(leave.userId);
      if (!uid || !leave.startDate) return;
      enumerateDays(dayKey(leave.startDate), dayKey(leave.endDate || leave.startDate))
        .slice(0, 366)
        .forEach((d) => set.add(`${uid}|${d}`));
    });
    return set;
  }, [absences]);

  // Group per-day assignments into contiguous per-worker+project bars.
  const assignmentBars = useMemo(() => {
    const byKey = new Map();
    assignments.forEach((a) => {
      const workerId = normalizeId(a.userId);
      const projectId = normalizeId(a.projectId) || '';
      if (!workerId || !a.date) return;
      const key = `${workerId}__${projectId}`;
      if (!byKey.has(key)) byKey.set(key, { workerId, projectId, days: [] });
      // Take the YYYY-MM-DD prefix straight off the stored value (UTC midnight),
      // not dayjs(...) which reparses in the browser's local zone and drifts a day.
      const day = typeof a.date === 'string' ? a.date.slice(0, 10) : dayjs(a.date).format('YYYY-MM-DD');
      byKey.get(key).days.push({ day, id: a._id || a.id, hours: Number(a.hours) || 8 });
    });

    const bars = [];
    byKey.forEach(({ workerId, projectId, days }) => {
      days.sort((x, y) => x.day.localeCompare(y.day));
      let run = [];
      const flush = () => {
        if (!run.length) return;
        const first = run[0].day;
        const last = run[run.length - 1].day;
        const hrs = [...new Set(run.map((r) => r.hours))];
        const overbooked = run.some((r) => (hoursByCell.get(`${workerId}|${r.day}`) || 0) > 8);
        bars.push({
          id: `asg-${workerId}-${projectId}-${first}`,
          group: workerId,
          title: projectId ? (projectMap[projectId]?.name || 'Project') : t('No project'),
          subtitle: hrs.length === 1 ? `${hrs[0]} h` : `${Math.min(...hrs)}–${Math.max(...hrs)} h`,
          overbooked,
          start_time: dayjs(first).startOf('day').valueOf(),
          end_time: dayjs(last).add(1, 'day').startOf('day').valueOf(),
          canMove: false,
          canResize: false,
          color: workerColorMap.get(String(workerId)) || projectColorMap.get(projectId) || EVENT_COLORS[0],
          meta: { workerId, projectId, dates: run.map((r) => r.day), ids: run.map((r) => r.id) },
        });
        run = [];
      };
      days.forEach((d, i) => {
        if (i === 0) { run = [d]; return; }
        if (dayjs(d.day).diff(dayjs(days[i - 1].day), 'day') === 1) run.push(d);
        else { flush(); run = [d]; }
      });
      flush();
    });
    return bars;
  }, [assignments, projectMap, projectColorMap, workerColorMap, hoursByCell, t]);

  const barsById = useMemo(() => {
    const m = new Map();
    assignmentBars.forEach((b) => m.set(b.id, b));
    return m;
  }, [assignmentBars]);

  // Subcontractor firms, to tell a firm's people from own staff when assigning.
  const subcontractors = useSubcontractorStore((state) => state.subcontractors);
  const fetchSubcontractors = useSubcontractorStore((state) => state.fetchAll);
  useEffect(() => {
    fetchSubcontractors();
  }, [fetchSubcontractors]);

  const workerOptions = useMemo(
    () => employeeRows.map((r) => {
      const employee = userMap[r.id];
      const firm = employee?.subcontractorId
        ? subcontractors.find((item) => String(item._id) === String(employee.subcontractorId))?.name
        : '';
      return {
        value: r.id,
        label: r.title,
        // Used by «+ Tilldela» to put people of the order's kind of work first.
        profession: employee?.profession || '',
        firm: firm || '',
      };
    }),
    [employeeRows, userMap, subcontractors],
  );

  const barDragged = useRef(false); // a bar was just dropped — the click that follows is not a click
  const handleItemClick = useCallback((itemId) => {
    // Inside an order a sub-project bar opens that order's form (owner 09.12).
    if (mode === 'projects' && onProjectClick && String(itemId).startsWith('project-')) {
      onProjectClick(String(itemId).slice('project-'.length));
      return;
    }
    if (mode !== 'employees' || barDragged.current) return;
    if (String(itemId).startsWith('ph|')) {
      // Free day → handled on mouse-up (click = one day, drag = a range of days).
      return;
    }
    const bar = barsById.get(itemId);
    if (!bar) return;
    setEditBar({ ...bar.meta, workerName: userMap[bar.meta.workerId]?.name || 'Employee' });
  }, [mode, barsById, userMap, onProjectClick]);

  const handleSaveBar = useCallback(async ({ projectId, from, to }) => {
    if (!editBar) return;
    // Set-reconciliation (diff) instead of delete-all-then-recreate: create only
    // the days that were added, delete only the days that were removed, and leave
    // the overlap untouched. This never re-creates an existing (worker,project,
    // date) — so the unique constraint can't 409 — and a partial failure can't
    // wipe the whole bar (each single-doc write is independently retry-safe).
    const newDays = enumerateDays(from, to);
    const sameProject = String(projectId) === String(editBar.projectId);
    const oldIdByDay = new Map((editBar.dates || []).map((d, i) => [d, editBar.ids[i]]));
    const newSet = new Set(newDays);
    // When the project changes there is no overlap to preserve (the old rows
    // belong to the old project), so replace them all.
    const toCreate = sameProject ? newDays.filter((d) => !oldIdByDay.has(d)) : newDays;
    const toDelete = sameProject
      ? (editBar.dates || []).filter((d) => !newSet.has(d)).map((d) => oldIdByDay.get(d))
      : editBar.ids;
    const deletedDocs = docsOf(toDelete);
    const created = await Promise.all([
      ...toCreate.map((date) => createAssignment({ userId: editBar.workerId, projectId, date }).catch(() => null)),
      ...toDelete.map((id) => removeAssignment(id).then(() => null).catch(() => null)),
    ]);
    recordUndo(t('Saved'), deletedDocs, created.filter(Boolean).map((c) => c._id || c.id));
    setEditBar(null);
    refetchAssignments();
  }, [editBar, removeAssignment, createAssignment, refetchAssignments, docsOf, recordUndo, t]);

  const handleDeleteBar = useCallback(async () => {
    if (!editBar) return;
    const deletedDocs = docsOf(editBar.ids);
    await Promise.all(editBar.ids.map((id) => removeAssignment(id).catch(() => null)));
    recordUndo(t('Deleted'), deletedDocs);
    setEditBar(null);
    refetchAssignments();
  }, [editBar, removeAssignment, refetchAssignments, docsOf, recordUndo, t]);

  // Drag a booking (owner 17.11): the whole run moves to another day, time or
  // person; with Alt held it is copied instead. Both can be undone («Ångra»).
  const moveBookings = useCallback(async (ids, { dayDelta = 0, startTime, userId, copy = false }) => {
    const plan = planMove(docsOf(ids), { dayDelta, startTime, userId });
    if (!plan.length) return;
    if (plan.some((p) => absentCells.has(`${p.next.userId}|${p.next.date}`))) {
      appMessage.warning(t('Absent'));
      return;
    }
    if (copy) {
      const made = await Promise.all(plan.map((p) => createAssignment({ ...toPayload(p.doc), ...p.next }).catch(() => null)));
      recordUndo(t('Copied'), [], made.filter(Boolean).map((c) => c._id || c.id));
    } else {
      const done = await Promise.all(plan.map((p) => updateAssignment(p.id, p.next).then(() => p).catch(() => null)));
      recordUndo(t('Moved'), [], [], done.filter(Boolean).map((p) => ({ id: p.id, prev: p.prev })));
    }
    refetchAssignments();
  }, [docsOf, absentCells, createAssignment, updateAssignment, recordUndo, refetchAssignments, t]);
  // Copy without dragging (owner 17.11): the copy icon on a booking or right
  // click → «Kopiera», then a click on the day the copy goes to. Esc cancels.
  const [copySrc, setCopySrc] = useState(null); // { ids, day } — day = first day of the bar
  const copySrcRef = useRef(null);
  useEffect(() => { copySrcRef.current = copySrc; }, [copySrc]);
  const [menu, setMenu] = useState(null); // right-click menu: { x, y, ids }
  const startCopy = useCallback((ids) => {
    const days = docsOf(ids).map(bookingDay).sort();
    if (days.length) setCopySrc({ ids, day: days[0] });
  }, [docsOf]);
  const pasteCopy = useCallback((day, userId) => {
    const src = copySrcRef.current;
    if (!src) return;
    setCopySrc(null);
    moveBookings(src.ids, { dayDelta: dayjs(day).diff(dayjs(src.day), 'day'), ...(userId ? { userId } : {}), copy: true });
  }, [moveBookings]);
  useEffect(() => {
    if (!copySrc) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setCopySrc(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [copySrc]);
  const copyIds = useMemo(() => new Set((copySrc?.ids || []).map(String)), [copySrc]);
  const deleteBookings = useCallback(async (ids) => {
    const docs = docsOf(ids);
    await Promise.all(ids.map((id) => removeAssignment(id).catch(() => null)));
    recordUndo(t('Deleted'), docs);
    refetchAssignments();
  }, [docsOf, removeAssignment, recordUndo, refetchAssignments, t]);
  const barIdsOf = useCallback((a) => {
    const id = String(a._id || a.id);
    const bar = assignmentBars.find((b) => b.meta.ids.some((x) => String(x) === id));
    return bar ? bar.meta.ids : [id];
  }, [assignmentBars]);

  // In the week calendar one block is one day — its whole bar goes with it.
  const handleCalMove = useCallback((a, change) => {
    moveBookings(barIdsOf(a), change);
  }, [barIdsOf, moveBookings]);

  const handleTeamAssign = useCallback(async ({ memberIds, projectId, from, to, hours }) => {
    const days = enumerateDays(from, to);
    const made = await Promise.all(memberIds.flatMap((userId) => days.map((date) => (
      createAssignment({ userId, projectId, date, hours }).catch(() => null)
    ))));
    recordUndo(t('Saved'), [], made.filter(Boolean).map((c) => c._id || c.id));
    setTeamAssignOpen(false);
    refetchAssignments();
  }, [createAssignment, refetchAssignments, recordUndo, t]);

  const teamWorkers = useMemo(() => users.filter((u) => u.role === 'worker'), [users]);

  const items = useMemo(() => {
    if (mode === 'projects') {
      return projects.flatMap((project, index) => {
        const projectId = normalizeId(project);
        const dates = getProjectTimelineDates(project);

        if (!projectId || !dates) {
          return [];
        }

        const color = EVENT_COLORS[index % EVENT_COLORS.length];

        return [{
          id: `project-${projectId}`,
          group: projectId,
          title: project.name || 'Untitled project',
          subtitle: peopleLabel(project),
          people: peopleNames(project),
          invoice: invoiceByStage.get(projectId) || null,
          budget: embedded ? Number(project.budget) || 0 : 0,
          start_time: dates.start,
          end_time: dates.end,
          canMove: false,
          canResize: false,
          color,
        }];
      });
    }

    // Employees mode: real assignments + Frånvaro + a "+ Tilldela" placeholder on
    // every free day, so it's obvious an empty day can be clicked.
    const extra = [];
    const periodDays = enumerateDays(periodRange.from.format('YYYY-MM-DD'), periodRange.to.format('YYYY-MM-DD'));
    employeeRows.forEach((row) => {
      periodDays.forEach((d) => {
        const k = `${row.id}|${d}`;
        const start = dayjs(d).startOf('day').valueOf();
        const end = dayjs(d).add(1, 'day').startOf('day').valueOf();
        if (absentCells.has(k)) {
          extra.push({ id: `abs|${k}`, kind: 'absence', group: row.id, title: t('Absent'), start_time: start, end_time: end, canMove: false, canResize: false });
        } else if (!hoursByCell.has(k)) {
          extra.push({ id: `ph|${k}`, kind: 'placeholder', group: row.id, title: '', start_time: start, end_time: end, canMove: false, canResize: false, meta: { workerId: row.id, date: d } });
        }
      });
    });
    const shown = new Set(shownEmployees.map((r) => String(r.id)));
    return [...assignmentBars, ...extra].filter((it) => shown.has(String(it.group)));
  }, [mode, projects, assignmentBars, employeeRows, shownEmployees, periodRange, absentCells, hoursByCell, t, peopleLabel, invoiceByStage, peopleNames, embedded]);

  // Week / 2 weeks = Google-Calendar view (hours on the left); Month / Custom = timeline (owner 12.11: back to Google view).
  const showCalendar = mode === 'employees' && (periodMode === '1w' || periodMode === '2w');
  const calDays = useMemo(
    () => enumerateDays(periodRange.from.format('YYYY-MM-DD'), periodRange.to.format('YYYY-MM-DD')),
    [periodRange],
  );
  const calVisible = useMemo(() => new Set(shownEmployees.map((r) => String(r.id))), [shownEmployees]);
  // «+ Tilldela» opens the same full «Ny bokning» as dragging over the calendar
  // (owner 19.11): today, 08–10, the one shown worker if only one is shown.
  const openNewBooking = useCallback(() => {
    const today = dayjs().format('YYYY-MM-DD');
    setOrderInit({ date: today, dateTo: today, start: '08:00', end: '10:00', workerIds: calVisible.size === 1 ? [...calVisible] : [] });
  }, [calVisible]);
  const handleCalRange = useCallback((date, start, end, dateTo) => {
    setOrderInit({ date, dateTo: dateTo || date, start, end, workerIds: calVisible.size === 1 ? [...calVisible] : [] });
  }, [calVisible]);
  const reloadProjects = useCallback(() => {
    if (user?.role === 'companyAdmin' && user?.companyId) return fetchProjectsByCompany(user.companyId);
    return fetchMy();
  }, [user, fetchProjectsByCompany, fetchMy]);
  useEffect(() => { reloadProjectsRef.current = reloadProjects; }, [reloadProjects]);

  // Create or edit a work order from the calendar: client (existing or new),
  // order fields, then the workers' bookings for every day of the range.
  const handleOrderSave = useCallback(async (values) => {
    const { title, order = {}, clientId, newClient, from, to, weekdaysOnly, start, hours, workerIds, address, rows, note = '' } = values;
    const noteField = note ? { note } : {};
    try {
      let projectId = orderInit?.projectId;
      if (!projectId) {
        // New order or a booking added to an existing one: the same code as the
        // Order list and onboarding (owner 19.11 — one way to create an order).
        const made = await createOrderFromBooking(values, { orders: projects, createAssignment });
        recordUndo(t(made.added ? 'Saved' : 'Order created'), [], made.createdIds, [], made.added ? undefined : { projectId: made.projectId, clientId: made.clientId });
        setOrderInit(null);
        reloadProjects();
        refetchAssignments();
        if (!made.added) appMessage.success(t('Order created'));
        return;
      }
      let cid = clientId;
      if (newClient) {
        // Same fields as the Kunder create form; empty ones are left out.
        const body = Object.fromEntries(Object.entries(newClient).filter(([, v]) => v !== '' && v !== null && v !== undefined));
        if (newClient.clientType === 'private') { delete body.companyName; delete body.orgNumber; delete body.vatNumber; delete body.contactPerson; }
        else { delete body.firstName; delete body.lastName; delete body.personalNumber; }
        const { data: c } = await apiClient.post('/clients', body);
        cid = c?._id || c?.id || null;
      }
      const { toolIds = [], ...orderFields } = order;
      const cleanOrder = Object.fromEntries(Object.entries(orderFields).filter(([, v]) => v !== '' && v !== null && v !== undefined));
      const wanted = enumerateDays(from, to).filter((d) => !weekdaysOnly || ![0, 6].includes(dayjs(d).day()));
      // Editing: only the order's own fields — never rewrite a project's team or dates from one booking.
      await apiClient.put(`/projects/${projectId}`, { ...cleanOrder, name: title, location: address, orderRows: rows, clientId: cid || null });
      if (toolIds.length) await apiClient.post('/tools/attach-to-project', { projectId, toolIds }).catch(() => null);
      // Change only the difference: removed people / days out of range go,
      // new people / days come, kept bookings get the new time.
      const oldDocs = docsOf(orderInit.assignmentIds);
      const dayOf = (a) => (typeof a.date === 'string' ? a.date.slice(0, 10) : dayjs(a.date).format('YYYY-MM-DD'));
      const keepWorkers = new Set(workerIds.map(String));
      const toDelete = oldDocs.filter((a) => !keepWorkers.has(String(normalizeId(a.userId))) || dayOf(a) < from || dayOf(a) > to);
      const kept = oldDocs.filter((a) => !toDelete.includes(a));
      const have = new Set(kept.map((a) => `${normalizeId(a.userId)}|${dayOf(a)}`));
      const toUpdate = kept.filter((a) => (a.startTime || '07:00') !== start || Number(a.hours) !== hours || (a.note || '') !== note);
      const created = await Promise.all([
        ...workerIds.flatMap((userId) => wanted
          .filter((date) => !have.has(`${userId}|${date}`))
          .map((date) => createAssignment({ userId, projectId, date, hours, startTime: start, ...noteField }).catch(() => null))),
        ...toDelete.map((a) => removeAssignment(a._id || a.id).then(() => null).catch(() => null)),
        ...toUpdate.map((a) => updateAssignment(a._id || a.id, { startTime: start, hours, note }).then(() => null).catch(() => null)),
      ]);
      recordUndo(t('Saved'), toDelete, created.filter(Boolean).map((c) => c._id || c.id),
        toUpdate.map((a) => ({ id: a._id || a.id, prev: { startTime: a.startTime || '07:00', hours: Number(a.hours) || 8, note: a.note || '' } })));
      if (values.files?.length) {
        const fd = new FormData();
        values.files.forEach((f) => fd.append('documents', f));
        await apiClient.post(`/projects/${projectId}/documents`, fd).catch(() => appMessage.error(t('Could not save')));
      }
      if (toolIds.length) {
        await apiClient.post('/tools/attach-to-project', { projectId, toolIds }).catch(() => null);
      }
      setOrderInit(null);
      reloadProjects();
      refetchAssignments();
      appMessage.success(t('Saved'));
    } catch (err) {
      appMessage.error(err?.response?.data?.message || t('Could not save'));
    }
  }, [orderInit, projects, createAssignment, removeAssignment, updateAssignment, refetchAssignments, reloadProjects, docsOf, recordUndo, t]);

  // Delete removes only the person whose block was clicked — never the whole crew.
  // «Ta bort ordern» (owner 12.11): the whole order goes — its bookings and the order itself.
  // Hidden at once; really deleted only when the «Ångra» bar closes, so Ångra brings it all back.
  const handleOrderDelete = useCallback(() => {
    const pid = orderInit?.projectId;
    if (!pid) return;
    setOrderInit(null);
    flushPending();
    const prevProjects = useProjectStore.getState().projects;
    useProjectStore.setState({ projects: prevProjects.filter((p) => String(p._id || p.id) !== String(pid)) });
    useAssignmentStore.setState((st) => ({ assignments: st.assignments.filter((a) => String(normalizeId(a.projectId)) !== String(pid)) }));
    pendingRef.current = async () => {
      try {
        const { data } = await apiClient.get('/assignments', { params: { projectId: pid, from: '2000-01-01', to: '2100-12-31' } });
        await Promise.all((Array.isArray(data) ? data : []).map((a) => apiClient.delete(`/assignments/${a._id || a.id}`).catch(() => null)));
        await apiClient.delete(`/projects/${pid}`);
      } catch (err) {
        appMessage.error(err?.response?.data?.message || t('Could not delete'));
      }
      reloadProjectsRef.current?.();
      refetchAssignments();
    };
    clearTimeout(undoTimer.current);
    setUndo({ label: t('Order deleted'), restore: [], removeIds: [], update: [], pendingDelete: { projects: prevProjects } });
    undoTimer.current = setTimeout(() => { setUndo(null); flushPending(); }, 12000);
  }, [orderInit, flushPending, refetchAssignments, t]);

  const handleCalItem = useCallback((a) => {
    const workerId = normalizeId(a.userId);
    const day = typeof a.date === 'string' ? a.date.slice(0, 10) : dayjs(a.date).format('YYYY-MM-DD');
    const pid = normalizeId(a.projectId);
    if (pid) {
      const project = projectMap[pid] || {};
      const same = assignments.filter((x) => normalizeId(x.projectId) === pid);
      const dayOf = (x) => (typeof x.date === 'string' ? x.date.slice(0, 10) : dayjs(x.date).format('YYYY-MM-DD'));
      const dayList = same.map(dayOf).sort();
      const startTime = a.startTime || '07:00';
      const [h, m] = startTime.split(':').map(Number);
      const endMin = h * 60 + m + Math.round((Number(a.hours) || 8) * 60);
      setOrderInit({
        projectId: pid,
        project,
        title: project.name || '',
        clientId: normalizeId(project.clientId) || null,
        address: project.location || '',
        rows: project.orderRows || [],
        date: dayList[0] || day,
        dateTo: dayList[dayList.length - 1] || day,
        start: startTime,
        end: `${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`,
        workerIds: [...new Set(same.map((x) => normalizeId(x.userId)).filter(Boolean))],
        note: a.note || '',
        assignmentIds: same.map((x) => x._id || x.id),
        clickedWorkerId: workerId,
        clickedWorkerName: userMap[workerId]?.name || '',
      });
      return;
    }
    setEditBar({ workerId, projectId: normalizeId(a.projectId) || '', dates: [day], ids: [a._id || a.id], workerName: userMap[workerId]?.name || 'Employee' });
  }, [userMap, projectMap, assignments]);

  const handleStep = useCallback((delta) => {
    setPeriodOffset((o) => o + delta);
  }, []);

  const handleTodayClick = useCallback(() => {
    setPeriodOffset(0);
    if (periodMode === 'custom') setPeriodMode('month');
  }, [periodMode]);

  const handleTimeChange = (start, end, updateScrollCanvas) => {
    updateScrollCanvas(start, end);
    setVisibleRange({ start, end });
  };

  const handleZoom = useCallback((factor) => {
    setVisibleRange((prev) => {
      const center = (prev.start + prev.end) / 2;
      const currentSpan = prev.end - prev.start;
      const nextSpan = Math.min(
        MAX_VISIBLE_RANGE_MS,
        Math.max(MIN_VISIBLE_RANGE_MS, currentSpan * factor),
      );

      return {
        start: center - (nextSpan / 2),
        end: center + (nextSpan / 2),
      };
    });
  }, []);

  const visibleRangeSpan = visibleRange.end - visibleRange.start;
  const canZoomIn = visibleRangeSpan > MIN_VISIBLE_RANGE_MS;
  const canZoomOut = visibleRangeSpan < MAX_VISIBLE_RANGE_MS;

  // Drag across free days of one person → «Ny bokning» for that range, 08:00–10:00 (owner 12.11).
  const dragRef = useRef(null);
  const [dragSel, setDragSel] = useState(null); // { workerId, a, b } while dragging
  useEffect(() => {
    const up = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setDragSel(null);
      const [from, to] = [d.a, d.b].sort();
      setOrderInit({ date: from, dateTo: to, start: '08:00', end: '10:00', workerIds: [d.workerId] });
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);
  const inDrag = (workerId, date) => {
    if (!dragSel || dragSel.workerId !== workerId) return false;
    const [from, to] = [dragSel.a, dragSel.b].sort();
    return date >= from && date <= to;
  };

  // Month / Custom timeline: drag a bar sideways to other days, up or down to
  // another person (owner 17.11). A copy of the bar follows the pointer.
  const barMove = useRef(null);
  const moveBookingsRef = useRef(moveBookings);
  useEffect(() => { moveBookingsRef.current = moveBookings; }, [moveBookings]);
  const groupsRef = useRef([]);
  const hiddenRef = useRef([]);
  useEffect(() => { groupsRef.current = groups; hiddenRef.current = hiddenPeople; });
  useEffect(() => {
    const rowAt = (y) => {
      const rows = [...(rootRef.current?.querySelectorAll('.rct-sidebar-row') || [])];
      const index = rows.findIndex((row) => { const r = row.getBoundingClientRect(); return y >= r.top && y < r.bottom; });
      return index === -1 ? null : { index, top: rows[index].getBoundingClientRect().top };
    };
    const place = (e, m) => {
      const row = rowAt(e.clientY);
      const group = row ? groupsRef.current[row.index] : null;
      return {
        dayDelta: dayDeltaOf(e.clientX - m.x0, m.dayPx),
        // A person switched off in the list is not a place to drop a booking.
        userId: group && !hiddenRef.current.includes(String(group.id)) ? String(group.id) : m.workerId,
        dy: row && m.row0 ? row.top - m.row0.top : 0,
      };
    };
    const onMove = (e) => {
      const m = barMove.current;
      if (!m) return;
      if (!m.ghost) {
        if (Math.hypot(e.clientX - m.x0, e.clientY - m.y0) < 5) return;
        m.ghost = m.el.cloneNode(true);
        m.ghost.classList.add('schedule-page__task--moving');
        m.el.parentNode.appendChild(m.ghost);
      }
      const { dayDelta, dy } = place(e, m);
      m.ghost.style.transform = `translate(${dayDelta * m.dayPx}px, ${dy}px)`;
      m.el.style.opacity = e.altKey ? '' : '0.35';
    };
    const onUp = (e) => {
      const m = barMove.current;
      barMove.current = null;
      if (!m || !m.ghost) return;
      m.ghost.remove();
      m.el.style.opacity = '';
      barDragged.current = true;
      setTimeout(() => { barDragged.current = false; }, 50);
      const { dayDelta, userId } = place(e, m);
      moveBookingsRef.current(m.ids, { dayDelta, ...(userId !== m.workerId ? { userId } : {}), copy: e.altKey });
    };
    window.addEventListener('mousemove', onMove);
    // Capture: runs before the timeline's own mouse-up, which would open the bar.
    window.addEventListener('mouseup', onUp, true);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp, true); };
  }, []);
  const startBarMove = (e, item) => {
    if (e.button !== 0 || !item.meta?.ids?.length) return;
    e.preventDefault(); // no text selection while dragging
    const el = e.currentTarget;
    const rows = [...(rootRef.current?.querySelectorAll('.rct-sidebar-row') || [])];
    const row = rows.find((r) => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY < b.bottom; });
    barMove.current = {
      el,
      ids: item.meta.ids,
      workerId: String(item.meta.workerId),
      x0: e.clientX,
      y0: e.clientY,
      dayPx: el.getBoundingClientRect().width / item.meta.dates.length,
      row0: row ? { top: row.getBoundingClientRect().top } : null,
      ghost: null,
    };
  };

  const renderItem = ({ item, itemContext, getItemProps }) => {
    if (item.kind === 'placeholder' || item.kind === 'absence') {
      const ph = item.kind === 'placeholder' ? item.meta : null;
      const { key, ...props } = getItemProps({
        className: `schedule-page__slot schedule-page__slot--${item.kind}${ph && inDrag(ph.workerId, ph.date) ? ' is-selected' : ''}`,
        style: { background: 'transparent', border: 'none', boxShadow: 'none' },
      });
      // Free day: no "+" (owner 12.11) — the cell stays clickable, empty.
      const label = item.kind === 'absence' ? item.title : '';
      const dragProps = ph ? {
        onMouseDown: (e) => {
          props.onMouseDown?.(e);
          if (e.button !== 0) return;
          // A copy is waiting: this free day (and this person) is where it goes.
          if (copySrcRef.current) { pasteCopy(ph.date, String(ph.workerId)); return; }
          dragRef.current = { workerId: ph.workerId, a: ph.date, b: ph.date };
          setDragSel(dragRef.current);
        },
        onMouseEnter: () => {
          const d = dragRef.current;
          if (!d || d.workerId !== ph.workerId) return;
          dragRef.current = { ...d, b: ph.date };
          setDragSel(dragRef.current);
        },
      } : {};
      return (
        <div key={key} {...props} {...dragProps}>
          <span className="schedule-page__slot-box">{label}</span>
        </div>
      );
    }
    const { key, ...itemProps } = getItemProps({
      className: `schedule-page__task${item.overbooked ? ' schedule-page__task--over' : ''}`,
      style: {
        backgroundColor: item.color,
        borderColor: item.color,
      },
    });

    // Only bookings (staff rows) can be dragged; the timeline must not pan under them.
    const guardClick = () => { barDragged.current = true; setTimeout(() => { barDragged.current = false; }, 300); };
    const moveProps = item.meta?.ids ? {
      onMouseDown: (e) => {
        e.stopPropagation();
        if (copySrcRef.current) {
          // A copy is waiting: the day under the pointer inside this bar, this person.
          if (e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          const index = Math.min(item.meta.dates.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * item.meta.dates.length)));
          guardClick();
          pasteCopy(item.meta.dates[index], String(item.meta.workerId));
          return;
        }
        itemProps.onMouseDown?.(e);
        startBarMove(e, item);
      },
      onPointerDown: (e) => { itemProps.onPointerDown?.(e); e.stopPropagation(); },
      onContextMenu: (e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, ids: item.meta.ids }); },
    } : {};
    const isCopySource = !!item.meta?.ids && item.meta.ids.some((x) => copyIds.has(String(x)));
    if (item.people?.length || item.budget) delete itemProps.title;
    // A picked bar keeps its own colour (the timeline's default turns it yellow — owner 09.12).
    if (itemContext.selected && item.color) {
      itemProps.style = { ...itemProps.style, background: item.color, backgroundColor: item.color, borderColor: item.color, color: '#fff' };
    }
    return (
      <PeopleTip key={key} names={item.people} head={item.budget ? `${t('Budget')} ${formatAmount(item.budget, { decimals: false })} kr` : null}>
      <div {...itemProps} {...moveProps} className={`${itemProps.className || ''}${isCopySource ? ' is-copy-source' : ''}`}>
        {item.meta?.ids && !copySrc ? (
          <span
            className="schedule-page__task-copy"
            role="button"
            tabIndex={-1}
            title={t('Copy')}
            aria-label={t('Copy')}
            onMouseDown={(e) => { e.stopPropagation(); guardClick(); }}
            onClick={(e) => { e.stopPropagation(); startCopy(item.meta.ids); }}
          >
            <CopyOutlined />
          </span>
        ) : null}
        <div className="schedule-page__task-content" style={{ maxHeight: itemContext.dimensions.height }}>
          <span className="schedule-page__task-title">{item.title}</span>
          {item.invoice ? (
            <span className={`schedule-page__task-invoice${item.invoice.invoiced ? ' is-invoiced' : ''}`} title={item.invoice.invoiced ? t('Invoiced') : t('Planned invoice')}>
              {item.invoice.invoiced ? '✓ ' : ''}{formatAmount(item.invoice.amount, { decimals: false })} kr
            </span>
          ) : null}
          <span className="schedule-page__task-subtitle">{item.subtitle}</span>
        </div>
      </div>
      </PeopleTip>
    );
  };

  const renderGroup = ({ group }) => (
    <div className={`schedule-page__resource${mode === 'employees' ? ' schedule-page__resource--employee' : ''}`}>
      {mode === 'employees' ? (() => {
        // People column = the same coloured checkbox list as in Vecka / 2 veckor, no photos (owner 12.11).
        const id = String(group.id);
        const on = !hiddenPeople.includes(id);
        const color = workerColorMap.get(id) || EVENT_COLORS[0];
        return (
          <label className={`schedule-cal-people__row${on ? '' : ' is-off'}`}>
            <input type="checkbox" checked={on} onChange={() => togglePerson(id)} />
            <span className="schedule-cal-people__box" style={on ? { background: color, borderColor: color } : { borderColor: color }} aria-hidden="true" />
            <span className="schedule-cal-people__name">{group.title}</span>
          </label>
        );
      })() : (
        <>
          {/* Name with the team size on its line, the order's dates under it (owner 09.12). */}
          <span className="schedule-page__resource-name">
            {group.title}
            <PeopleTip names={group.people}><span className="schedule-page__resource-count">{group.subtitle}</span></PeopleTip>
          </span>
          <span className="schedule-page__resource-role">{group.rangeLabel !== '-' ? group.rangeLabel : ''}</span>
        </>
      )}
    </div>
  );

  return (
    <section className="schedule-page" ref={rootRef}>
      <GridWorkspaceHeader
        className="schedule-page__header"
        reserveRows={!embedded}
        toggleRow={embedded ? null : (
          <>
            {scheduleTab === 'planering' ? (
              <>
                <span className="grid-workspace-header__label">{t('Plan for')}</span>
                <Segmented
                  value={mode}
                  onChange={setMode}
                  options={[
                    { label: t('Projects'), value: 'projects' },
                    { label: t('Staff'), value: 'employees' },
                  ]}
                />
                {mode === 'employees' ? (
                  <>
                    <Button type="primary" className="schedule-page__assign" onClick={openNewBooking}>+ {t('Assign')}</Button>
                  </>
                ) : null}
              </>
            ) : null}
            <span className="grid-workspace-header__spacer" />
            {/* Planering / Ändringslogg tabs on the right of the "Plan for" row (owner 12.11). */}
            <Tabs
              className="gwh-row-tabs"
              activeKey={scheduleTab}
              onChange={setScheduleTab}
              items={[
                { key: 'planering', label: t('Schedule') },
                { key: 'changes', label: t('Changes log') },
              ]}
            />
          </>
        )}
        periodRow={scheduleTab === 'planering' ? (
          <>
            <Segmented
              value={periodMode}
              onChange={setPeriodMode}
              options={[
                { value: '1w', label: t('Week') },
                { value: '2w', label: t('2 weeks') },
                { value: 'month', label: t('Month') },
                { value: 'custom', label: t('Custom') },
              ]}
            />

            {periodMode === 'custom' ? (
              <div className="gwh-datefield">
                <span className="gwh-date" role="button" tabIndex={0} onClick={(e) => e.currentTarget.querySelector('input')?.showPicker?.()}>
                  <span className="fl">{t('From')}</span>
                  <DateInput allowClear={false} style={{ width: 140 }} value={customRange.from.format('YYYY-MM-DD')} onChange={(e) => setCustomRange((c) => ({ ...c, from: dayjs(e.target.value) }))} />
                </span>
                <span className="gwh-date" role="button" tabIndex={0} onClick={(e) => e.currentTarget.querySelector('input')?.showPicker?.()}>
                  <span className="fl">{t('To')}</span>
                  <DateInput allowClear={false} style={{ width: 140 }} value={customRange.to.format('YYYY-MM-DD')} onChange={(e) => setCustomRange((c) => ({ ...c, to: dayjs(e.target.value) }))} />
                </span>
              </div>
            ) : (
              <PeriodNav
                onPrev={() => handleStep(-1)}
                onNext={() => handleStep(1)}
                onToday={periodOffset !== 0 ? handleTodayClick : undefined}
                prevLabel={t('Previous period')}
                nextLabel={t('Next period')}
                todayLabel={t('Today')}
              >
                {periodLabel}
              </PeriodNav>
            )}

            {showCalendar ? null : (
            <div className="schedule-page__zoom">
              <IconButton onClick={() => handleZoom(ZOOM_OUT_FACTOR)} disabled={!canZoomOut} aria-label={t('Zoom out')}>
                <ZoomOutOutlined />
              </IconButton>
              <IconButton onClick={() => handleZoom(ZOOM_IN_FACTOR)} disabled={!canZoomIn} aria-label={t('Zoom in')}>
                <ZoomInOutlined />
              </IconButton>
            </div>
            )}
          </>
        ) : null}
      />

      {scheduleTab === 'changes' ? (
        <AssignmentChangesLog />
      ) : showCalendar ? (
        <Spin spinning={isLoading}>
          <div className="schedule-cal-wrap schedule-cal-wrap--joined">
      {mode === 'employees' ? (
        <aside className="schedule-cal-people">
          {/* Same people column as in Månad: header cell level with the date header, list below (owner 12.11). */}
          <div className="schedule-cal-people__title">
            <span className="schedule-corner__month">{monthLabel}</span>
            <span className="schedule-corner__count">{`${t('Staff')} (${employeeRows.length})`}</span>
          </div>
          {employeeRows.map((r) => {
            const id = String(r.id);
            const on = !hiddenPeople.includes(id);
            const color = workerColorMap.get(id) || EVENT_COLORS[0];
            return (
              <label key={id} className="schedule-cal-people__row">
                <input type="checkbox" checked={on} onChange={() => togglePerson(id)} />
                <span className="schedule-cal-people__box" style={on ? { background: color, borderColor: color } : { borderColor: color }} aria-hidden="true" />
                <span className="schedule-cal-people__name">{r.title}</span>
              </label>
            );
          })}
        </aside>
      ) : null}
          <ScheduleCalendar
            days={calDays}
            assignments={assignments}
            visibleWorkerIds={calVisible}
            userMap={userMap}
            projectMap={projectMap}
            colorFor={(uid) => workerColorMap.get(String(uid)) || EVENT_COLORS[0]}
            lang={lang}
            t={t}
            onRangeSelect={handleCalRange}
            onItemClick={handleCalItem}
            onItemMove={handleCalMove}
            copying={!!copySrc}
            copyIds={copyIds}
            onItemCopy={(a) => startCopy(barIdsOf(a))}
            onItemMenu={(a, x, y) => setMenu({ x, y, ids: barIdsOf(a) })}
            onPasteDay={(day) => pasteCopy(day)}
          />
          </div>
        </Spin>
      ) : (
      <div className={`schedule-page__timeline-card${groups.length ? '' : ' schedule-page__timeline-card--empty'}`}>
        <Spin spinning={isLoading}>
          {groups.length ? (
            <Timeline
              groups={groups}
              items={items}
              visibleTimeStart={visibleRange.start}
              visibleTimeEnd={visibleRange.end}
              sidebarWidth={SIDEBAR_WIDTH}
              lineHeight={LINE_HEIGHT}
              itemHeightRatio={0.52}
              stackItems
              canMove={false}
              canResize={false}
              canChangeGroup={false}
              timeSteps={{ second: 1, minute: 1, hour: 1, day: 1, month: 1, year: 1 }}
              onTimeChange={handleTimeChange}
              onItemSelect={handleItemClick}
              onItemClick={handleItemClick}
              groupRenderer={renderGroup}
              itemRenderer={renderItem}
            >
              <TimelineHeaders>
                <SidebarHeader>
                  {({ getRootProps }) => (
                    <div {...getRootProps({ className: 'schedule-page__sidebar-header' })}>
                      <span className="schedule-corner__count">{`${mode === 'employees' ? t('Staff') : embedded ? t('Sub-projects') : t('Projects')} (${groups.length})`}</span>
                    </div>
                  )}
                </SidebarHeader>
                {/* Month sits over its weeks in the timeline, not in the corner (owner 09.12). */}
                <DateHeader
                  unit="month"
                  height={30}
                  labelFormat={([startTime]) => new Date(startTime.valueOf()).toLocaleDateString(lang, { month: 'long', year: 'numeric' })}
                />
                <DateHeader
                  unit="week"
                  height={30}
                  labelFormat={([startTime]) => `${t('Week')} ${getWeekNumber(new Date(startTime.valueOf()))}`}
                />
                <DateHeader
                  unit="day"
                  height={38}
                  intervalRenderer={({ getIntervalProps, intervalContext }) => {
                    // Adapt the day label to the column width so labels don't
                    // collide when zoomed out: wide → "Mon 20", narrow → "20",
                    // very narrow → blank (the Week band still gives context).
                    const w = intervalContext.interval.labelWidth;
                    const d = new Date(intervalContext.interval.startTime.valueOf());
                    // Fallback: if the width is unknown, show the full label rather
                    // than blanking it.
                    const text = !(w > 0) || w >= 40 ? formatDayLabel(d, lang) : w >= 14 ? String(d.getDate()) : '';
                    return (
                      <div {...getIntervalProps({ style: { cursor: 'default' } })} className="rct-dateHeader schedule-day-h">
                        <span>{text}</span>
                      </div>
                    );
                  }}
                />
              </TimelineHeaders>
              <TimelineMarkers>
                <TodayMarker>
                  {({ styles }) => (
                    <div
                      className="schedule-page__today-marker"
                      style={styles}
                    />
                  )}
                </TodayMarker>
              </TimelineMarkers>
            </Timeline>
          ) : (
            <Empty description={t('No schedule data yet')} />
          )}
        </Spin>
      </div>
      )}

      <AssignmentEditModal
        bar={editBar}
        projects={projects}
        onCancel={() => setEditBar(null)}
        onSave={handleSaveBar}
        onDelete={handleDeleteBar}
      />
      <TeamAssignModal
        open={teamAssignOpen}
        teams={teams}
        projects={projects}
        onCancel={() => setTeamAssignOpen(false)}
        onCreate={handleTeamAssign}
      />
      <TeamManagerModal
        open={teamsOpen}
        onClose={() => setTeamsOpen(false)}
        teams={teams}
        workers={teamWorkers}
        onChanged={loadTeams}
      />
      <OrderQuickModal
        open={!!orderInit}
        initial={orderInit}
        employees={workerOptions}
        orders={projects.filter((p) => !p.internal)}
        onEmployeeAdded={() => (user?.companyId ? fetchUsersByCompany(user.companyId) : null)}
        onCancel={() => setOrderInit(null)}
        onSave={handleOrderSave}
        onDelete={handleOrderDelete}
        onCopy={() => setOrderInit((o) => (o?.projectId ? {
          // Same order, people and time as a new booking — only the day is left to change.
          existingId: o.projectId, date: o.date, dateTo: o.dateTo, start: o.start, end: o.end, workerIds: o.workerIds, note: o.note,
        } : o))}
        deleteLabel={t('Delete order')}
      />
      {menu ? (
        <Dropdown
          open
          trigger={['click']}
          onOpenChange={(o) => { if (!o) setMenu(null); }}
          menu={{
            items: [
              { key: 'copy', icon: <CopyOutlined />, label: t('Copy') },
              { key: 'delete', icon: <DeleteOutlined />, label: t('Delete'), danger: true },
            ],
            onClick: ({ key }) => {
              const ids = menu.ids;
              setMenu(null);
              if (key === 'copy') startCopy(ids);
              else deleteBookings(ids);
            },
          }}
        >
          <span style={{ position: 'fixed', left: menu.x, top: menu.y, width: 1, height: 1 }} />
        </Dropdown>
      ) : null}
      {copySrc ? (
        <div className="schedule-undo" role="status">
          <span>{t('Click the day the copy should go to')}</span>
          <button type="button" onClick={() => setCopySrc(null)}>{t('Cancel')}</button>
        </div>
      ) : undo ? (
        <div className="schedule-undo" role="status">
          <span>{undo.label}</span>
          <button type="button" onClick={runUndo}>{t('Undo')}</button>
          <button type="button" className="schedule-undo__x" aria-label={t('Close')} onClick={() => { setUndo(null); clearTimeout(undoTimer.current); flushPending(); }}>×</button>
        </div>
      ) : null}
    </section>
  );
}
