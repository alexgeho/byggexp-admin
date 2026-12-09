import { useEffect, useState } from 'react';
import { App, Input, Switch } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { Button } from '@/src/ui-kit';
import AdminModal from '@/src/shared/components/AdminModal';
import apiClient from '@/src/api/apiClient';
import { useT } from '@/src/i18n/LanguageProvider';
import { formatApiError } from '@/src/utils/formError';

const SWITCHES = [
  ['people', 'Number of people'],
  ['names', 'Names'],
  ['budget', 'Budget'],
  ['invoices', 'Invoices'],
];
const TITLES = { client: 'For the client', crew: 'For the crew' };

// «Share» on an order's Planering (owner 09.12): two read-only links — the
// client's and the crew's — ready at once; per link, switches for what shows.
// Every switch saves straight away.
export default function ScheduleShareModal({ projectId, open, onClose }) {
  const t = useT();
  const { message } = App.useApp();
  const [links, setLinks] = useState([]);

  useEffect(() => {
    if (!open || !projectId) return;
    apiClient.get(`/projects/${projectId}/schedule-shares`)
      .then(({ data }) => setLinks(Array.isArray(data) ? data : []))
      .catch((e) => message.error(formatApiError(e, t('Could not load'))));
  }, [open, projectId, message, t]);

  const save = async (audience, patch) => {
    setLinks((list) => list.map((l) => (l.audience === audience
      ? { ...l, ...patch, show: { ...l.show, ...(patch.show || {}) } } : l)));
    try {
      const { data } = await apiClient.put(`/projects/${projectId}/schedule-shares/${audience}`, patch);
      setLinks((list) => list.map((l) => (l.audience === audience ? data : l)));
    } catch (e) {
      message.error(formatApiError(e, t('Could not save')));
    }
  };

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      message.success(t('Link copied'));
    } catch {
      message.error(t('Could not copy'));
    }
  };

  return (
    <AdminModal
      title={t('Share schedule')}
      open={open}
      onCancel={onClose}
      footer={<Button variant="primary" onClick={onClose}>{t('Done')}</Button>}
      width={640}
      destroyOnHidden
    >
      <div className="schedule-share">
        {links.map((l) => (
          <section key={l.audience} className="schedule-share__block">
            <div className="schedule-share__head">
              <h3 className="admin-modal-form__section-title">{t(TITLES[l.audience])}</h3>
              <label className="schedule-share__switch">
                <Switch checked={l.active} onChange={(v) => save(l.audience, { active: v })} />
                <span>{t('Link on')}</span>
              </label>
            </div>
            <div className="schedule-share__link">
              <Input value={l.url} readOnly disabled={!l.active} onFocus={(e) => e.target.select()} />
              <Button variant="secondary" icon={<CopyOutlined />} onClick={() => copy(l.url)} disabled={!l.active}>{t('Copy')}</Button>
            </div>
            <div className="schedule-share__show">
              {SWITCHES.map(([key, label]) => (
                <label key={key} className="schedule-share__switch">
                  <Switch
                    size="small"
                    checked={Boolean(l.show?.[key])}
                    disabled={!l.active}
                    onChange={(v) => save(l.audience, { show: { [key]: v } })}
                  />
                  <span>{t(label)}</span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>
    </AdminModal>
  );
}
