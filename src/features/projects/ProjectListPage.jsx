import { useEffect, useState, useMemo, useCallback } from 'react';
import { Avatar, message, Tooltip } from 'antd';
import StatusTag from '@/src/shared/components/StatusTag';
import {
  EditOutlined,
  DeleteOutlined,
  ProjectOutlined,
  PushpinOutlined,
  PushpinFilled,
} from '@ant-design/icons';
import { resolveUrl } from '@/src/utils/resolveUrl';
import { useProjectStore } from '@/src/store/projectStore';
import { useAuthStore } from '@/src/store/authStore';
import { useUsersInfo } from '@/src/shared/hooks/useEntitiesInfo';
import { formatClientName } from '@/src/utils/clientName';
import ProjectCreateForm from '@/src/features/projects/components/ProjectCreateForm';
import AdminModal from '@/src/shared/components/AdminModal';
import { useT } from '@/src/i18n/LanguageProvider';
import AdminTable from '@/src/shared/components/AdminTable';
import AdminTableActions, { getActionsColumnProps } from '@/src/shared/components/AdminTableActions';
import StatusPills from '@/src/shared/components/StatusPills';
import { ORDER_TYPE_OPTIONS } from '@/src/features/projects/components/projectFormUtils';
import useAddButton from '@/src/shared/hooks/useAddButton';
import useAutoOpenCreate from '@/src/shared/hooks/useAutoOpenCreate';
import useBulkDelete from '@/src/shared/hooks/useBulkDelete';
import { useNavigate, useLocation } from '@/src/shared/routing/routerCompat';
import { getProjectDetailPath } from '@/src/utils/projectRoutes';
import { getProjectStatusLabel, PROJECT_STATUS_OPTIONS } from '@/src/utils/projectStatus';
import { formatMoney } from '@/src/utils/formatCurrency';
import { useCompanyCurrency } from '@/src/hooks/useActiveCompany';
import { formatAdminDate } from '@/src/utils/formatDateTime';
import apiClient from '@/src/api/apiClient';

// Comparators used by the sortable column headers. Empty values always sort
// last so a click never buries the filled-in rows under blanks.
const byText = (get) => (a, b) => {
  const av = (get(a) || '').toString();
  const bv = (get(b) || '').toString();
  if (!av && !bv) return 0;
  if (!av) return 1;
  if (!bv) return -1;
  return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
};

const byNumber = (get) => (a, b) => {
  const av = get(a);
  const bv = get(b);
  const an = av == null || av === '' ? null : Number(av);
  const bn = bv == null || bv === '' ? null : Number(bv);
  if (an == null && bn == null) return 0;
  if (an == null) return 1;
  if (bn == null) return -1;
  return an - bn;
};

const byDate = (get) => (a, b) => {
  const at = get(a) ? new Date(get(a)).getTime() : null;
  const bt = get(b) ? new Date(get(b)).getTime() : null;
  if (!at && !bt) return 0;
  if (!at) return 1;
  if (!bt) return -1;
  return at - bt;
};

const PINNED_STORAGE_PREFIX = 'byggexp:pinnedProjects:';

