import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons';
import { Button, IconButton, Segmented, PeriodNav, Select } from '@/src/ui-kit';
import ProjectFilterSelect from '@/src/shared/components/ProjectFilterSelect';
import GridWorkspaceHeader from '@/src/shared/components/GridWorkspaceHeader';
import { useNavigate, useLocation } from '@/src/shared/routing/routerCompat';
import { useHoursStore } from '@/src/store/hoursStore';
import { useInvoiceStore } from '@/src/store/invoiceStore';
import { usePayrollStore } from '@/src/store/payrollStore';
import { useAuthStore } from '@/src/store/authStore';
import { useLanguage } from '@/src/i18n/LanguageProvider';
import { useProjectStore } from '@/src/store/projectStore';
import { useSubcontractorStore } from '@/src/store/subcontractorStore';
import { getEntityId } from '@/src/utils/entityId';
import { appMessage } from '@/src/utils/appMessage';
import { buildTimesheet } from '@/src/features/shifts/timesheetPdf';
import { HOURS_VIEW_KEY, dayMonthLabel, dowOf, fmt, grp, isoWeek, monthYearLabel, netDayHours, periodRange } from '@/src/features/shifts/hoursUtils';
import { useHoursRule } from '@/src/features/shifts/useHoursRule';
import { exportHoursByEmployeeXlsx, exportHoursCsv, exportHoursXlsx, exportHoursPdf } from '@/src/features/shifts/hoursExport';
import { buildWorkerProjectBreakdown } from '@/src/features/shifts/hoursByProject';
import HoursRulesPopover from '@/src/features/shifts/components/HoursRulesPopover';
import { dayReportText } from '@/src/features/shifts/components/DayReport';
import { leaveOnDate, receiptsOnDate, summarizeDay } from '@/src/features/shifts/dayReport';
import { useDayExtras } from '@/src/features/shifts/useDayExtras';
import apiClient from '@/src/api/apiClient';
import './HoursPage.scss';
import DateInput from '@/src/shared/components/DateInput';
import { isSwedishDayOff } from '@/src/shared/swedishHolidays';

// Base widths of the sticky name and total columns (px) — see HoursPage.scss.
const NAME_W = 250;
const TOTAL_W = 92;
// Share of the spare width the name column takes (the total column gets the rest).
const NAME_SHARE = NAME_W / (NAME_W + TOTAL_W);

