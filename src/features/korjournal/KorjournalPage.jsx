'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Avatar, Button, DatePicker, Dropdown, Table, Tooltip } from 'antd';
import { CarOutlined, DownloadOutlined, TeamOutlined } from '@ant-design/icons';
import { Select } from '@/src/ui-kit';
import AdminTable from '@/src/shared/components/AdminTable';
import ProjectFilterSelect from '@/src/shared/components/ProjectFilterSelect';
import { DATE_PLACEMENTS } from '@/src/shared/components/DateInput';
import { useUsersInfo } from '@/src/shared/hooks/useEntitiesInfo';
import apiClient from '@/src/api/apiClient';
import { appMessage } from '@/src/utils/appMessage';
import { resolveUrl } from '@/src/utils/resolveUrl';
import { formatAdminDate } from '@/src/utils/formatDateTime';
import { useT } from '@/src/i18n/LanguageProvider';
import { monthRange } from '@/src/features/payroll/payrollPeopleUtils';
import { downloadKorjournal } from '@/src/features/payroll/korjournalDownload';
import { kmLabel } from '@/src/features/shifts/dayReport';
import { korjournalTotals, tripSourceLabel } from './korjournalUtils';
import './Korjournal.scss';

// Körjournal (owner 30.12): every business trip by car of the month, from the
// day reports — the same rows as the PDF / Excel the tax office gets. Filters
// and the export work on one table; the files are per person, as the law
// wants one journal per driver.
export default function KorjournalPage() {
  const t = useT();
  const [month, setMonth] = useState(() => dayjs().startOf('month'));
  const [projectId, setProjectId] = useState(undefined);
  const [workerId, setWorkerId] = useState(undefined);
  const [data, setData] = useState({ rows: [] });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const period = useMemo(() => monthRange(month), [month]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/shifts/korjournal-overview', { params: period });
      setData(res.data || { rows: [] });
    } catch {
      appMessage.error(t('Could not load the körjournal'));
      setData({ rows: [] });
    } finally {
      setLoading(false);
    }
  }, [period, t]);

  useEffect(() => { void load(); }, [load]);

  const allRows = useMemo(
    () => (data.rows || []).map((row, i) => ({ ...row, key: `${row.workerId}-${row.date}-${i}` })),
    [data.rows],
  );
  const workerIds = useMemo(() => [...new Set(allRows.map((r) => r.workerId))], [allRows]);
  const { users } = useUsersInfo(workerIds);

  const workerOptions = useMemo(() => {
    const names = new Map();
    allRows.forEach((r) => names.set(r.workerId, r.workerName || users[r.workerId]?.name || r.workerId));
    return [...names].map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'sv'));
  }, [allRows, users]);

  const rows = useMemo(() => allRows.filter((r) => (
    (!projectId || r.projectId === String(projectId)) && (!workerId || r.workerId === workerId)
  )), [allRows, projectId, workerId]);

  const totals = useMemo(() => korjournalTotals(rows), [rows]);
  const showCo2 = rows.some((r) => r.co2Kg != null);
  const selectedName = workerOptions.find((o) => o.value === workerId)?.label || '';

  const exportFile = async (format) => {
    setExporting(true);
    try {
      await downloadKorjournal({ workerId, name: selectedName, ...period, format });
    } catch {
      appMessage.error(t('Could not download the körjournal'));
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      title: t('Date'),
      dataIndex: 'date',
      key: 'date',
      width: 115,
      render: (date) => formatAdminDate(date),
    },
    {
      title: t('Worker'),
      key: 'worker',
      width: 200,
      sorter: (a, b) => String(a.workerName).localeCompare(String(b.workerName), 'sv'),
      render: (_, row) => {
        const name = row.workerName || users[row.workerId]?.name || '—';
        return (
          <span className="admin-table-user">
            <Avatar size={39} src={resolveUrl(users[row.workerId]?.avatarUrl)} className="admin-table-user__avatar">
              {name.charAt(0).toUpperCase()}
            </Avatar>
            <span className="admin-table-user__name">{name}</span>
          </span>
        );
      },
    },
    { title: t('From'), dataIndex: 'from', key: 'from', render: (v) => v || '—' },
    {
      title: t('To'),
      dataIndex: 'to',
      key: 'to',
      render: (v, row) => (
        <>
          {v || '—'}
          {row.estimated ? (
            <Tooltip title={t('Only km for the day, no trips — the address is the order’s')}>
              <span className="korjournal-estimated"> *</span>
            </Tooltip>
          ) : null}
        </>
      ),
    },
    { title: t('Purpose'), dataIndex: 'purpose', key: 'purpose', render: (v) => v || '—' },
    {
      title: t('Odometer'),
      key: 'odometer',
      width: 150,
      sorter: false,
      render: (_, row) => (row.odometerStart != null || row.odometerEnd != null
        ? `${row.odometerStart ?? '—'} – ${row.odometerEnd ?? '—'}`
        : '—'),
    },
    {
      title: t('Source'),
      key: 'source',
      width: 150,
      sorter: false,
      render: (_, row) => tripSourceLabel(row),
    },
    ...(showCo2 ? [{
      title: 'CO₂ (kg)',
      dataIndex: 'co2Kg',
      key: 'co2',
      width: 110,
      align: 'right',
      render: (v) => (v == null ? '—' : String(v).replace('.', ',')),
    }] : []),
    {
      title: 'Km',
      dataIndex: 'km',
      key: 'km',
      width: 110,
      align: 'right',
      render: (km) => kmLabel(Number(km) || 0),
    },
  ];

  const exportButton = (
    <Dropdown
      trigger={['click']}
      disabled={!workerId}
      menu={{
        items: [
          { key: 'pdf', label: t('Körjournal (PDF)'), onClick: () => void exportFile('pdf') },
          { key: 'xlsx', label: t('Körjournal (Excel)'), onClick: () => void exportFile('xlsx') },
        ],
      }}
    >
      <Button icon={<DownloadOutlined />} loading={exporting} disabled={!workerId}>
        {t('Export')}
      </Button>
    </Dropdown>
  );

  return (
    <AdminTable
      className="korjournal-table"
      dataSource={rows}
      columns={columns}
      rowKey="key"
      loading={loading}
      pagination={false}
      rowSelection={false}
      scroll={{ x: 1180 }}
      projectFilter={<ProjectFilterSelect value={projectId} onChange={setProjectId} />}
      toolbarStart={(
        <div className="admin-table-toolbar-filters">
          <Select
            className="admin-table-filter-select"
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('All employees')}
            value={workerId}
            onChange={setWorkerId}
            options={workerOptions}
            prefix={<TeamOutlined style={{ fontSize: 18, color: '#698196' }} />}
          />
          <DatePicker
            builtinPlacements={DATE_PLACEMENTS}
            picker="month"
            style={{ width: 180 }}
            value={month}
            allowClear={false}
            format="MMMM YYYY"
            onChange={(v) => v && setMonth(v.startOf('month'))}
          />
        </div>
      )}
      toolbarEnd={(
        // Always the same wrapper, so choosing a person never moves the row.
        <Tooltip title={workerId ? null : t('Choose one person to download their körjournal')}>
          <span>{exportButton}</span>
        </Tooltip>
      )}
      emptyState={{ icon: <CarOutlined />, title: t('No trips in this period') }}
      summary={() => (rows.length ? (
        <Table.Summary.Row className="korjournal-total">
          <Table.Summary.Cell index={0} colSpan={columns.length - 1}>
            <strong>{t('Total')}</strong>
            <span className="korjournal-total__split">
              {` · ${t('GPS-confirmed')} ${kmLabel(totals.gpsKm)} · ${t('manually')} ${kmLabel(totals.manualKm)}`}
            </span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={1} align="right">
            <strong>{kmLabel(totals.totalKm)}</strong>
          </Table.Summary.Cell>
        </Table.Summary.Row>
      ) : null)}
    />
  );
}