const readPinnedIds = (companyId) => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${PINNED_STORAGE_PREFIX}${companyId || 'all'}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export default function ProjectListPage() {
  const { projects: storeProjects, loading, fetchAll, fetchByCompany, fetchMy, remove } = useProjectStore();
  // «Intern tid» is a payroll bucket, not a customer project — not listed here.
  // Sub-projects (owner 09.12) are not listed on their own: only main orders,
  // each with its sub-projects as rows that fold out under it.
  const parentOf = (p) => (p.parentProjectId && typeof p.parentProjectId === 'object' ? p.parentProjectId._id : p.parentProjectId);
  const projects = useMemo(() => storeProjects.filter((p) => !p.internal && !parentOf(p)), [storeProjects]);
  const subsByParent = useMemo(() => {
    const m = new Map();
    storeProjects.forEach((p) => {
      const parent = parentOf(p);
      if (!parent) return;
      if (!m.has(String(parent))) m.set(String(parent), []);
      m.get(String(parent)).push(p);
    });
    m.forEach((list) => list.sort((x, y) => String(x.beginningDate || '').localeCompare(String(y.beginningDate || ''))));
    return m;
  }, [storeProjects]);
  const t = useT();
  const [expandedKeys, setExpandedKeys] = useState([]);
  const currency = useCompanyCurrency();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('all');
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const userIds = useMemo(() =>
    projects.flatMap(p => [p.ownerId, p.projectManagerId]).filter(Boolean),
    [projects]
  );
  const { users } = useUsersInfo(userIds);

  // Pinned projects float to the top of the list (even while a column sort is
  // active) and persist per company in localStorage.
  const companyKey = user?.companyId || user?.role || 'all';
  const [pinnedIds, setPinnedIds] = useState(() => readPinnedIds(companyKey));
  useEffect(() => {
    setPinnedIds(readPinnedIds(companyKey));
  }, [companyKey]);
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  const isPinned = useCallback((id) => pinnedSet.has(id), [pinnedSet]);

  const togglePin = useCallback((id) => {
    setPinnedIds((current) => {
      const next = current.includes(id)
        ? current.filter((pinnedId) => pinnedId !== id)
        : [id, ...current];
      try {
        window.localStorage.setItem(
          `${PINNED_STORAGE_PREFIX}${companyKey}`,
          JSON.stringify(next),
        );
      } catch {
        // localStorage unavailable (private mode) — pins just won't persist.
      }
      return next;
    });
  }, [companyKey]);

  // Controlled column sort. We sort the data ourselves (rather than letting
  // antd do it) so pinned rows can stay on top in BOTH directions — antd would
  // otherwise negate the whole comparator on descend and flip the pins down.
  // Photos per order (owner 28.12: «сколько фоток сделано в order»).
  const [photoCounts, setPhotoCounts] = useState({});
  useEffect(() => {
    let alive = true;
    apiClient.get('/shifts/photo-counts')
      .then((res) => { if (alive) setPhotoCounts(res.data || {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const [sortState, setSortState] = useState({ key: null, order: null });
  const handleTableChange = useCallback((_pagination, _filters, sorter) => {
    const active = Array.isArray(sorter) ? sorter[0] : sorter;
    setSortState({ key: active?.order ? active.columnKey : null, order: active?.order || null });
  }, []);
  const sortOrderFor = useCallback(
    (key) => (sortState.key === key ? sortState.order : null),
    [sortState],
  );

  const comparators = useMemo(() => {
    const managerName = (project) => {
      const managerId = typeof project.projectManagerId === 'object'
        ? project.projectManagerId?._id
        : project.projectManagerId;
      const manager = typeof project.projectManagerId === 'object'
        ? project.projectManagerId
        : users[managerId];
      return manager?.name || manager?.email || '';
    };
    return {
      name: byText((p) => p.name),
      projectManager: byText(managerName),
      location: byText((p) => p.location),
      beginningDate: byDate((p) => p.beginningDate),
      endDate: byDate((p) => p.endDate),
      budget: byNumber((p) => p.budget),
      photos: byNumber((p) => photoCounts[String(p._id)] || 0),
      status: byText((p) => t(getProjectStatusLabel(p.status || 'planning'))),
      client: byText((p) => formatClientName(p.clientId)),
      orderType: byText((p) => t(ORDER_TYPE_OPTIONS.find((o) => o.value === (p.orderType || 'project'))?.label || 'Project')),
    };
  }, [users, t, photoCounts]);

  const filteredProjects = useMemo(() => {
    const base = selectedStatus === 'all'
      ? projects
      : projects.filter((project) => project.status === selectedStatus);

    const activeComparator = sortState.order ? comparators[sortState.key] : null;
    const direction = sortState.order === 'descend' ? -1 : 1;

    // Pinned rows always first; within each group apply the active column sort
    // (or keep the incoming order when nothing is sorted).
    return [...base].sort((a, b) => {
      const ap = pinnedSet.has(a._id) ? 0 : 1;
      const bp = pinnedSet.has(b._id) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return activeComparator ? direction * activeComparator(a, b) : 0;
    }).map((p) => (subsByParent.has(String(p._id)) ? { ...p, children: subsByParent.get(String(p._id)) } : p));
  }, [projects, selectedStatus, pinnedSet, sortState, comparators, subsByParent]);

  const statusOptions = useMemo(() => {
    const counts = projects.reduce((acc, project) => {
      const status = project.status || 'planning';
      acc[status] = (acc[status] || 0) + 1;
      return acc;
    }, {});
    return [
      { value: 'all', label: t('All'), count: projects.length },
      ...PROJECT_STATUS_OPTIONS.map((option) => ({
        value: option.value,
        label: t(getProjectStatusLabel(option.value)),
        count: counts[option.value] || 0,
      })),
    ];
  }, [projects, t]);

  const toolbarStart = useMemo(() => (
    <StatusPills options={statusOptions} value={selectedStatus} onChange={setSelectedStatus} />
  ), [statusOptions, selectedStatus]);

  const showModal = (projectToEdit = null) => {
    setEditingProject(projectToEdit);
    setModalOpen(true);
  };
  const closeModal = () => {
    setEditingProject(null);
    setModalOpen(false);
  };
  // Owner 09.12: from the Orders page (left menu) an order is created with the
  // full order form (address, client, dates, budget…); the short «Ny bokning»
  // stays for onboarding and the calendar.

  useEffect(() => {
    const loadProjects = async () => {
      try {
        if (user?.role === 'superadmin') {
          await fetchAll();
        } else if (user?.role === 'companyAdmin' && user?.companyId) {
          await fetchByCompany(user.companyId);
        } else {
          await fetchMy();
        }
      } catch (err) {
        console.error('Failed to fetch projects:', err);
      }
    };

    loadProjects();
  }, [user, fetchAll, fetchByCompany, fetchMy]);

  useAddButton(() => showModal(), 'Add project');
  useAutoOpenCreate(() => showModal());

  // Bulk delete: only superadmin/companyAdmin may delete projects, mirroring
  // the per-row Delete action's role gate.
  const canDelete = ['superadmin', 'companyAdmin'].includes(user?.role);

  const handleDelete = async (id) => {
    try {
      await remove(id);
      message.success(t('Project deleted'));
    } catch {
      message.error(t('Failed to delete project'));
    }
  };

  const bulkDelete = useBulkDelete(remove);

  const columns = [
    // Name, then Beginning / End and Status (owner 09.12), then the rest.
    {
      title: t('Name'),
      dataIndex: 'name',
      key: 'name',
      sorter: true,
      sortOrder: sortOrderFor('name'),
      render: (text, record) => {
        const pinned = isPinned(record._id);
        return (
          <span className="project-name-cell">
            <Tooltip title={pinned ? t('Unpin from top') : t('Pin to top')}>
              <button
                type="button"
                className={`project-pin-btn${pinned ? ' project-pin-btn--active' : ''}`}
                aria-label={pinned ? t('Unpin from top') : t('Pin to top')}
                onClick={(event) => {
                  event.stopPropagation();
                  togglePin(record._id);
                }}
              >
                {pinned ? <PushpinFilled /> : <PushpinOutlined />}
              </button>
            </Tooltip>
            <a onClick={() => navigate(getProjectDetailPath(pathname, record._id))}>{text}</a>
            {/* Fold-out of the sub-projects sits after the order name (owner 09.12). */}
            {record.children?.length ? (
              <button
                type="button"
                className={`ant-table-row-expand-icon project-subs-toggle ant-table-row-expand-icon-${expandedKeys.includes(record._id) ? 'expanded' : 'collapsed'}`}
                aria-label={t('Sub-projects')}
                aria-expanded={expandedKeys.includes(record._id)}
                onClick={(event) => {
                  event.stopPropagation();
                  setExpandedKeys((keys) => (keys.includes(record._id) ? keys.filter((k) => k !== record._id) : [...keys, record._id]));
                }}
              />
            ) : null}
          </span>
        );
      },
    },
    {
      title: t('Beginning'),
      dataIndex: 'beginningDate',
      key: 'beginningDate',
      sorter: true,
      sortOrder: sortOrderFor('beginningDate'),
      render: (d) => formatAdminDate(d),
    },
    {
      title: t('End'),
      dataIndex: 'endDate',
      key: 'endDate',
      sorter: true,
      sortOrder: sortOrderFor('endDate'),
      render: (d) => formatAdminDate(d),
    },
    {
      title: t('Status'),
      dataIndex: 'status',
      key: 'status',
      width: 150, // room for «In progress» / «Pågående» without cutting (owner 09.12)
      sorter: true,
      sortOrder: sortOrderFor('status'),
      render: (status) => <StatusTag status={status} />,
    },
    {
      title: t('Project manager'),
      key: 'projectManager',
      sorter: true,
      sortOrder: sortOrderFor('projectManager'),
      render: (_, project) => {
        const managerId = typeof project.projectManagerId === 'object'
          ? project.projectManagerId?._id
          : project.projectManagerId;
        const manager = typeof project.projectManagerId === 'object'
          ? project.projectManagerId
          : users[managerId];

        if (!manager?.name && !manager?.email) {
          return '-';
        }

        const displayName = manager.name || manager.email;
        const avatarUrl = resolveUrl(manager.avatarUrl);

        return (
          <span className="admin-table-user">
            <Avatar size={39} src={avatarUrl} className="admin-table-user__avatar">
              {displayName.charAt(0).toUpperCase()}
            </Avatar>
            <span className="admin-table-user__name">{displayName}</span>
          </span>
        );
      },
    },
    {
      title: t('Location'),
      dataIndex: 'location',
      key: 'location',
      width: 240,
      sorter: true,
      sortOrder: sortOrderFor('location'),
    },
    {
      title: t('Photos'),
      key: 'photos',
      align: 'right',
      width: 100,
      sorter: true,
      sortOrder: sortOrderFor('photos'),
      render: (_, project) => photoCounts[String(project._id)] || '—',
    },
    {
      title: t('Budget'),
      dataIndex: 'budget',
      key: 'budget',
      align: 'right',
      // Wide enough (no ellipsis) so amounts like "1 200 000 SEK" aren't cut.
      width: 150,
      ellipsis: false,
      sorter: true,
      sortOrder: sortOrderFor('budget'),
      render: (budget) => (budget ? formatMoney(budget, currency, { decimals: false }) : '-'),
    },
    {
      title: t('Order type'),
      dataIndex: 'orderType',
      key: 'orderType',
      sorter: true,
      sortOrder: sortOrderFor('orderType'),
      render: (type) => t(ORDER_TYPE_OPTIONS.find((o) => o.value === (type || 'project'))?.label || 'Project'),
    },
    {
      title: t('Client'),
      key: 'client',
      sorter: true,
      sortOrder: sortOrderFor('client'),
      render: (_, project) => formatClientName(project.clientId) || '-',
    },
    {
      ...getActionsColumnProps(),
      key: 'actions',
      render: (_, record) => (
        <AdminTableActions
          items={[
            {
              key: 'pin',
              label: isPinned(record._id) ? t('Unpin from top') : t('Pin to top'),
              icon: isPinned(record._id) ? <PushpinFilled /> : <PushpinOutlined />,
              onClick: () => togglePin(record._id),
            },
            {
              key: 'edit',
              label: t('Edit'),
              icon: <EditOutlined />,
              roles: ['superadmin', 'companyAdmin', 'projectAdmin'],
              onClick: () => showModal(record),
            },
            {
              key: 'delete',
              label: t('Delete'),
              icon: <DeleteOutlined />,
              danger: true,
              roles: ['superadmin', 'companyAdmin'],
              confirmTitle: t('Delete project?'),
              confirmOkText: t('Delete'),
              confirmCancelText: t('Cancel'),
              onClick: () => handleDelete(record._id),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <AdminTable
        dataSource={filteredProjects}
        expandable={{ expandedRowKeys: expandedKeys, expandIcon: () => null, indentSize: 24 }}
        columns={columns}
        rowKey="_id"
        loading={loading}
        statusFilter={toolbarStart}
        onBulkDelete={canDelete ? bulkDelete : null}
        onChange={handleTableChange}
        emptyState={{
          icon: <ProjectOutlined />,
          title: t('No projects yet'),
          description: t('Projects tie together shifts, tasks, photos and costs. Create your first one to get started.'),
          actionLabel: t('Create your first project'),
          onAction: () => showModal(),
        }}
      />

      <AdminModal
        title={editingProject ? t('Edit project') : t('Create project')}
        saveForm="project-create-form"
        saveText={editingProject ? t('Save') : t('Create project')}
        open={modalOpen}
        onCancel={closeModal}
        destroyOnHidden
        width={920}
      >
        <ProjectCreateForm onClose={closeModal} projectToEdit={editingProject} />
      </AdminModal>

    </>
  );
}
