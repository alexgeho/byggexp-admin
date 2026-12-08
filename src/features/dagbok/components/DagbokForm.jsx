import { useEffect, useState } from 'react';
import { Button, Form, Input, InputNumber, Select, Space, Upload, message } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import apiClient from '@/src/api/apiClient';
import { useAuthStore } from '@/src/store/authStore';
import { useDagbokStore } from '@/src/store/dagbokStore';
import { getEntityId } from '@/src/utils/entityId';
import { resolveToolPhotoUrl } from '@/src/utils/toolPhotos';
import { useT } from '@/src/i18n/LanguageProvider';
import { formatApiError } from '@/src/utils/formError';
import DateInput from '@/src/shared/components/DateInput';
import { fetchPrefill, mergePrefill } from '@/src/features/dagbok/dagbokApi';
import { formatAdminDateTime } from '@/src/utils/formatDateTime';
import '../Dagbok.scss';

const today = () => new Date().toISOString().slice(0, 10);


// «+ Ny order» in the project select — the order is created on save.
const NEW_ORDER = '__new__';
export default function DagbokForm({ onClose, entryToEdit = null, defaultProjectId = null }) {
  const [form] = Form.useForm();
  const t = useT();
  const [projects, setProjects] = useState([]);
  const [photos, setPhotos] = useState(entryToEdit?.photoUrls || []);
  const [uploading, setUploading] = useState(false);
  const [signed, setSigned] = useState(entryToEdit?.signedAt ? entryToEdit : null);
  const [signing, setSigning] = useState(false);
  const canSign = user?.role && user.role !== 'worker';
  const watchProject = Form.useWatch('projectId', form);
  const watchDate = Form.useWatch('date', form);
  const create = useDagbokStore((s) => s.create);
  const update = useDagbokStore((s) => s.update);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    const load = async () => {
      const url = user?.role === 'superadmin' ? '/projects' : '/projects/my';
      try {
        const { data } = await apiClient.get(url);
        setProjects(data || []);
      } catch {
        setProjects([]);
      }
    };
    load();
  }, [user?.role]);

  useEffect(() => {
    if (entryToEdit) {
      form.setFieldsValue({ ...entryToEdit, projectId: entryToEdit.projectId || undefined });
      setPhotos(entryToEdit.photoUrls || []);
      return;
    }
    form.resetFields();
    form.setFieldsValue({ date: today(), crewCount: 0, projectId: defaultProjectId || undefined });
    setPhotos([]);
  }, [form, entryToEdit, defaultProjectId]);

  // New day: who was on site (shifts) goes into the hidden crew fields, so the
  // day and its PDF carry it without a field to fill (owner 08.12).
  useEffect(() => {
    if (entryToEdit || !watchProject || watchProject === NEW_ORDER || !watchDate) return undefined;
    let alive = true;
    fetchPrefill(watchProject, watchDate).then((data) => {
      if (!alive || !data) return;
      const patch = mergePrefill(form.getFieldsValue(['personnel', 'crewCount']), data);
      if (Object.keys(patch).length) form.setFieldsValue(patch);
    });
    return () => { alive = false; };
  }, [entryToEdit, watchProject, watchDate, form]);

  const toggleSign = async () => {
    setSigning(true);
    try {
      const id = getEntityId(entryToEdit);
      const { data } = signed
        ? await apiClient.delete(`/dagbok/${id}/sign`)
        : await apiClient.post(`/dagbok/${id}/sign`);
      setSigned(data?.signedAt ? data : null);
      useDagbokStore.setState((st) => ({
        entries: st.entries.map((e) => (getEntityId(e) === id ? data : e)),
      }));
    } catch (err) {
      message.error(formatApiError(err, t('Could not save')));
    } finally {
      setSigning(false);
    }
  };

  const uploadPhoto = async (file) => {
    if (!entryToEdit) {
      message.info(t('Save the entry first, then attach photos'));
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await apiClient.post(`/dagbok/${getEntityId(entryToEdit)}/photo`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPhotos(data?.photoUrls || []);
      message.success(t('Photo uploaded'));
    } catch (err) {
      message.error(formatApiError(err, 'Failed to upload photo'));
    } finally {
      setUploading(false);
    }
  };

  const onFinish = async (values) => {
    const { site, ...rest } = values;
    const payload = { ...rest, crewCount: Number(values.crewCount) || 0 };
    try {
      // «+ Ny order» picked: the order is created from the address typed here
      // (owner 08.12: choose an order or create a new one on this page).
      if (!entryToEdit && payload.projectId === NEW_ORDER) {
        const name = String(site || '').replace(/\s+/g, ' ').trim();
        const { data: project } = await apiClient.post('/projects', {
          name: name || `${t('Site diary')} ${payload.date || ''}`.trim(),
          location: name || undefined,
        });
        payload.projectId = getEntityId(project);
      }
      if (entryToEdit) {
        await update(getEntityId(entryToEdit), payload);
      } else {
        await create(payload);
      }
      onClose?.();
      form.resetFields();
    } catch (err) {
      message.error(formatApiError(err, 'Failed to save diary entry'));
    }
  };

  return (
    <Form id="dagbok-form" className="invoice-form" form={form} layout="vertical" onFinish={onFinish}>
      <div className="invoice-form__grid">
        <Form.Item
          name="projectId"
          label={t('Project')}
          rules={[{ required: true, message: t('Select a project') }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            disabled={!!entryToEdit}
            placeholder={t('Select a project')}
            options={[
              ...(entryToEdit ? [] : [{ value: NEW_ORDER, label: t('+ New order') }]),
              ...projects.map((p) => ({ value: getEntityId(p), label: p.name })),
            ]}
          />
        </Form.Item>

        {watchProject === NEW_ORDER ? (
          <Form.Item name="site" label={t('Address')}>
            <Input autoComplete="street-address" />
          </Form.Item>
        ) : null}

        <Form.Item name="date" label={t('Date')}>
          <DateInput />
        </Form.Item>

        <Form.Item name="crewCount" hidden><InputNumber /></Form.Item>
      </div>

      {/* Filled from the day's shifts, editable (owner 08.12: «и часы»). */}
      <Form.Item name="personnel" label={t('Crew and hours')}>
        <Input.TextArea rows={2} />
      </Form.Item>

      <Form.Item name="workPerformed" label={t('Work performed')}>
        <Input.TextArea rows={3} />
      </Form.Item>

      {/* ÄTA and Hinder apart (owner 08.12). */}
      <Form.Item name="deviations" label={t('ÄTA (changes and additional work)')}>
        <Input.TextArea rows={2} />
      </Form.Item>

      <Form.Item name="hinder" label={t('Hinder')}>
        <Input.TextArea rows={2} />
      </Form.Item>

      <Form.Item label={t('Photos')}>
        {photos.length ? (
          <Space wrap style={{ marginBottom: 8 }}>
            {photos.map((url) => (
              <a key={url} href={resolveToolPhotoUrl(url)} target="_blank" rel="noreferrer">
                <img
                  src={resolveToolPhotoUrl(url)}
                  alt="foto"
                  style={{ height: 72, width: 72, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
              </a>
            ))}
          </Space>
        ) : (
          <div style={{ color: 'var(--muted, #64748b)', fontSize: 13, marginBottom: 8 }}>
            {t('No photos yet')}
          </div>
        )}
        <Upload
          accept="image/*"
          showUploadList={false}
          beforeUpload={(file) => { void uploadPhoto(file); return false; }}
        >
          <Button icon={<UploadOutlined />} loading={uploading} disabled={!entryToEdit}>
            {t('Add photo')}
          </Button>
        </Upload>
      </Form.Item>

      {entryToEdit && (canSign || signed) ? (
        <div className="dagbok-sign">
          <span className={signed ? 'dagbok-sign__done' : 'dagbok-sign__todo'}>
            {signed
              ? t('Signed by {name}, {time}')
                .replace('{name}', signed.signedByName || '')
                .replace('{time}', formatAdminDateTime(signed.signedAt))
              : t('Not signed')}
          </span>
          {canSign ? (
            <Button onClick={toggleSign} loading={signing}>
              {signed ? t('Remove signature') : t('Sign the day')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Form>
  );
}
