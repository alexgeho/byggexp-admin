'use client';

import { useCallback, useEffect, useState } from 'react';
import { message, Tag } from 'antd';
import { DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Segmented } from '@/src/ui-kit';
import apiClient from '@/src/api/apiClient';
import useBulkDelete from '@/src/shared/hooks/useBulkDelete';
import AdminTable from '@/src/shared/components/AdminTable';
import DataTable from '@/src/shared/components/DataTable';
import AdminTableActions, { getActionsColumnProps } from '@/src/shared/components/AdminTableActions';
import { useT } from '@/src/i18n/LanguageProvider';
import { formatAdminDate, formatAdminDateTime } from '@/src/utils/formatDateTime';

const fmt = (value) => {
  if (!value) return '—';
  try {
    return formatAdminDateTime(value);
  } catch {
    return String(value);
  }
};

// Superadmin-only. One table, three views (owner «считать лиды»):
// - Unconfirmed: self-serve sign-up requests that haven't confirmed their
//   email yet (confirmed ones become companies, see the Companies page);
// - Demo requests: demo forms sent from the site (GET /admin/leads);
// - Per week: trial sign-ups and demo requests for the last 12 weeks.
export default function RegistrationsListPage() {
  const t = useT();
  const [view, setView] = useState('pending');
  const [items, setItems] = useState([]);
  const [leads, setLeads] = useState({ demoRequests: [], weeks: [] });
  const [loading, setLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pending, leadData] = await Promise.all([
        apiClient.get('/admin/pending-registrations'),
        apiClient.get('/admin/leads'),
      ]);
      setItems(Array.isArray(pending.data) ? pending.data : []);
      setLeads({
        demoRequests: leadData.data?.demoRequests || [],
        weeks: leadData.data?.weeks || [],
      });
    } catch {
      message.error(t('Failed to load registration requests'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleDelete = async (id) => {
    try {
      await apiClient.delete(`/admin/pending-registrations/${id}`);
      message.success(t('Request deleted'));
      setItems((prev) => prev.filter((r) => r._id !== id));
    } catch {
      message.error(t('Failed to delete request'));
    }
  };

  const removeRegistration = useCallback(
    (id) => apiClient.delete(`/admin/pending-registrations/${id}`),
    [],
  );
  const bulkDelete = useBulkDelete(removeRegistration, fetchAll);

  const now = Date.now();

  const columns = [
    { title: t('Email'), dataIndex: 'email', key: 'email' },
    {
      title: t('Name / company'),
      key: 'name',
      render: (_, r) => r.companyName || r.userName || '—',
    },
    {
      title: t('Requested'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v) => fmt(v),
    },
    {
      title: t('Status'),
      key: 'status',
      // Wide enough (no ellipsis) so "Awaiting confirmation" isn't truncated.
      width: 200,
      ellipsis: false,
      render: (_, r) => {
        const expired = r.expiresAt && new Date(r.expiresAt).getTime() < now;
        return expired ? (
          <Tag color="default">{t('Expired')}</Tag>
        ) : (
          <Tag color="orange">{t('Awaiting confirmation')}</Tag>
        );
      },
    },
    {
      ...getActionsColumnProps(),
      key: 'actions',
      render: (_, record) => (
        <AdminTableActions
          items={[
            {
              key: 'delete',
              label: t('Delete'),
              icon: <DeleteOutlined />,
              danger: true,
              roles: ['superadmin'],
              confirmTitle: t('Delete request?'),
              confirmOkText: t('Delete'),
              confirmCancelText: t('Cancel'),
              onClick: () => handleDelete(record._id),
            },
          ]}
        />
      ),
    },
  ];

  const demoColumns = [
    {
      title: t('Requested'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (v) => fmt(v),
    },
    { title: t('Name'), dataIndex: 'name', key: 'name' },
    { title: t('Email'), dataIndex: 'email', key: 'email' },
    { title: t('Phone'), dataIndex: 'phone', key: 'phone' },
    { title: t('Page'), dataIndex: 'source', key: 'source' },
    { title: t('Came from'), dataIndex: 'channel', key: 'channel' },
    { title: t('Message'), dataIndex: 'message', key: 'message' },
  ];

  const weekColumns = [
    {
      title: t('Week'),
      dataIndex: 'week',
      key: 'week',
      // "2026-W50" → "50 · 2026-12-07" (ISO week number + its Monday).
      render: (v, r) => `${Number(String(v).split('-W')[1])} · ${formatAdminDate(r.start)}`,
    },
    { title: t('Trial sign-ups'), dataIndex: 'registrations', key: 'registrations', align: 'right' },
    { title: t('Demo requests'), dataIndex: 'demoRequests', key: 'demoRequests', align: 'right' },
  ];

  const weekTotals = leads.weeks.reduce(
    (sum, w) => ({
      registrations: sum.registrations + (w.registrations || 0),
      demoRequests: sum.demoRequests + (w.demoRequests || 0),
    }),
    { registrations: 0, demoRequests: 0 },
  );
  const weekSummary = () => (
    <DataTable.Summary.Row>
      <DataTable.Summary.Cell index={0}><strong>{t('Total')}</strong></DataTable.Summary.Cell>
      <DataTable.Summary.Cell index={1} align="right"><strong>{weekTotals.registrations}</strong></DataTable.Summary.Cell>
      <DataTable.Summary.Cell index={2} align="right"><strong>{weekTotals.demoRequests}</strong></DataTable.Summary.Cell>
    </DataTable.Summary.Row>
  );

  const toolbarStart = (
    <Segmented
      value={view}
      onChange={setView}
      options={[
        { value: 'pending', label: t('Unconfirmed') },
        { value: 'demo', label: t('Demo requests') },
        { value: 'weeks', label: t('Per week') },
      ]}
    />
  );

  const toolbarEnd = (
    <Button icon={<ReloadOutlined />} onClick={fetchAll}>
      {t('Refresh')}
    </Button>
  );

  if (view === 'demo') {
    return (
      <AdminTable
        key="demo"
        dataSource={leads.demoRequests}
        columns={demoColumns}
        rowKey="_id"
        loading={loading}
        rowSelection={false}
        toolbarStart={toolbarStart}
        toolbarEnd={toolbarEnd}
      />
    );
  }

  if (view === 'weeks') {
    return (
      <AdminTable
        key="weeks"
        dataSource={leads.weeks}
        columns={weekColumns}
        rowKey="week"
        loading={loading}
        rowSelection={false}
        showSearch={false}
        pagination={false}
        summary={weekSummary}
        toolbarStart={toolbarStart}
        toolbarEnd={toolbarEnd}
      />
    );
  }

  return (
    <AdminTable
      key="pending"
      dataSource={items}
      columns={columns}
      rowKey="_id"
      loading={loading}
      toolbarStart={toolbarStart}
      toolbarEnd={toolbarEnd}
      onBulkDelete={bulkDelete}
    />
  );
}
