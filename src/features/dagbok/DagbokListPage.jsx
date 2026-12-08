import { useEffect, useMemo, useState } from 'react';
import { Popover, Tag, message } from 'antd';
import {
  CheckCircleOutlined, DeleteOutlined, EditOutlined, FilePdfOutlined, LinkOutlined, PictureOutlined,
  ReadOutlined, WarningOutlined,
} from '@ant-design/icons';
import { Button, Input } from '@/src/ui-kit';
import { downloadDagbokPdf } from '@/src/features/dagbok/dagbokApi';
import { formatApiError } from '@/src/utils/formError';
import apiClient from '@/src/api/apiClient';
import AdminModal from '@/src/shared/components/AdminModal';
import AdminTable from '@/src/shared/components/AdminTable';
import AdminTableActions, { getActionsColumnProps } from '@/src/shared/components/AdminTableActions';
import ProjectFilterSelect from '@/src/shared/components/ProjectFilterSelect';
import useAddButton from '@/src/shared/hooks/useAddButton';
import useBulkDelete from '@/src/shared/hooks/useBulkDelete';
import DagbokForm from '@/src/features/dagbok/components/DagbokForm';
import { useAuthStore } from '@/src/store/authStore';
import { useDagbokStore } from '@/src/store/dagbokStore';
import { getEntityId } from '@/src/utils/entityId';
import { useT } from '@/src/i18n/LanguageProvider';
import { formatAdminDate } from '@/src/utils/formatDateTime';
import { useModuleStore, isModuleEnabled } from '@/src/store/moduleStore';
import NewDeviationModal from '@/src/features/avvik/components/NewDeviationModal';
import './Dagbok.scss';

