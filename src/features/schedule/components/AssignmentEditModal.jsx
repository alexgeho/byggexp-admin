import { useEffect, useState } from 'react';
import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import { Select, Button } from '@/src/ui-kit';
import { useT } from '@/src/i18n/LanguageProvider';
import AdminModal from '@/src/shared/components/AdminModal';
import { DATE_PLACEMENTS } from '@/src/shared/components/DateInput';

// Edit an existing assignment bar: change project, shift/resize its dates, or
// remove it. Persisted as day-rows by the parent (delete + recreate the range).
export default function AssignmentEditModal({ bar, projects, onCancel, onSave, onDelete }) {
  const t = useT();
  const [projectId, setProjectId] = useState(null);
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);

  useEffect(() => {
    if (bar) {
      setProjectId(bar.projectId);
      setFrom(dayjs(bar.dates[0]));
      setTo(dayjs(bar.dates[bar.dates.length - 1]));
    }
  }, [bar]);

  const projectOptions = (projects || []).map((p) => ({ value: String(p._id || p.id), label: p.name || 'Project' }));
  const invalid = !projectId || !from || !to || to.isBefore(from, 'day');

  return (
    <AdminModal
      open={Boolean(bar)}
      title={t('Edit assignment')}
      width={520}
      onCancel={onCancel}
      footer={[
        <Button key="del" variant="secondary" danger onClick={onDelete}>{t('Delete')}</Button>,
        <Button key="cancel" variant="secondary" onClick={onCancel}>{t('Cancel')}</Button>,
        <Button key="save" variant="primary" disabled={invalid} onClick={() => onSave({ projectId, from: from.format('YYYY-MM-DD'), to: to.format('YYYY-MM-DD') })}>{t('Save')}</Button>,
      ]}
    >
      <div className="schedule-assign-modal">
        <p className="schedule-assign-modal__row">{t('Employee')}: <b>{bar?.workerName}</b></p>
        <label className="schedule-assign-modal__field">
          <span>{t('Project')}</span>
          <Select value={projectId} onChange={setProjectId} options={projectOptions} showSearch optionFilterProp="label" style={{ width: '100%' }} />
        </label>
        <div className="schedule-assign-modal__dates">
          <label className="schedule-assign-modal__field">
            <span>{t('From')}</span>
            <DatePicker builtinPlacements={DATE_PLACEMENTS} value={from} onChange={setFrom} allowClear={false} style={{ width: '100%' }} />
          </label>
          <label className="schedule-assign-modal__field">
            <span>{t('To')}</span>
            <DatePicker builtinPlacements={DATE_PLACEMENTS} value={to} onChange={setTo} allowClear={false} style={{ width: '100%' }} />
          </label>
        </div>
      </div>
    </AdminModal>
  );
}
