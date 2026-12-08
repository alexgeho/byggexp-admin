import { useEffect, useState } from 'react';
import { message } from 'antd';
import { CloseOutlined, MailOutlined } from '@ant-design/icons';
import { Button, IconButton, Input } from '@/src/ui-kit';
import apiClient from '@/src/api/apiClient';
import { formatApiError } from '@/src/utils/formError';
import { useT } from '@/src/i18n/LanguageProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Superadmin only: who gets the owner's e-mails (new trial, demo request,
// unanswered leads). Add / remove saves at once — no separate Save button.
export default function NotifyRecipientsCard() {
  const t = useT();
  const [emails, setEmails] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiClient
      .get('/system/notify-recipients')
      .then(({ data }) => setEmails(data?.emails || []))
      .catch(() => {});
  }, []);

  const save = async (next) => {
    setBusy(true);
    try {
      const { data } = await apiClient.put('/system/notify-recipients', { emails: next });
      setEmails(data?.emails || []);
      return true;
    } catch (err) {
      message.error(formatApiError(err, t('Could not save')));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const email = draft.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      message.error(t('Please enter a valid email'));
      return;
    }
    if (emails.includes(email)) {
      setDraft('');
      return;
    }
    if (await save([...emails, email])) setDraft('');
  };

  return (
    <div className="profile-page__card notify-recipients">
      <div className="profile-page__card-header">
        <MailOutlined className="profile-page__card-icon" />
        <div>
          <h3 className="profile-page__card-title">{t('Admin notices')}</h3>
          <p className="profile-page__card-subtitle">
            {t('Who gets an e-mail about new trials, demo requests and unanswered leads.')}
          </p>
        </div>
      </div>

      {emails.map((email) => (
        <div key={email} className="notify-recipients__row">
          <span className="notify-recipients__email">{email}</span>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label={t('Remove')}
            title={t('Remove')}
            disabled={busy}
            onClick={() => save(emails.filter((e) => e !== email))}
          >
            <CloseOutlined />
          </IconButton>
        </div>
      ))}

      <div className="notify-recipients__add">
        <Input
          type="email"
          value={draft}
          placeholder="kollega@foretag.se"
          onChange={(e) => setDraft(e.target.value)}
          onPressEnter={add}
        />
        <Button htmlType="button" onClick={add} disabled={busy || !draft.trim()}>
          {t('Add')}
        </Button>
      </div>
    </div>
  );
}