const truncate = (v, n = 60) => {
  const s = String(v || '');
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

// Dagbok — construction site diary, as its own section with a project filter.
export default function DagbokListPage() {
  const { entries, loading, fetchAll, remove } = useDagbokStore();
  const t = useT();
  const user = useAuthStore((s) => s.user);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [projectFilter, setProjectFilter] = useState(null);
  const [projects, setProjects] = useState([]);
  const canDelete = ['superadmin', 'companyAdmin', 'projectAdmin'].includes(user?.role);
  const bulkDelete = useBulkDelete(remove);
  // An entry's free-text «Avvik / hinder» can become a tracked deviation.
  const avvikEnabled = isModuleEnabled(useModuleStore((s) => s.enabled), 'avvik');
  const [deviationPrefill, setDeviationPrefill] = useState(null);

  const canSign = Boolean(user?.role) && user.role !== 'worker';
  const [shareUrl, setShareUrl] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // The client link of the chosen project (read-only diary + PDF, no login).
  useEffect(() => {
    setShareUrl(null);
    setShareOpen(false);
    if (!projectFilter) return;
    apiClient.get('/dagbok/share', { params: { projectId: projectFilter } })
      .then(({ data }) => setShareUrl(data?.url || null))
      .catch(() => {});
  }, [projectFilter]);

  const share = async () => {
    try {
      const { data } = shareUrl
        ? { data: { url: shareUrl } }
        : await apiClient.post('/dagbok/share', { projectId: projectFilter });
      setShareUrl(data.url);
      setShareOpen(true);
      await navigator.clipboard?.writeText(data.url).catch(() => {});
      message.success(t('Copied'));
    } catch (err) {
      message.error(formatApiError(err, t('Could not save')));
    }
  };

  const stopSharing = async () => {
    try {
      await apiClient.delete('/dagbok/share', { params: { projectId: projectFilter } });
      setShareUrl(null);
      setShareOpen(false);
    } catch (err) {
      message.error(formatApiError(err, t('Could not save')));
    }
  };

  const pdf = async ({ projectId, from, to }) => {
    setPdfBusy(true);
    try {
      await downloadDagbokPdf({ projectId, from, to });
    } catch (err) {
      message.error(formatApiError(err, t('Could not create PDF')));
    } finally {
      setPdfBusy(false);
    }
  };

  const toggleSign = async (record) => {
    const id = getEntityId(record);
    try {
      const { data } = record.signedAt
        ? await apiClient.delete(`/dagbok/${id}/sign`)
        : await apiClient.post(`/dagbok/${id}/sign`);
      useDagbokStore.setState((st) => ({
        entries: st.entries.map((e) => (getEntityId(e) === id ? data : e)),
      }));
    } catch (err) {
      message.error(formatApiError(err, t('Could not save')));
    }
  };

  const showModal = (record = null) => { setEditing(record); setModalOpen(true); };
  const closeModal = () => { setEditing(null); setModalOpen(false); };

  useAddButton(() => showModal(), 'Add diary entry');

  useEffect(() => {
    void fetchAll(projectFilter || undefined);
  }, [fetchAll, projectFilter]);

  useEffect(() => {
    const load = async () => {
      const url = user?.role === 'superadmin' ? '/projects' : '/projects/my';
      try {
        const { data } = await apiClient.get(url);
        setProjects(data || []);
      } catch { /* ignore */ }
    };
    load();
  }, [user?.role]);

  const projectNames = useMemo(
    () => Object.fromEntries(projects.map((p) => [getEntityId(p), p.name])),
    [projects],
  );

  const columns = useMemo(() => [
    { title: t('Date'), dataIndex: 'date', key: 'date', width: 120, render: (v) => (v ? formatAdminDate(v) : '—') },
    {
      title: t('Project'),
      key: 'project',
      render: (_, r) => (r.projectId ? projectNames[String(r.projectId)] || '—' : '—'),
    },
    {
      title: t('Weather'),
      key: 'weather',
      render: (_, r) => [r.temperature, r.weather].filter(Boolean).join(' · ') || '—',
    },
    { title: t('Crew on site'), dataIndex: 'crewCount', key: 'crewCount', align: 'right', render: (v) => v || 0 },
    { title: t('Work performed'), dataIndex: 'workPerformed', key: 'workPerformed', render: (v) => truncate(v) || '—' },
    {
      title: t('Photos'),
      dataIndex: 'photoUrls',
      key: 'photoUrls',
      align: 'center',
      width: 80,
      render: (v) => (v?.length ? <Tag icon={<PictureOutlined />}>{v.length}</Tag> : '—'),
    },
    {
      title: t('Signed'),
      key: 'signed',
      width: 150,
      render: (_, r) => (r.signedAt ? (
        <Tag className="pill-tag" color="green" icon={<CheckCircleOutlined />}>{r.signedByName || t('Signed')}</Tag>
      ) : '—'),
    },
    {
      ...getActionsColumnProps(),
      key: 'actions',
      render: (_, record) => (
        <AdminTableActions
          items={[
            {
              key: 'edit',
              label: t('Edit'),
              icon: <EditOutlined />,
              roles: ['superadmin', 'companyAdmin', 'projectAdmin'],
              onClick: () => showModal(record),
            },
            canSign && {
              key: 'sign',
              label: record.signedAt ? t('Remove signature') : t('Sign the day'),
              icon: <CheckCircleOutlined />,
              onClick: () => toggleSign(record),
            },
            {
              key: 'pdf',
              label: t('PDF for the day'),
              icon: <FilePdfOutlined />,
              onClick: () => pdf({ projectId: record.projectId, from: record.date, to: record.date }),
            },
            avvikEnabled && String(record.deviations || '').trim() && {
              key: 'deviation',
              label: t('Create deviation'),
              icon: <WarningOutlined />,
              onClick: () => {
                const text = String(record.deviations).trim();
                setDeviationPrefill({
                  projectId: record.projectId,
                  title: text.split(/\r?\n/)[0].slice(0, 200),
                  description: text,
                  category: 'hms',
                  source: { type: 'dagbok', id: getEntityId(record) },
                });
              },
            },
            {
              key: 'delete',
              label: t('Delete'),
              icon: <DeleteOutlined />,
              danger: true,
              roles: ['superadmin', 'companyAdmin', 'projectAdmin'],
              confirmTitle: t('Delete diary entry?'),
              confirmOkText: t('Delete'),
              confirmCancelText: t('Cancel'),
              onClick: () => remove(getEntityId(record)),
            },
          ]}
        />
      ),
    },
  ], [projectNames, remove, t, avvikEnabled, canSign]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <AdminTable
        dataSource={entries}
        columns={columns}
        rowKey="_id"
        loading={loading}
        scroll={{ x: 960 }}
        onBulkDelete={canDelete ? bulkDelete : null}
        projectFilter={(
          <div className="admin-table-toolbar-filters dagbok-filters">
            <ProjectFilterSelect
              value={projectFilter || undefined}
              onChange={(value) => setProjectFilter(value ?? null)}
            />
            {projectFilter ? (
              <>
                <Button variant="secondary" onClick={() => pdf({ projectId: projectFilter })} disabled={pdfBusy}>
                  <FilePdfOutlined /> PDF
                </Button>
                {canSign ? (
                  <Popover
                    open={shareOpen && Boolean(shareUrl)}
                    onOpenChange={(v) => setShareOpen(v)}
                    trigger="click"
                    placement="bottomLeft"
                    content={(
                      <div className="dagbok-share">
                        <p className="dagbok-share__hint">{t('The client sees this project’s diary and can download the PDF — no login.')}</p>
                        <Input value={shareUrl || ''} readOnly onFocus={(e) => e.target.select()} />
                        <button type="button" className="dagbok-share__stop" onClick={stopSharing}>
                          {t('Stop sharing')}
                        </button>
                      </div>
                    )}
                  >
                    <Button variant="secondary" onClick={share}>
                      <LinkOutlined /> {t('Share with client')}
                    </Button>
                  </Popover>
                ) : null}
              </>
            ) : null}
          </div>
        )}
        emptyState={{
          icon: <ReadOutlined />,
          title: t('No diary entries yet'),
          description: t('Keep a daily site log — weather, work done, who was on site — for documentation.'),
          actionLabel: t('Add your first diary entry'),
          onAction: () => showModal(),
        }}
      />

      <AdminModal
        title={editing ? t('Edit diary entry') : t('New diary entry')}
        saveForm="dagbok-form"
        open={modalOpen}
        onCancel={closeModal}
        destroyOnHidden
        width={880}
      >
        <DagbokForm onClose={closeModal} entryToEdit={editing} defaultProjectId={projectFilter} />
      </AdminModal>
      <NewDeviationModal
        open={Boolean(deviationPrefill)}
        prefill={deviationPrefill}
        onClose={() => setDeviationPrefill(null)}
      />
    </>
  );
}
