import { useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import { LinkOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Button } from '@/src/ui-kit';
import { useT } from '@/src/i18n/LanguageProvider';
import apiClient from '@/src/api/apiClient';
import { formatApiError } from '@/src/utils/formError';
import AdminModal from '@/src/shared/components/AdminModal';
import ProjectCreateForm from '@/src/features/projects/components/ProjectCreateForm';
import SchedulePage from '@/src/features/schedule/SchedulePage';
import ScheduleShareModal from './ScheduleShareModal';
import { useProjectStore } from '@/src/store/projectStore';
import { usePaymentPlanStore } from '@/src/store/paymentPlanStore';
import { useAuthStore } from '@/src/store/authStore';
import { getEntityId } from '@/src/utils/entityId';
import { dayOf, daysBetween, followingShift, nextDay } from './subprojectTimeline';
import './ProjectSubprojectsTab.scss';

const idOf = (x) => (x && typeof x === 'object' ? getEntityId(x) : x);

// Sub-projects of an order (owner 09.12): the same Planering as in the menu,
// showing only this order's sub-projects, and the same order form to create or
// edit one (a sub-project is an order: place, team, client, dates, economy).
// Moving an end date asks whether the following sub-projects move too.
export default function ProjectSubprojectsTab({ project, projectId, onChanged }) {
  const t = useT();
  const { modal, message } = App.useApp();
  const user = useAuthStore((s) => s.user);
  const storeProjects = useProjectStore((s) => s.projects);
  const [form, setForm] = useState(null); // { edit: project | null }
  const [shareOpen, setShareOpen] = useState(false);

  const subs = useMemo(
    () => storeProjects
      .filter((p) => String(idOf(p.parentProjectId) || '') === String(projectId))
      .sort((a, b) => dayOf(a.beginningDate).localeCompare(dayOf(b.beginningDate))),
    [storeProjects, projectId],
  );

  // A new sub-project: the parent's place and client, starting the day after the last one ends.
  const lastEnd = subs.reduce((m, s) => (dayOf(s.endDate) > m ? dayOf(s.endDate) : m), '');
  const firstDay = nextDay(lastEnd) || dayOf(project?.beginningDate);
  const defaults = {
    parentProjectId: projectId,
    useLocationAsName: false,
    name: '',
    location: project?.location || '',
    locationLatitude: project?.locationLatitude,
    locationLongitude: project?.locationLongitude,
    ...(project?.locationRadiusMeters ? { locationRadiusMeters: project.locationRadiusMeters } : {}),
    clientId: idOf(project?.clientId) || undefined,
    ...(firstDay ? { beginningDate: dayjs(firstDay) } : {}),
  };

  const reload = () => {
    const store = useProjectStore.getState();
    if (user?.role === 'superadmin') return store.fetchAll();
    return user?.companyId ? store.fetchByCompany(user.companyId) : store.fetchMy();
  };

  // After an edit: a changed end date can push the following sub-projects.
  const afterSave = (before, saved) => {
    const oldEnd = dayOf(before?.endDate);
    const newEnd = dayOf(saved?.endDate);
    if (!oldEnd || !newEnd || oldEnd === newEnd) return;
    // The first planned end stays as the baseline its delay is measured from (Economy).
    if (!before.plannedEndDate) {
      apiClient.put(`/projects/${getEntityId(before)}`, { plannedEndDate: oldEnd }).then(() => reload()).catch(() => null);
    }
    const moves = followingShift(subs, getEntityId(before), oldEnd, newEnd);
    if (!moves.length) return;
    const days = daysBetween(oldEnd, newEnd);
    modal.confirm({
      title: t('Move the following sub-projects?'),
      content: `${days > 0 ? '+' : ''}${days} ${t('days')}: ${moves.map((m) => subs.find((s) => getEntityId(s) === m.id)?.name).join(', ')}`,
      okText: t('Move'),
      cancelText: t('Do not move'),
      onOk: async () => {
        try {
          await Promise.all(moves.map((m) => {
            const sub = subs.find((x) => getEntityId(x) === m.id);
            const baseline = !sub?.plannedEndDate && sub?.endDate ? { plannedEndDate: dayOf(sub.endDate) } : {};
            return apiClient.put(`/projects/${m.id}`, { beginningDate: m.beginningDate, ...(m.endDate ? { endDate: m.endDate } : {}), ...baseline });
          }));
          await reload();
        } catch (err) {
          message.error(formatApiError(err));
        }
      },
    });
  };

  // The order page may not have the company's orders loaded yet.
  useEffect(() => { reload()?.catch?.(() => null); }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const editing = form?.edit || null;

  return (
    <div className="subprojects-tab">
      {/* Same spot as «Customize» on the overview: right end of the tab row (owner 09.12). */}
      <div className="project-overview-tab__toolbar subprojects-tab__actions">
        {subs.length ? <Button variant="secondary" icon={<LinkOutlined />} onClick={() => setShareOpen(true)}>{t('Share')}</Button> : null}
        <Button icon={<PlusOutlined />} onClick={() => setForm({ edit: null })}>{t('Add sub-project')}</Button>
      </div>
      <ScheduleShareModal projectId={projectId} open={shareOpen} onClose={() => setShareOpen(false)} />
      {subs.length ? (
        <SchedulePage
          parentProjectId={projectId}
          onProjectClick={(id) => setForm({ edit: subs.find((s) => getEntityId(s) === id) || null })}
        />
      ) : (
        <p className="subprojects-tab__empty">{t('Split the order into sub-projects: concrete, frame, carpentry, electrics…')}</p>
      )}
      <AdminModal
        title={editing ? t('Edit project') : t('New sub-project')}
        saveForm="project-create-form"
        saveText={editing ? t('Save') : t('Add sub-project')}
        open={Boolean(form)}
        onCancel={() => setForm(null)}
        destroyOnHidden
        width={920}
      >
        {form ? (
          <ProjectCreateForm
            projectToEdit={editing}
            defaults={editing ? null : defaults}
            onSaved={(saved) => {
              // The server re-sums the order budget and the stage payment rows:
              // read them again so the bars show the new amount (owner 09.12).
              reload()?.catch?.(() => null);
              void usePaymentPlanStore.getState().fetchByProject(projectId);
              onChanged?.();
              if (editing) afterSave(editing, saved);
            }}
            onClose={() => setForm(null)}
          />
        ) : null}
      </AdminModal>
    </div>
  );
}
