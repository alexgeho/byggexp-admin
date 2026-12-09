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
  ['names', 'Staff names'],
  ['budget', 'Budget'],
  ['invoices', 'Invoices'],
];

// «Share» on an order's Planering (owner 09.12): one read-only link, ready at
// once, and switches for what it shows — the same link serves the client or
// the crew. Every switch saves straight away.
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
      width={700}
      destroyOnHidden
    >
      <div className="schedule-share">
        {links.slice(0, 1).map((l) => (
          <section key={l.audience} className="schedule-share__block">
            <div className="schedule-share__link">
              <Input value={l.url} readOnly disabled={!l.active} onFocus={(e) => e.target.select()} />
              <Button variant="secondary" icon={<CopyOutlined />} onClick={() => copy(l.url)} disabled={!l.active}>{t('Copy')}</Button>
            </div>
            <div className="schedule-share__show">
              <label className="schedule-share__switch">
                <Switch size="small" checked={l.active} onChange={(v) => save(l.audience, { active: v })} />
                <span>{t('Link on')}</span>
              </label>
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
            {/* Guests' pencil marks on the link (owner 09.12); the company can wipe them. */}
            {l.strokesCount ? (
              <div className="schedule-share__ink">
                <Button variant="secondary" onClick={() => save(l.audience, { clearStrokes: true })}>
                  {t('Clear the drawing')} ({l.strokesCount})
                </Button>
              </div>
            ) : null}
          </section>
        ))}
      </div>
    </AdminModal>
  );
}