export default function HoursPage({ onRegisterExport, headerExtra = null } = {}) {
  const { grid, loading, fetchGrid, fetchProjectGrid, saveAdjustment, resetAdjustments } = useHoursStore();
  const { t, lang } = useLanguage();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const section = pathname.split('/').filter(Boolean)[0] || 'company'; // admin | company
  const setDraftPrefill = useInvoiceStore((s) => s.setDraftPrefill);
  const createPayrollRun = usePayrollStore((s) => s.create);
  const projectList = useProjectStore((s) => s.projects);
  const hasCapability = useAuthStore((s) => s.hasCapability);

  const [projectId, setProjectId] = useState(undefined);
  // Subcontractors: the company filters the grid by firm ('own' = own staff);
  // a subcontractor's contact only looks at its own people's hours — no edits,
  // no selection, no settings.
  const readOnly = useAuthStore((s) => s.user?.role) === 'subcontractor';
  const [firmId, setFirmId] = useState(undefined);
  const subcontractors = useSubcontractorStore((s) => s.subcontractors);
  const fetchSubcontractors = useSubcontractorStore((s) => s.fetchAll);
  useEffect(() => {
    fetchSubcontractors();
  }, [fetchSubcontractors]);
  const firmNameById = useMemo(
    () => new Map(subcontractors.map((firm) => [String(getEntityId(firm)), firm.name])),
    [subcontractors],
  );
  const firmOptions = useMemo(() => [
    { value: 'all', label: t('All firms') },
    { value: 'own', label: t('Own staff') },
    ...subcontractors.map((firm) => ({ value: String(getEntityId(firm)), label: firm.name })),
  ], [subcontractors, t]);
  const [basis, setBasis] = useState('planned'); // planned | actual
  const [dayWidth, setDayWidth] = useState(54); // grid zoom: px per day column
  // Card width left over after the day columns (a short period): it goes to
  // the name and total columns, as in the reference video — day columns keep
  // their zoom width and there is no empty column before the total (17.11).
  const [spare, setSpare] = useState(0);
  // Days of the NEXT period that fit into the free width: shown dimmed after
  // the period, so the grid fills the card without stretching (owner, 17.11).
  const [previewCount, setPreviewCount] = useState(0);
  // Real minimum widths of the name and total columns: their content can need
  // more than the base width (long total heading in some languages).
  const [colMin, setColMin] = useState({ name: NAME_W, tot: TOTAL_W });
  const fitRef = useRef({ spare: 0, colMin: { name: NAME_W, tot: TOTAL_W } });
  const [previewCells, setPreviewCells] = useState(() => new Map());
  const scrollRef = useRef(null);
  // Always opens on «2 veckor» = two whole weeks Mon–Sun: last week and this
  // week (owner 22.12, replaces «last month up to today» of 18.11).
  const [mode, setMode] = useState('2w'); // 2w | month | custom
  const [offset, setOffset] = useState(0); // whole-period steps from today
  const [custom, setCustom] = useState({
    from: dayjs().subtract(13, 'day'),
    to: dayjs(),
  });
  const viewReady = useRef(false);

  // Restore the last-used view (basis, project, rules). The period is not
  // restored: Arbetspass always opens on the two whole weeks (owner 22.12).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HOURS_VIEW_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.basis) setBasis(saved.basis);
        if (saved.projectId) setProjectId(saved.projectId);
        if (typeof saved.grace === 'number') setGrace(saved.grace);
        if (typeof saved.lunch === 'number') setLunch(saved.lunch);
        if (typeof saved.lunchMin === 'number') setLunchMin(saved.lunchMin);
      }
    } catch { /* ignore */ }
    viewReady.current = true;
  }, []);

  const selectMode = (nextMode) => { setMode(nextMode); setOffset(0); };
  const [grace, setGrace] = useState(20); // minutes
  // Unpaid lunch deducted from totals (billing/payroll), not from the displayed
  // per-day cells. `lunch` = hours/day, only on days worked >= `lunchMin` hours.
  const [lunch, setLunch] = useState(0);
  const [lunchMin, setLunchMin] = useState(6);
  const [showRules, setShowRules] = useState(false);
  // Shift-anchored "log your hours" reminder rule (company-wide).
  const { rule, ruleSaving, setRuleField, toggleRuleWeekday, saveRule } = useHoursRule();
  const [sort, setSort] = useState({ by: null, dir: 1 });
  const [selRows, setSelRows] = useState(() => new Set());
  const [selCols, setSelCols] = useState(() => new Set());
  const [editing, setEditing] = useState(null); // { workerId, date }
  const editValueRef = useRef('');

  const [from, to] = useMemo(() => periodRange(mode, custom, offset), [mode, custom, offset]);
  const fromKey = from.format('YYYY-MM-DD');
  const toKey = to.format('YYYY-MM-DD');

  // Persist the view once the initial restore has run.
  useEffect(() => {
    if (!viewReady.current) return;
    try {
      localStorage.setItem(HOURS_VIEW_KEY, JSON.stringify({
        basis,
        mode,
        offset,
        from: custom.from.format('YYYY-MM-DD'),
        to: custom.to.format('YYYY-MM-DD'),
        projectId: projectId ?? null,
        grace,
        lunch,
        lunchMin,
      }));
    } catch { /* ignore */ }
  }, [basis, mode, offset, custom, projectId, grace, lunch, lunchMin]);

  useEffect(() => {
    fetchGrid({ projectId, from: fromKey, to: toKey, subcontractorId: firmId });
  }, [fetchGrid, projectId, fromKey, toKey, firmId]);

  // Dagens rapport per worker and day (övertid, OB, Restid, Bil, Traktamente,
  // Frånvaro, comment, photos, receipts) — shown in the cell's title only, so
  // the grid keeps its three colours.
  const { leaves, expenses } = useDayExtras();
  const [periodShifts, setPeriodShifts] = useState([]);
  useEffect(() => {
    let alive = true;
    apiClient.get('/shifts/list', { params: { projectId, from: fromKey, to: toKey } })
      .then((res) => { if (alive) setPeriodShifts(res.data?.items || []); })
      .catch(() => { if (alive) setPeriodShifts([]); });
    return () => { alive = false; };
  }, [projectId, fromKey, toKey]);
  const shiftsByDay = useMemo(() => {
    const map = new Map();
    periodShifts.forEach((shift) => {
      const key = `${shift.workerId}|${shift.shiftDate}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(shift);
    });
    return map;
  }, [periodShifts]);
  const reportOf = (workerId, date) => dayReportText(
    summarizeDay(shiftsByDay.get(`${workerId}|${date}`) || []),
    { leave: leaveOnDate(leaves, workerId, date), receipts: receiptsOnDate(expenses, workerId, date) },
    t,
    lang,
  );
  const withReport = (title, workerId, date) => [title, reportOf(workerId, date)].filter(Boolean).join('\n') || undefined;

  // visible day columns
  const days = useMemo(() => {
    const out = [];
    let cur = from.startOf('day');
    const end = to.startOf('day');
    let guard = 0;
    while ((cur.isBefore(end) || cur.isSame(end)) && guard < 400) {
      out.push({
        date: cur.format('YYYY-MM-DD'),
        day: cur.date(),
        dow: dowOf(lang, cur.day()),
        // Swedish public holidays are days off like Sat/Sun (owner 30.12).
        we: cur.day() === 0 || cur.day() === 6 || isSwedishDayOff(cur.format('YYYY-MM-DD')),
        wk: isoWeek(cur),
        mk: cur.format('YYYY-MM'),
        ml: monthYearLabel(lang, cur),
      });
      cur = cur.add(1, 'day');
      guard += 1;
    }
    return out;
  }, [from, to, lang]);

  // Dimmed look-ahead columns: the days right after the period.
  const previewDays = useMemo(() => {
    const out = [];
    let cur = to.startOf('day').add(1, 'day');
    for (let i = 0; i < previewCount; i += 1) {
      out.push({
        date: cur.format('YYYY-MM-DD'),
        day: cur.date(),
        dow: dowOf(lang, cur.day()),
        // Swedish public holidays are days off like Sat/Sun (owner 30.12).
        we: cur.day() === 0 || cur.day() === 6 || isSwedishDayOff(cur.format('YYYY-MM-DD')),
        wk: isoWeek(cur),
        mk: cur.format('YYYY-MM'),
        ml: monthYearLabel(lang, cur),
      });
      cur = cur.add(1, 'day');
    }
    return out;
  }, [to, previewCount, lang]);
  const previewFrom = previewDays[0]?.date;
  const previewTo = previewDays[previewDays.length - 1]?.date;
  useEffect(() => {
    if (!previewFrom) { setPreviewCells(new Map()); return undefined; }
    let alive = true;
    const params = { from: previewFrom, to: previewTo };
    if (projectId) params.projectId = projectId;
    if (firmId) params.subcontractorId = firmId;
    apiClient.get('/hours', { params })
      .then((res) => {
        if (!alive) return;
        setPreviewCells(new Map((res.data?.workers || []).map((w) => [w.workerId, w.cells || {}])));
      })
      .catch(() => { if (alive) setPreviewCells(new Map()); });
    return () => { alive = false; };
  }, [projectId, firmId, previewFrom, previewTo]);
  const previewWeeks = useMemo(() => {
    const groups = [];
    previewDays.forEach((d) => {
      const last = groups[groups.length - 1];
      if (!last || last.wk !== d.wk) groups.push({ wk: d.wk, span: 1 });
      else last.span += 1;
    });
    return groups;
  }, [previewDays]);
  // A click on the dimmed days opens the next period.
  const goNextPeriod = () => {
    if (mode === 'custom') {
      const span = to.startOf('day').diff(from.startOf('day'), 'day') + 1;
      setCustom({ from: from.add(span, 'day'), to: to.add(span, 'day') });
    } else {
      setOffset((o) => o + 1);
    }
  };

  // Month band above the weeks (owner 22.12: «посмотреть и сразу понять, что
  // это за месяц»): one cell per month of the period, split where it changes.
  const groupMonths = (list) => {
    const groups = [];
    list.forEach((d) => {
      const last = groups[groups.length - 1];
      if (!last || last.mk !== d.mk) groups.push({ mk: d.mk, label: d.ml, span: 1 });
      else last.span += 1;
    });
    return groups;
  };
  const monthGroups = useMemo(() => groupMonths(days), [days]);
  const previewMonths = useMemo(() => groupMonths(previewDays), [previewDays]);

  const weekGroups = useMemo(() => {
    const groups = [];
    days.forEach((d) => {
      const last = groups[groups.length - 1];
      if (!last || last.wk !== d.wk) groups.push({ wk: d.wk, span: 1 });
      else last.span += 1;
    });
    return groups;
  }, [days]);

  const graceH = grace / 60;
  const valOf = (cell) => {
    // Under "Planned" the main number is the PLANNED value only — never fall back
    // to GPS/actual, otherwise a cell with no plan would show GPS as its main
    // figure (and inflate the planned totals).
    if (basis === 'planned') return cell.planned;
    if (basis === 'manual') return cell.manual ?? 0;
    return cell.actual;
  };
  const flagOf = (cell) => {
    if (cell.planned == null) return 'ok';
    // Only the worker's MANUAL entry is compared against the plan. GPS always
    // drifts a little (it is never exactly N h), so it must never flag on its
    // own. No manual entry yet → nothing to compare → neutral.
    if (cell.manual == null) return 'ok';
    // Compare against the NET planned that's actually shown (gross minus the
    // unpaid lunch), so a full net day matches instead of looking short.
    // Planned is already net of the project's lunch (backend), so compare as-is.
    const dev = cell.manual - cell.planned;
    if (dev > graceH) return 'over';
    if (-dev > graceH) return 'under';
    return 'ok';
  };
  // A day with no real data — no GPS, no Manual, not an admin-entered planned
  // correction, not a Frånvaro absence. The schedule-derived planned baseline
  // alone does NOT count: such a day reads as an empty cell and is never summed
  // (only actually worked / entered hours count). Editing it fills in a value.
  // Any saved planned correction counts — only admin actions write them, and a
  // typed value that happens to equal the schedule (e.g. 8 on an 8 h day) is
  // still a deliberate entry that must show. (Copy → next period skips pure
  // baseline cells, so it no longer seeds mirror rows.)
  const reallyEdited = (cell) => !!cell && !!cell.edited;
  // Planned view: today and upcoming days show the schedule itself (the plan is
  // what this view is for), so they're never blank. Past days with nothing
  // logged stay a no-show (amber dash) — see isNoShow.
  const todayKey = dayjs().format('YYYY-MM-DD');
  // Owner 30.12: the order's schedule fills every working day by itself —
  // past days too — so a past weekday keeps its planned hours instead of
  // turning into a no-show dash. Weekends/holidays carry no baseline.
  const upcomingPlan = (cell) =>
    basis === 'planned' && cell.planned != null && !!cell.date;
  const isBlank = (cell) =>
    !!cell && !cell.absent && !reallyEdited(cell) && !cell.actual && !cell.manual && !upcomingPlan(cell);
  // Per-day value as the grid cells, totals, export and invoice/payroll handoffs
  // show it. Planned comes from the backend already net of the project's lunch
  // (07:00–16:00 = 8 h), so only GPS/Manual get the unpaid-lunch rule here —
  // deducting it from Planned too made a 9 h window read 7 h.
  const netOf = (cell) =>
    isBlank(cell) ? 0 : (basis === 'planned' ? valOf(cell) : netDayHours(valOf(cell), lunch, lunchMin));
  // A scheduled working day up to today with no GPS and no Manual reads as a
  // no-show: the planned hours are removed and the cell shows an amber dash
  // (same "wasn't at work" signal as an approved Frånvaro absence). Today and
  // future days show the plan instead (see upcomingPlan).
  // A past weekday with nobody there (no GPS, no Manual) is cream. Weekends
  // are never a no-show — they're always grey (docs/hours-grid-rules.md).
  // Lön, fakturautkast and Tidsunderlag always take the worker's OWN entered
  // hours (Manuellt), whatever view is open — the plan is only a plan (owner
  // 30.12). Same unpaid-lunch rule as the Manual view; Frånvaro days are 0.
  const manualNetOf = (cell) =>
    (!cell || cell.absent || !cell.manual ? 0 : netDayHours(cell.manual, lunch, lunchMin));
  const isNoShow = (cell, date, weekend = false) =>
    date < todayKey && !weekend && (cell ? isBlank(cell) : true);
  const rowTotal = (w) => days.reduce((s, d) => {
    const c = w.cells[d.date];
    return s + (c ? netOf(c) || 0 : 0);
  }, 0);

  const workers = useMemo(() => {
    // Stamp each cell with its date so per-cell rules (upcoming plan vs past
    // no-show) can tell days apart without threading the date everywhere.
    const list = (grid.workers || []).map((w) => ({
      ...w,
      cells: Object.fromEntries(Object.entries(w.cells || {}).map(([date, c]) => [date, { ...c, date }])),
    }));
    if (sort.by === 'name') list.sort((a, b) => a.name.localeCompare(b.name) * sort.dir);
    else if (sort.by === 'total') list.sort((a, b) => (rowTotal(a) - rowTotal(b)) * sort.dir);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.workers, sort, days, basis, lunch, lunchMin]);

  const toggleSort = (by) => setSort((s) => (s.by === by ? { by, dir: -s.dir } : { by, dir: 1 }));
  const toggleRow = (id) => !readOnly && setSelRows((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleCol = (date) => !readOnly && setSelCols((s) => { const n = new Set(s); n.has(date) ? n.delete(date) : n.add(date); return n; });
  const toggleAll = () => !readOnly && setSelRows((s) => (s.size === workers.length ? new Set() : new Set(workers.map((w) => w.workerId))));
  const clearSel = () => { setSelRows(new Set()); setSelCols(new Set()); };

  // --- inline editing (Planned = adjustment) ---
  // Only Planned is hand-editable here. GPS is measured. Manual hours are the
  // WORKER's own reported time (entered in the app) — read-only to admins, so
  // the numbers a builder typed can't be changed from the office. This mirrors
  // the app, where Manual entry is self-only (an admin can never edit another
  // worker's Manual hours).
  // Days before the project's start are locked (the backend refuses them too).
  const beforeProjectStart = (pid, date) => {
    const start = grid.projectStarts?.[pid];
    return !!start && date < start;
  };
  const editableCell = (w, date) => {
    if (readOnly || basis !== 'planned') return false;
    const c = w.cells[date];
    const pid = c ? c.projectId : projectId;
    if (!pid || beforeProjectStart(pid, date)) return false;
    // Approved Frånvaro absences are managed under Absence, not typed over here.
    if (c) return !c.absent; // existing single-project cell
    return true; // empty cell: only when a specific project is selected in the filter
  };
  const startEdit = (workerId, date) => {
    // Pre-fill with the planned value as shown so a click lets you tweak
    // it — the number stays visible and is text-selected on focus, so typing a
    // new value replaces it without having to clear it first. Blurring without a
    // change is a no-op (commitEdit skips when the value is unchanged).
    const w = workers.find((x) => x.workerId === workerId);
    const c = w?.cells[date];
    editValueRef.current = c?.planned != null ? String(c.planned) : '';
    setEditing({ workerId, date });
  };
  const commitEdit = async (nav) => {
    if (!editing) return;
    const { workerId, date } = editing;
    const w = workers.find((x) => x.workerId === workerId);
    const c = w?.cells[date];
    const effProjectId = c?.projectId || projectId; // empty cell → the selected project
    const raw = String(editValueRef.current).trim();
    const v = parseFloat(raw.replace(',', '.'));
    setEditing(null);
    // Emptied input on a hand-entered cell = remove that entry, so the day goes
    // back to its schedule baseline (or blank). Previously an empty value was
    // ignored and a typed 0 could never be taken back.
    if (raw === '' && c?.edited && effProjectId) {
      try {
        await resetAdjustments({ projectId: effProjectId, workerId, from: date, to: date });
        await fetchGrid({ projectId, from: fromKey, to: toKey });
      } catch { /* handled in store */ }
      if (nav) nav();
      return;
    }
    // The typed number is the FINAL hours for the day (planned is stored and
    // shown net — the backend already takes the project's lunch off the baseline).
    // Skip only a no-op on a cell that already shows this value; on a blank
    // cell (schedule baseline, nothing logged) any typed value is saved.
    const unchanged = c && !isBlank(c) && v === c.planned;
    if (effProjectId && !Number.isNaN(v) && v >= 0 && !unchanged) {
      try {
        await saveAdjustment({ projectId: effProjectId, workerId, date, plannedHours: Math.round(v * 100) / 100 });
        await fetchGrid({ projectId, from: fromKey, to: toKey });
      } catch { /* handled in store */ }
    }
    if (nav) nav();
  };

  // Adopt the worker's own reported (Manual) hours as the planned value for the
  // day — one click on the yellow Manual number in a cell writes it as a planned
  // adjustment (e.g. planned 8 → worker reported 4 → cell becomes 4).
  const applyManual = async (workerId, date, manualHours, effProjectId) => {
    if (!effProjectId || manualHours == null) return;
    try {
      await saveAdjustment({ projectId: effProjectId, workerId, date, plannedHours: Math.round(manualHours * 100) / 100 });
      await fetchGrid({ projectId, from: fromKey, to: toKey });
      appMessage.success(t('Manual hours applied'));
    } catch { /* handled in store */ }
  };

  // Clear all planned corrections for the selected project in this period, so
  // the cells read the project's schedule baseline again (undo stuck test edits).
  const resetToSchedule = async () => {
    if (!projectId) {
      appMessage.info(t('Pick a project first to reset its planned hours.'));
      return;
    }
    try {
      const res = await resetAdjustments({ projectId, from: fromKey, to: toKey });
      await fetchGrid({ projectId, from: fromKey, to: toKey });
      appMessage.success(t('Planned hours reset to the schedule.'));
      return res;
    } catch { /* handled in store */ }
  };

  const nextEditable = (workerId, date, dir) => {
    const rowIdx = workers.findIndex((w) => w.workerId === workerId);
    const colIdx = days.findIndex((d) => d.date === date);
    let r = rowIdx;
    let c = colIdx;
    for (let g = 0; g < workers.length * days.length + 2; g += 1) {
      if (dir === 'down') r += 1;
      else if (dir === 'up') r -= 1;
      else if (dir === 'right') { c += 1; if (c >= days.length) { c = 0; r += 1; } }
      else if (dir === 'left') { c -= 1; if (c < 0) { c = days.length - 1; r -= 1; } }
      if (r < 0 || r >= workers.length || c < 0 || c >= days.length) return null;
      const w = workers[r];
      if (editableCell(w, days[c].date)) return { workerId: w.workerId, date: days[c].date };
    }
    return null;
  };
  const onEditKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); const nx = nextEditable(editing.workerId, editing.date, e.shiftKey ? 'up' : 'down'); commitEdit(() => nx && startEdit(nx.workerId, nx.date)); }
    else if (e.key === 'Tab') { e.preventDefault(); const nx = nextEditable(editing.workerId, editing.date, e.shiftKey ? 'left' : 'right'); commitEdit(() => nx && startEdit(nx.workerId, nx.date)); }
    else if (e.key === 'Escape') { setEditing(null); }
  };

  // --- bulk planning (planned basis) ---
  const [fillValue, setFillValue] = useState('');

  // Pre-fill the "Hours" (Fill) box with the TOTAL planned hours of the current
  // selection (net of lunch — the same number the summary bar shows and what the
  // invoice/payroll handoffs use). The admin can edit this total; Fill then spreads
  // it evenly across the selected working cells so the grid — and therefore the
  // invoice/payroll steps that read it — reflect the edited number.
  const defaultFill = useMemo(() => {
    if (!selRows.size && !selCols.size) return '';
    const cols = selCols.size ? days.filter((d) => selCols.has(d.date)) : days;
    const rows = selRows.size ? workers.filter((w) => selRows.has(w.workerId)) : workers;
    let sum = 0;
    let any = false;
    // Mirror the summary-bar total exactly (net of lunch, current basis) so the
    // white box shows the SUM of the selected hours and updates when the basis
    // (Planned / GPS / Manual) switches.
    rows.forEach((w) => cols.forEach((d) => {
      const c = w.cells[d.date];
      const v = c ? netOf(c) || 0 : 0;
      if (v) { sum += v; any = true; }
    }));
    return any ? String(Math.round(sum * 100) / 100) : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selRows, selCols, workers, days, basis, lunch, lunchMin]);

  // Seed the box whenever the selection (and thus the total) changes.
  useEffect(() => { setFillValue(defaultFill); }, [defaultFill]);

  const bulkPlan = async (entries) => {
    const valid = entries.filter((e) => e.projectId
      && e.plannedHours != null && !Number.isNaN(e.plannedHours) && e.plannedHours >= 0);
    if (!valid.length) return 0;
    await Promise.all(valid.map((e) => saveAdjustment(e).catch(() => null)));
    await fetchGrid({ projectId, from: fromKey, to: toKey });
    return valid.length;
  };

  const copyToNextPeriod = async () => {
    const span = days.length;
    // In month view, advancing by day-count would push the tail of a long month
    // past the next (shorter) month; add one calendar month so day-of-month is
    // preserved (and clamped) and nothing spills outside the target period.
    const nextDate = (date) => (mode === 'month'
      ? dayjs(date).add(1, 'month')
      : dayjs(date).add(span, 'day')).format('YYYY-MM-DD');
    const entries = [];
    workers.forEach((w) => days.forEach((d) => {
      const c = w.cells[d.date];
      // Only real corrections are copied; the schedule baseline fills the next
      // period by itself (copying it would seed rows that mask no-show days).
      if (!c || c.planned == null || !c.projectId || !c.edited) return;
      const target = nextDate(d.date);
      // Month copy keeps the day-of-month, so a weekday can land on a Sat/Sun —
      // weekends are days off, never fill them from a weekday.
      const targetDow = dayjs(target).day();
      if (!d.we && (targetDow === 0 || targetDow === 6)) return;
      entries.push({
        projectId: c.projectId,
        workerId: w.workerId,
        date: target,
        plannedHours: c.planned,
      });
    }));
    if (!entries.length) { appMessage.info(t('Nothing to copy')); return; }
    const n = await bulkPlan(entries);
    // Follow the copy into the next window so the result is visible.
    if (mode === 'custom') {
      setCustom((c) => ({ from: c.from.add(span, 'day'), to: c.to.add(span, 'day') }));
    } else {
      setOffset((o) => o + 1);
    }
    appMessage.success(`${n} ${t('shifts copied to next period')}`);
  };

  // --- selection summary ---
  const summary = useMemo(() => {
    const cols = [...selCols].filter((d) => days.some((x) => x.date === d));
    const rows = workers.filter((w) => selRows.has(w.workerId));
    const dayList = cols.length ? days.filter((d) => cols.includes(d.date)) : days;
    let hrs = 0;
    let label = '';
    if (rows.length) {
      hrs = rows.reduce((a, w) => a + dayList.reduce((s, d) => { const c = w.cells[d.date]; return s + (c ? netOf(c) || 0 : 0); }, 0), 0);
      label = `${rows.length} ${t(rows.length === 1 ? 'worker' : 'workers')}${cols.length ? ` × ${cols.length} ${t(cols.length > 1 ? 'days' : 'day')}` : ''}`;
    } else if (cols.length) {
      hrs = workers.reduce((a, w) => a + dayList.reduce((s, d) => { const c = w.cells[d.date]; return s + (c ? netOf(c) || 0 : 0); }, 0), 0);
      label = `${cols.length} ${t(cols.length > 1 ? 'days' : 'day')} · ${t('all workers')}`;
    }
    return { active: rows.length > 0 || cols.length > 0, label, hrs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selRows, selCols, workers, days, basis, lunch, lunchMin]);

  // daily totals
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dailyTotals = useMemo(() => days.map((d) => workers.reduce((s, w) => { const c = w.cells[d.date]; return s + (c ? netOf(c) || 0 : 0); }, 0)), [days, workers, basis, lunch, lunchMin]);
  const grandTotal = workers.reduce((s, w) => s + rowTotal(w), 0);

  // Build one normalized dataset for every export format. Day cells carry the
  // RAW value (what the grid shows); the Total and daily-total row are net of
  // the unpaid-lunch deduction, matching the on-screen grid.
  const buildExportData = () => {
    const num = (x) => (x == null ? null : Math.round(x * 100) / 100);
    // Header mirrors the on-screen grid: a Week-number band row on top and only
    // the date numbers below (no weekday names).
    const headers = [t('Employee'), ...days.map((d) => String(d.day)), `${t('Total')} (${basisLabel})`];
    const weekBands = weekGroups.map((g) => ({ label: `${t('Week')} ${g.wk}`, span: g.span }));
    // When rows are checked, export only that selection; otherwise export all.
    // Recompute the daily/grand totals from the exported subset so the Daily-
    // total row always matches the rows above it.
    const exportWorkers = selRows.size ? workers.filter((w) => selRows.has(w.workerId)) : workers;
    const rows = exportWorkers.map((w) => ({
      name: w.name,
      // Net of the unpaid-lunch deduction, matching the on-screen cell + totals.
      // An empty day (weekend, no hours) is written as 0, not left blank
      // (owner 19.11).
      cells: days.map((d) => { const c = w.cells[d.date]; return (!c || isBlank(c)) ? 0 : (num(netOf(c)) ?? 0); }),
      total: num(rowTotal(w)),
    }));
    const exportDailyTotals = days.map((d) => exportWorkers.reduce((s, w) => { const c = w.cells[d.date]; return s + (c ? netOf(c) || 0 : 0); }, 0));
    const exportGrandTotal = exportWorkers.reduce((s, w) => s + rowTotal(w), 0);
    const totalRow = { name: t('Daily total'), cells: exportDailyTotals.map(num), total: num(exportGrandTotal) };
    const subtitle = [basisLabel, lunch > 0 && basis !== 'planned' ? `−${fmt(lunch)} h ${t('Unpaid lunch').toLowerCase()} (≥ ${fmt(lunchMin)} h)` : '']
      .filter(Boolean).join(' · ');
    // The project the hours belong to goes on top of the file (owner 19.11):
    // the filtered project, else every project the exported rows have hours on.
    const exportIds = new Set(exportWorkers.map((w) => String(w.workerId)));
    const projectNames = new Set();
    const nameOfProject = (pid) => {
      const p = projectList.find((x) => String(getEntityId(x)) === String(pid));
      return p ? (p.name || p.location || '') : '';
    };
    if (projectId) {
      projectNames.add(nameOfProject(projectId));
    } else {
      exportWorkers.forEach((w) => days.forEach((d) => {
        const c = w.cells[d.date];
        if (c?.projectId && !isBlank(c)) projectNames.add(nameOfProject(c.projectId));
      }));
      periodShifts.forEach((sh) => {
        if (exportIds.has(String(sh.workerId)) && sh.shiftDate >= fromKey && sh.shiftDate <= toKey) {
          projectNames.add(sh.projectName || nameOfProject(sh.projectId));
        }
      });
    }
    const project = [...projectNames].filter(Boolean).sort((a, b) => a.localeCompare(b, 'sv')).join(', ')
      || t('All projects');
    return {
      fileBase: `hours_${fromKey}_${toKey}`,
      project,
      title: `${t('Hours')} · ${fromKey} – ${toKey}`,
      subtitle,
      headers,
      weekBands,
      rows,
      totalRow,
    };
  };

  // Excel per employee: every project each SELECTED worker logged hours on in
  // the period, in one file (Summary sheet + one sheet per employee) — always
  // all projects, even when the grid is filtered to one (a monthly report per
  // person must not need one export per project). The grid only knows a day's
  // project when it touched a single one, so load one grid per project for
  // this period and split with the same per-day rule as the grid.
  const exportByEmployee = async () => {
    if (!selRows.size) {
      appMessage.info(t('Select the employees to export — tick them in the list.'));
      return;
    }
    const projects = projectList;
    const projectName = (p) => p.name || p.location || getEntityId(p);
    const sorted = [...projects].sort((a, b) => projectName(a).localeCompare(projectName(b)));

    const projectGrids = [];
    // A few requests at a time — a company can have dozens of projects.
    for (let i = 0; i < sorted.length; i += 4) {
      const batch = sorted.slice(i, i + 4);
      const grids = await Promise.all(batch.map((p) => fetchProjectGrid({
        projectId: getEntityId(p), from: fromKey, to: toKey,
      })));
      grids.forEach((g, j) => projectGrids.push({ projectName: projectName(batch[j]), workers: g.workers }));
    }

    const exportWorkers = workers.filter((w) => selRows.has(w.workerId));
    const employees = buildWorkerProjectBreakdown({
      workers: [...exportWorkers].sort((a, b) => a.name.localeCompare(b.name)),
      projectGrids,
      dates: days.map((d) => d.date),
      dayValue: (c) => (isBlank(c) ? null : netOf(c)),
    });
    if (!employees.length) {
      appMessage.info('No hours in the current selection.');
      return;
    }

    const base = buildExportData();
    await exportHoursByEmployeeXlsx({
      fileBase: `hours_per_employee_${fromKey}_${toKey}`,
      title: base.title,
      subtitle: base.subtitle,
      dayHeaders: days.map((d) => String(d.day)),
      weekBands: base.weekBands,
      employees,
      labels: {
        summary: t('Summary'),
        employee: t('Employee'),
        project: t('Project'),
        total: `${t('Total')} (${basisLabel})`,
        dailyTotal: t('Daily total'),
        grandTotal: t('Total'),
      },
    });
  };

  const doExport = async (kind) => {
    if (kind === 'xlsx-employee') {
      try {
        await exportByEmployee();
      } catch {
        appMessage.error(t('Export failed'));
      }
      return;
    }
    const data = buildExportData();
    try {
      if (kind === 'xlsx') await exportHoursXlsx(data);
      else if (kind === 'pdf') await exportHoursPdf(data);
      else exportHoursCsv(data);
    } catch {
      appMessage.error(t('Export failed'));
    }
  };

  // Expose export to the parent (ShiftsPage) so the button/menu sits on the
  // tab-bar row. Register a stable wrapper that always calls the latest closure
  // via a ref — avoids re-registering on every render.
  const exportRef = useRef(doExport);
  exportRef.current = doExport;
  useEffect(() => {
    onRegisterExport?.((kind) => exportRef.current?.(kind));
    return () => onRegisterExport?.(null);
  }, [onRegisterExport]);

  const draftInvoice = () => {
    if (!summary.active) return;

    // Billing on a non-measured source (Planned/Manual instead of GPS) is a
    // financial-control decision, gated on the shifts.billingSource capability.
    if (!hasCapability('shifts.billingSource')) {
      appMessage.warning(
        t('You do not have permission to bill on this hours source. Only GPS/measured is allowed.'),
      );
      return;
    }

    const cols = [...selCols].filter((d) => days.some((x) => x.date === d));
    const dayList = cols.length ? days.filter((d) => cols.includes(d.date)) : days;
    const rows = selRows.size ? workers.filter((w) => selRows.has(w.workerId)) : workers;

    // Sum the selected hours (always the workers' Manual hours, owner 30.12) and
    // collect the projects those cells belong to.
    // «Intern tid» is paid but never billed — its cells are left out.
    const internalIds = new Set(projectList.filter((p) => p.internal).map(getEntityId));
    const projectIds = new Set();
    let totalHours = 0;
    for (const w of rows) {
      for (const d of dayList) {
        const c = w.cells[d.date];
        if (!c || internalIds.has(String(c.projectId))) continue;
        totalHours += manualNetOf(c);
        if (c.projectId) projectIds.add(String(c.projectId));
      }
    }
    totalHours = Math.round(totalHours * 100) / 100;
    if (!(totalHours > 0)) { appMessage.info('No hours in the current selection.'); return; }

    // Resolve a single project when possible: the active filter, otherwise the
    // only project present in the selection.
    const singleProjectId = projectId || (projectIds.size === 1 ? [...projectIds][0] : undefined);
    const project = singleProjectId
      ? projectList.find((p) => getEntityId(p) === singleProjectId)
      : undefined;
    const littera = project?.littera || '';
    const rawClient = project?.clientId;
    const clientId = typeof rawClient === 'object' ? rawClient?._id : rawClient;

    const dts = dayList.map((d) => d.date).sort();
    const dateSpan = dts.length ? `${dts[0]} – ${dts[dts.length - 1]}` : '';

    // Auto description = project name(s) + period; fully editable on the invoice.
    const nameOf = (pid) => projectList.find((p) => getEntityId(p) === pid)?.name;
    const projectLabel = project?.name
      || [...projectIds].map(nameOf).filter(Boolean).join(', ');
    const description = [projectLabel, dateSpan].filter(Boolean).join(' · ')
      || (dateSpan ? `${t('Work performed')} · ${dateSpan}` : t('Work performed'));

    // One summary line; the rate goes into À-price on the invoice form.
    const item = {
      description,
      quantity: totalHours,
      unit: 'h',
      price: 0,
      vatRate: 25,
    };

    // The timesheet behind the invoice (who worked which day) travels with the
    // draft, so it can be downloaded from the invoice form — optional.
    const timesheet = buildTimesheet({
      days: dayList,
      rows,
      hoursOf: (w, d) => {
        const c = w.cells[d.date];
        return !c || internalIds.has(String(c.projectId)) ? 0 : manualNetOf(c);
      },
      groupLabel: littera || projectLabel,
    });

    setDraftPrefill({
      projectId: singleProjectId,
      clientId: clientId || undefined,
      orderReference: littera || undefined,
      items: [item],
      timesheet,
    });
    navigate(`/${section}/invoicing/invoices/new`);
  };

  // «Tidsunderlag» straight from the grid (owner 18.11): the hours behind the
  // current selection — who worked which day — as a PDF to send along with an
  // invoice. Same file as the button on the invoice form, without money (no
  // price is known here). «Intern tid» is never billed, so it is left out.
  const downloadSelectionTimesheet = async () => {
    if (!summary.active) return;
    const cols = [...selCols].filter((d) => days.some((x) => x.date === d));
    const dayList = cols.length ? days.filter((d) => cols.includes(d.date)) : days;
    const rows = selRows.size ? workers.filter((w) => selRows.has(w.workerId)) : workers;
    const internalIds = new Set(projectList.filter((p) => p.internal).map(getEntityId));
    const projectIds = new Set();
    for (const w of rows) {
      for (const d of dayList) {
        const c = w.cells[d.date];
        if (c?.projectId && !internalIds.has(String(c.projectId))) projectIds.add(String(c.projectId));
      }
    }
    const singleProjectId = projectId || (projectIds.size === 1 ? [...projectIds][0] : undefined);
    const project = singleProjectId
      ? projectList.find((p) => getEntityId(p) === singleProjectId)
      : undefined;
    const nameOf = (pid) => projectList.find((p) => getEntityId(p) === pid)?.name;
    const projectLabel = project?.name || [...projectIds].map(nameOf).filter(Boolean).join(', ');
    const timesheet = buildTimesheet({
      days: dayList,
      rows,
      hoursOf: (w, d) => {
        const c = w.cells[d.date];
        return !c || internalIds.has(String(c.projectId)) ? 0 : manualNetOf(c);
      },
      groupLabel: project?.littera || projectLabel,
    });
    if (!(timesheet.totalHours > 0)) { appMessage.info('No hours in the current selection.'); return; }
    const { downloadTimesheetPdf } = await import('@/src/features/shifts/timesheetPdf');
    const first = timesheet.days[0]?.date;
    const last = timesheet.days[timesheet.days.length - 1]?.date;
    await downloadTimesheetPdf({
      timesheet,
      title: projectLabel || t('Timesheet'),
      rate: 0,
      labels: {
        week: lang === 'sv' ? 'v' : lang === 'nb' ? 'u' : 'W',
        totalHours: t('Total hrs'),
        totalAmount: t('Total amount'),
        rate: t('Price per hour'),
      },
      fileBase: `tidsunderlag-${first}-${last}`,
    });
  };

  const sendToPayroll = async () => {
    if (!summary.active) return;

    const cols = [...selCols].filter((d) => days.some((x) => x.date === d));
    const dayList = cols.length ? days.filter((d) => cols.includes(d.date)) : days;
    const rows = selRows.size ? workers.filter((w) => selRows.has(w.workerId)) : workers;

    // One payroll line per worker: their total hours (current basis) across the
    // selected days. The salary rate is resolved server-side from each worker's
    // stored hourlyRate.
    const lines = [];
    for (const w of rows) {
      let hrs = 0;
      for (const d of dayList) {
        const c = w.cells[d.date];
        if (c) hrs += manualNetOf(c);
      }
      hrs = Math.round(hrs * 100) / 100;
      if (hrs > 0) lines.push({ userId: w.workerId, name: w.name, hours: hrs });
    }
    if (!lines.length) { appMessage.info('No hours in the current selection.'); return; }

    const dts = dayList.map((d) => d.date).sort();

    try {
      const run = await createPayrollRun({
        periodFrom: dts[0],
        periodTo: dts[dts.length - 1],
        basis: 'manual',
        projectId: projectId || undefined,
        lines,
      });
      if (run) navigate(`/${section}/invoicing/payroll/${getEntityId(run)}`);
    } catch {
      // the store surfaces the error message
    }
  };

  const allSel = selRows.size > 0 && selRows.size === workers.length;
  const someSel = selRows.size > 0 && selRows.size < workers.length;
  const basisLabel = basis === 'planned' ? t('planned') : basis === 'manual' ? t('Manual') : t('GPS');

  // A look-ahead cell: the same colours and numbers as a period cell, dimmed
  // and read-only — it is not selected, not counted and not edited.
  const renderPreviewCell = (w, d, i) => {
    const c = previewCells.get(w.workerId)?.[d.date];
    const split = i > 0 && previewDays[i - 1].wk !== d.wk;
    const base = `h pv${d.we ? ' we' : ''}${i === 0 ? ' pv-first' : ''}${split ? ' wk-split' : ''}`;
    const props = { title: t('Next period'), onClick: goNextPeriod };
    if ((c && c.absent) || isNoShow(c, d.date, d.we)) {
      return <td key={d.date} {...props} className={`${base} flag-under absent`}><span className="big">–</span></td>;
    }
    if (!c || isBlank(c)) {
      return <td key={d.date} {...props} className={`${base} empty planned-fill`}><span className="big" /></td>;
    }
    const f = flagOf(c);
    const isDeviation = c.planned != null && (f === 'under' || f === 'over');
    const showDashes = c.planned != null && d.date <= todayKey;
    return (
      <td key={d.date} {...props} className={`${base}${isDeviation ? (f === 'under' ? ' flag-under' : ' flag-over') : ' planned-fill'}`}>
        <span className="big">
          {(basis === 'manual' && c.manual == null) || (basis === 'planned' && c.planned == null) ? '' : fmt(netOf(c))}
        </span>
        {basis === 'planned' ? (
          (c.actual || c.manual != null || showDashes) ? (
            <span className="measures">
              {c.actual
                ? <span className="m m-gps">{fmt(Math.round(c.actual * 10) / 10)}</span>
                : (showDashes ? <span className="m m-gps">–</span> : null)}
              {c.manual != null
                ? <span className="m m-manual">{fmt(c.manual)}</span>
                : (showDashes ? <span className="m m-manual">–</span> : null)}
            </span>
          ) : null
        ) : (
          c.planned != null ? <span className="alt">{fmt(c.planned)}</span> : null
        )}
      </td>
    );
  };

  fitRef.current = { spare, colMin };

  // Measure the width the day columns leave free inside the card.
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll || !days.length) return undefined;
    const measure = () => {
      // Real widths: a day column can be wider than the zoom width when its
      // numbers need it ("9,7 9,7").
      let dayCols = 0;
      const dayHeads = scroll.querySelectorAll('th.day:not(.pv)');
      dayHeads.forEach((th) => { dayCols += th.getBoundingClientRect().width; });
      // A column wider than the width we asked for sits at its content
      // minimum — remember that as its base.
      const { spare: curSpare, colMin: cur } = fitRef.current;
      const widthOf = (sel) => scroll.querySelector(sel)?.getBoundingClientRect().width || 0;
      const nameNow = widthOf('.name-h');
      const totNow = widthOf('.tot-h');
      const min = {
        name: nameNow > cur.name + curSpare * NAME_SHARE + 0.5 ? nameNow : cur.name,
        tot: totNow > cur.tot + curSpare * (1 - NAME_SHARE) + 0.5 ? totNow : cur.tot,
      };
      if (min.name !== cur.name || min.tot !== cur.tot) setColMin(min);
      const used = dayCols + min.name + min.tot;
      const free = Math.max(0, Math.floor(scroll.clientWidth - used - 3));
      // Whole look-ahead days first; what is left (less than a day) goes to
      // the name and total columns.
      const dayOuter = dayWidth + 0.5;
      const fit = Math.min(31, Math.floor(free / dayOuter));
      const rest = Math.max(0, Math.floor(free - fit * dayOuter));
      setPreviewCount((prev) => (prev === fit ? prev : fit));
      setSpare((prev) => (prev === rest ? prev : rest));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [days.length, workers.length, dayWidth, basis, lang]);

  return (
    <div className={`hours${readOnly ? ' hours--readonly' : ''}`} style={{
      '--day-w': `${dayWidth}px`,
      '--name-w': `${colMin.name + spare * NAME_SHARE}px`,
      '--tot-w': `${colMin.tot + spare * (1 - NAME_SHARE)}px`,
    }}>
      <GridWorkspaceHeader
        className="hours-header"
        toggleRow={(
          <>
            <span className="hours-cap grid-workspace-header__label">{t('Hours by')}</span>
            <Segmented
              value={basis}
              onChange={setBasis}
              options={[
                { value: 'planned', label: t('Planned'), color: '#2683f9' },
                { value: 'actual', label: t('GPS'), color: '#2f9e8f' },
                { value: 'manual', label: t('Manual'), color: '#d9880c' },
              ]}
            />
            <ProjectFilterSelect className="admin-table-filter-select hours-project-select" value={projectId} onChange={setProjectId} />
            {!readOnly && subcontractors.length ? (
              <Select
                className="admin-table-filter-select hours-project-select"
                placeholder={t('All firms')}
                value={firmId}
                onChange={(next) => setFirmId(next === 'all' ? undefined : next)}
                options={firmOptions}
              />
            ) : null}
            {readOnly ? null : (
            <div className="hours-rules-wrap">
              <IconButton className="hours-gear" title={t('Rules & settings')} onClick={() => setShowRules((v) => !v)}>⚙</IconButton>
              <HoursRulesPopover
                open={showRules}
                onClose={() => setShowRules(false)}
                grace={grace}
                setGrace={setGrace}
                lunch={lunch}
                setLunch={setLunch}
                lunchMin={lunchMin}
                setLunchMin={setLunchMin}
                rule={rule}
                ruleSaving={ruleSaving}
                setRuleField={setRuleField}
                toggleRuleWeekday={toggleRuleWeekday}
                saveRule={saveRule}
                onResetToSchedule={resetToSchedule}
                canReset={Boolean(projectId)}
              />
            </div>
            )}
            {headerExtra ? (
              <>
                <span className="grid-workspace-header__spacer" />
                {headerExtra}
              </>
            ) : null}
          </>
        )}
        periodRow={(
          <>
            <Segmented
              value={mode}
              onChange={selectMode}
              options={[
                { value: '2w', label: t('2 weeks') },
                { value: 'month', label: t('Month') },
                { value: 'custom', label: t('Custom') },
              ]}
            />
            {mode === 'custom' ? (
              <div className="hours-field">
                <span
                  className="hours-date"
                  role="button"
                  tabIndex={0}
                  onClick={(e) => e.currentTarget.querySelector('input')?.showPicker?.()}
                >
                  <span className="fl">{t('From')}</span>
                  <DateInput allowClear={false} style={{ width: 140 }} value={custom.from.format('YYYY-MM-DD')} onChange={(e) => setCustom((c) => ({ ...c, from: dayjs(e.target.value) }))} />
                </span>
                <span
                  className="hours-date"
                  role="button"
                  tabIndex={0}
                  onClick={(e) => e.currentTarget.querySelector('input')?.showPicker?.()}
                >
                  <span className="fl">{t('To')}</span>
                  <DateInput allowClear={false} style={{ width: 140 }} value={custom.to.format('YYYY-MM-DD')} onChange={(e) => setCustom((c) => ({ ...c, to: dayjs(e.target.value) }))} />
                </span>
              </div>
            ) : (
              <PeriodNav
                onPrev={() => setOffset((o) => o - 1)}
                onNext={() => setOffset((o) => o + 1)}
                onToday={offset !== 0 ? () => setOffset(0) : undefined}
                prevLabel={t('Previous period')}
                nextLabel={t('Next period')}
                todayLabel={t('Today')}
              >
                {dayMonthLabel(lang, from)} – {dayMonthLabel(lang, to)} {to.year()}
              </PeriodNav>
            )}
            <div className="hours-zoom">
              <IconButton onClick={() => setDayWidth((w) => Math.max(38, w - 8))} aria-label={t('Zoom out')}><ZoomOutOutlined /></IconButton>
              <IconButton onClick={() => setDayWidth((w) => Math.min(104, w + 8))} aria-label={t('Zoom in')}><ZoomInOutlined /></IconButton>
            </div>
            {basis === 'planned' && !readOnly ? (
              <Button variant="secondary" onClick={copyToNextPeriod}>{t('Copy → next period')}</Button>
            ) : null}
          </>
        )}
      />

      <div className="hours-card">
        <div className="hours-scroll" ref={scrollRef}>
          <table className="hours-grid">
            <thead>
              <tr>
                <th className="name-h" rowSpan={3}>
                  <div className="hd">
                    <button
                      type="button"
                      className={`mchk${allSel ? ' on' : ''}${someSel ? ' some' : ''}`}
                      onClick={toggleAll}
                      aria-label={t('Select all')}
                    >✓</button>
                    <button type="button" className="sorth" onClick={() => toggleSort('name')}>
                      {t('Employee')} {sort.by === 'name' ? (sort.dir > 0 ? '▲' : '▼') : ''}
                    </button>
                  </div>
                </th>
                {monthGroups.map((g, i) => (
                  <th key={g.mk} className={`mon${i ? ' mon-split' : ''}`} colSpan={g.span}>{g.label}</th>
                ))}
                {previewMonths.map((g, i) => (
                  <th key={`pv-${g.mk}`} className={`mon pv${i === 0 ? ' pv-first' : ' mon-split'}`} colSpan={g.span} onClick={goNextPeriod}>
                    {g.mk !== monthGroups[monthGroups.length - 1]?.mk ? g.label : ''}
                  </th>
                ))}
                <th className="spacer-h" rowSpan={3} aria-hidden="true" />
                <th className="tot-h" rowSpan={3}>
                  <button type="button" className="sorth" onClick={() => toggleSort('total')}>
                    {t('Total')} {basisLabel} {sort.by === 'total' ? (sort.dir > 0 ? '▲' : '▼') : ''}
                  </button>
                </th>
              </tr>
              <tr>
                {weekGroups.map((g, i) => (
                  <th key={g.wk} className={`wk${i ? ' wk-split' : ''}`} colSpan={g.span}>{t('Week')} {g.wk}</th>
                ))}
                {previewWeeks.map((g, i) => (
                  <th key={`pv-${g.wk}`} className={`wk pv${i === 0 ? ' pv-first' : ' wk-split'}`} colSpan={g.span} onClick={goNextPeriod}>
                    {g.span > 1 && g.wk !== days[days.length - 1]?.wk ? `${t('Week')} ${g.wk}` : ''}
                  </th>
                ))}
              </tr>
              <tr>
                {days.map((d, i) => {
                  const split = i > 0 && days[i - 1].wk !== d.wk;
                  const on = selCols.has(d.date);
                  return (
                    <th key={d.date} className={`day${d.we ? ' we' : ''}${split ? ' wk-split' : ''}${on ? ' colsel' : ''}`} onClick={() => toggleCol(d.date)}>
                      <span className={`cbx${on ? ' on' : ''}`}>✓</span>
                      <div className="dow">{d.dow}</div>
                      <div className="num">{d.day}</div>
                    </th>
                  );
                })}
                {previewDays.map((d, i) => (
                  <th
                    key={d.date}
                    className={`day pv${d.we ? ' we' : ''}${i === 0 ? ' pv-first' : ''}${i > 0 && previewDays[i - 1].wk !== d.wk ? ' wk-split' : ''}`}
                    title={t('Next period')}
                    onClick={goNextPeriod}
                  >
                    <span className="cbx" style={{ visibility: 'hidden' }}>✓</span>
                    <div className="dow">{d.dow}</div>
                    <div className="num">{d.day}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => {
                const sel = selRows.has(w.workerId);
                const nFlag = Object.values(w.cells).filter((c) => c.planned != null && !isBlank(c) && ['under', 'over'].includes(flagOf(c))).length;
                return (
                  <tr key={w.workerId} className={sel ? 'sel' : ''}>
                    <td className="name-c" onClick={() => toggleRow(w.workerId)}>
                      <div className="emp">
                        <span className={`chk${sel ? ' on' : ''}`}>✓</span>
                        <span className="avatar">{(w.name || '?').slice(0, 2).toUpperCase()}</span>
                        <span className="who">
                          <span className="nm">{w.name}{nFlag ? <span className="warnbadge">{nFlag}</span> : null}</span>
                          <span className="role">{[w.profession || w.role || '', firmNameById.get(String(w.subcontractorId || ''))].filter(Boolean).join(' · ')}</span>
                        </span>
                      </div>
                    </td>
                    {days.map((d, i) => {
                      const c = w.cells[d.date];
                      const split = i > 0 && days[i - 1].wk !== d.wk;
                      const on = selCols.has(d.date);
                      const cls = `h${d.we ? ' we' : ''}${split ? ' wk-split' : ''}${on ? ' colsel' : ''}`;
                      if ((c && c.absent) || isNoShow(c, d.date, d.we)) {
                        // Wasn't at work — either an approved Frånvaro absence or a
                        // past scheduled day with no GPS and no Manual. Planned is
                        // removed (uncounted) and the cell shows an amber dash so the
                        // admin notices and can follow up with the worker.
                        // A no-show stays editable, so hours can be entered
                        // retroactively for any day since the schedule started. An
                        // approved absence is managed under Frånvaro, not here.
                        const canEditNoShow = editableCell(w, d.date);
                        const editingNoShow = canEditNoShow && editing && editing.workerId === w.workerId && editing.date === d.date;
                        return (
                          <td
                            key={d.date}
                            className={`${cls} flag-under absent${canEditNoShow ? ' editable' : ''}`}
                            title={withReport(t('Absent'), w.workerId, d.date)}
                            onClick={() => canEditNoShow && startEdit(w.workerId, d.date)}
                          >
                            {editingNoShow ? (
                              <input
                                className="cell-edit"
                                type="number"
                                step="0.5"
                                min="0"
                                defaultValue={editValueRef.current}
                                autoFocus
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => { editValueRef.current = e.target.value; }}
                                onBlur={() => commitEdit()}
                                onKeyDown={onEditKey}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              <span className="big">–</span>
                            )}
                          </td>
                        );
                      }
                      if (!c || isBlank(c)) {
                        // No GPS, no Manual, no admin correction → empty & uncounted.
                        const canEditEmpty = editableCell(w, d.date);
                        const editingEmpty = editing && editing.workerId === w.workerId && editing.date === d.date;
                        return (
                          <td
                            key={d.date}
                            className={`${cls} empty planned-fill${canEditEmpty ? ' editable' : ''}`}
                            title={withReport('', w.workerId, d.date)}
                            onClick={() => canEditEmpty && startEdit(w.workerId, d.date)}
                          >
                            {editingEmpty ? (
                              <input
                                className="cell-edit"
                                type="number"
                                step="0.5"
                                min="0"
                                defaultValue={editValueRef.current}
                                autoFocus
                                onChange={(e) => { editValueRef.current = e.target.value; }}
                                onBlur={() => commitEdit()}
                                onKeyDown={onEditKey}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              <span className="big" />
                            )}
                          </td>
                        );
                      }
                      const f = flagOf(c);
                      const isEdited = basis === 'planned' && c.edited && c.orig != null && c.planned !== c.orig;
                      const isEditing = editing && editing.workerId === w.workerId && editing.date === d.date;
                      // Highlight deviation vs planned in every view: worked MORE
                      // than planned -> green (over), LESS -> amber (under), and a
                      // day that matches the plan keeps the calm lavender fill.
                      // Any deviation of the WORKED hours from the plan — GPS or
                      // the worker's Manual entry, more OR less — reads amber; a
                      // day that matches the plan stays calm lavender (purple).
                      // Shown in every view. (An edit only restyles the number,
                      // never the background.)
                      const isDeviation = c.planned != null && (f === 'under' || f === 'over');
                      const fc = isDeviation ? (f === 'under' ? ' flag-under' : ' flag-over') : '';
                      const plannedFill = !isDeviation ? ' planned-fill' : '';
                      // Under the big planned value we show the OTHER two measures
                      // as plain numbers (no arrow): GPS and the worker's Manual
                      // hours (yellow, clickable to adopt as the plan).
                      const eff = c.projectId || projectId;
                      const canApplyManual = basis === 'planned' && c.manual != null && editableCell(w, d.date) && !!eff;
                      let title = c.planned != null
                        ? `${t('Planned')} ${fmt(c.planned)} h · GPS ${fmt(c.actual)} h`
                        : `GPS ${fmt(c.actual)} h`;
                      if (c.manual != null) title = `${title} · ${t('Manual')} ${fmt(c.manual)} h`;
                      if (isEdited) {
                        title = `${title} · Edited: ${fmt(c.orig)} → ${fmt(c.planned)} h`;
                      }
                      // Planned view shows all three hours in the cell (owner 12.11, video):
                      // big = plan, under it GPS (green) and Manual (orange). On a planned day
                      // up to today a missing measure reads as a dash in its own colour.
                      const showDashes = c.planned != null && d.date <= todayKey;
                      const measures = basis === 'planned' ? (
                        (c.actual || c.manual != null || showDashes) ? (
                          <span className="measures">
                            {c.actual
                              ? <span className="m m-gps" title="GPS">{fmt(Math.round(c.actual * 10) / 10)}</span>
                              : (showDashes ? <span className="m m-gps" title="GPS">–</span> : null)}
                            {c.manual != null ? (
                              canApplyManual ? (
                                <button
                                  type="button"
                                  className="m m-manual"
                                  title={t('Manual — click to use as planned')}
                                  onClick={(e) => { e.stopPropagation(); applyManual(w.workerId, d.date, c.manual, eff); }}
                                >{fmt(c.manual)}</button>
                              ) : (
                                <span className="m m-manual" title={t('Manual')}>{fmt(c.manual)}</span>
                              )
                            ) : (showDashes ? <span className="m m-manual" title={t('Manual')}>–</span> : null)}
                          </span>
                        ) : null
                      ) : (
                        c.planned != null ? <span className="alt">{fmt(c.planned)}</span> : null
                      );
                      return (
                        <td
                          key={d.date}
                          className={`${cls}${fc}${plannedFill}${isEdited ? ' edited' : ''}${editableCell(w, d.date) ? ' editable' : ''}`}
                          title={withReport(title, w.workerId, d.date)}
                          onClick={() => editableCell(w, d.date) && startEdit(w.workerId, d.date)}
                        >
                          {isEditing ? (
                            <input
                              className="cell-edit"
                              type="number"
                              step="0.5"
                              min="0"
                              defaultValue={editValueRef.current}
                              placeholder={c.planned != null ? fmt(c.planned) : ''}
                              autoFocus
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => { editValueRef.current = e.target.value; }}
                              onBlur={() => commitEdit()}
                              onKeyDown={onEditKey}
                              onClick={(e) => e.stopPropagation()}
                            />
                          ) : (
                            <>
                              <span className="big">
                                {(basis === 'manual' && c.manual == null) || (basis === 'planned' && c.planned == null)
                                  ? ''
                                  : fmt(netOf(c))}
                              </span>
                              {measures}
                            </>
                          )}
                        </td>
                      );
                    })}
                    {previewDays.map((d, i) => renderPreviewCell(w, d, i))}
                    <td className="spacer-c" aria-hidden="true" />
                    <td className="tot-c">{grp(rowTotal(w))}</td>
                  </tr>
                );
              })}
              {!loading && workers.length === 0 ? (
                <tr><td className="hours-empty" colSpan={days.length + previewDays.length + 3}>{t('No hours for this period.')}</td></tr>
              ) : null}
              {workers.length ? (
                <tr className="totrow">
                  <td className="name-c">{t('Daily total')} · {basisLabel}</td>
                  {days.map((d, i) => {
                    const split = i > 0 && days[i - 1].wk !== d.wk;
                    const dayT = dailyTotals[i];
                    return <td key={d.date} className={`h${d.we ? ' we' : ''}${split ? ' wk-split' : ''}${selCols.has(d.date) ? ' colsel' : ''}`}>{dayT ? grp(dayT) : ''}</td>;
                  })}
                  {previewDays.map((d, i) => (
                    <td key={d.date} className={`h pv${d.we ? ' we' : ''}${i === 0 ? ' pv-first' : ''}`} />
                  ))}
                  <td className="spacer-c" aria-hidden="true" />
                  <td className="tot-c">{grp(grandTotal)}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {lunch > 0 && basis !== 'planned' ? (
        <p className="hours-lunchnote">
          {t('Totals exclude unpaid lunch')}: −{fmt(lunch)} h/{t('day')}
          {' '}({t('on days ≥')} {fmt(lunchMin)} h)
        </p>
      ) : null}

      {summary.active ? (
        <div className="hours-actionbar">
          <div className="inner">
            <span className="cnt">{summary.label}</span>
            <span className="dot" />
            <span className="hrs">{grp(summary.hrs)} h · {basisLabel}</span>
            <div className="abspace" />
            {basis === 'planned' ? (
              <span className="hours-fill">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={fillValue}
                  placeholder={t('Hours')}
                  onChange={(e) => setFillValue(e.target.value)}
                />
              </span>
            ) : null}
            <button type="button" className="btn2" onClick={clearSel}>{t('Clear')}</button>
            <button type="button" className="btn2" onClick={downloadSelectionTimesheet}>{t('Timesheet')}</button>
            <button type="button" className="btn2" onClick={sendToPayroll}>{t('Send to payroll')}</button>
            <button type="button" className="cta" onClick={draftInvoice}>{t('Prepare invoice draft →')}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
