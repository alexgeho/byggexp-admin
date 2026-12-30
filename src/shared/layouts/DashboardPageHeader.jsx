'use client';

import { FolderAddOutlined, PlusOutlined, UsergroupAddOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { usePathname } from 'next/navigation';
import { Button } from '@/src/ui-kit';
import { useDashboardActions } from '@/src/shared/layouts/DashboardActionsContext';
import { useT } from '@/src/i18n/LanguageProvider';
import { appMessage } from '@/src/utils/appMessage';
import { useAuthStore } from '@/src/store/authStore';

const PAGE_TITLES = {
  admin: {
    dashboard: 'Dashboard',
    companies: 'Companies',
    users: 'Staff',
    projects: 'Projects',
    tasks: 'Tasks',
    tools: 'Tools',
    shifts: 'Shifts',
    schedule: 'Schedule',
    dagbok: 'Dagbok',
    kma: 'KMA & egenkontroller',
    avvik: 'Deviations',
    leave: 'Leave',
    invoicing: 'Invoicing',
    invoices: 'Invoices',
    planning: 'Financial planning',
    budget: 'Budget',
    payroll: 'Payroll',
    'supplier-invoices': 'Purchase invoices',
    'expenses': 'Expenses',
    projektkalkyl: 'Projektkalkyl',
    offers: 'Offers',
    clients: 'Clients',
    articles: 'Articles',
    'bug-reports': 'Bug Reports',
    audit: 'Audit log',
    system: 'System status',
    newsletters: 'Designs',
    campaigns: 'Campaigns',
    funnel: 'Funnel',
    subscribers: 'Subscribers',
    lists: 'Subscriber lists',
    log: 'Live log',
    settings: 'Mailer settings',
    profile: 'Profile',
  },
  company: {
    dashboard: 'Dashboard',
    'my-work': 'My work',
    approvals: 'To do',
    'my-tasks': 'My tasks',
    bemanning: 'Staffing',
    projects: 'Projects',
    tasks: 'Tasks',
    tools: 'Tools',
    shifts: 'Shifts',
    schedule: 'Schedule',
    dagbok: 'Dagbok',
    kma: 'KMA & egenkontroller',
    avvik: 'Deviations',
    leave: 'Leave',
    korjournal: 'Körjournal',
    users: 'Staff',
    invoicing: 'Invoicing',
    invoices: 'Invoices',
    planning: 'Financial planning',
    budget: 'Budget',
    payroll: 'Payroll',
    'supplier-invoices': 'Purchase invoices',
    'expenses': 'Expenses',
    profitability: 'Profitability',
    projektkalkyl: 'Projektkalkyl',
    audit: 'Audit log',
    billing: 'Subscription',
    modules: 'Customize menu',
    offers: 'Offers',
    clients: 'Clients',
    articles: 'Articles',
    suppliers: 'Suppliers',
    ledger: 'Bookkeeping',
    profile: 'Profile',
  },
  projects: {
    dashboard: 'Dashboard',
    my: 'My Projects',
  },
  worker: {
    dashboard: 'Dashboard',
    my: 'Projects',
    tools: 'Tools',
    tasks: 'Tasks',
    shifts: 'Shifts',
    schedule: 'Schedule',
    dagbok: 'Dagbok',
    kma: 'KMA & egenkontroller',
    avvik: 'Deviations',
    leave: 'Leave',
    'time-report': 'Log Time',
    upload: 'Upload Photos',
  },
};

const PAGE_SUBTITLES = {
  admin: {
    system: 'Which integrations are activated',
    newsletters: 'Build mailings from ready-made blocks',
    campaigns: 'Send a design to a subscriber list',
    subscribers: 'Everyone on your mailing lists',
    lists: 'Import and manage recipient lists',
    log: 'Sends, opens, clicks, unsubscribes and bounces as they happen',
    settings: 'SMTP account, sender and sending speed',
    users: 'Manage your team members and their access',
    companies: 'Manage your companies',
    tools: 'Manage your tools',
    projects: 'Manage and track all projects',
    tasks: 'Manage and track all tasks',
    shifts: 'Manage and track all worker shifts',
    schedule: 'View employee schedules and project assignments',
    dagbok: 'Site diary â weather, crew and work performed per day',
    kma: 'Quality, environment and work-environment self-inspections',
    leave: 'Absence requests — vacation, sick leave and VAB',
    offers: 'Manage and track all offers',
    invoices: 'Manage and track all invoices',
    payroll: 'Turn worked hours into salary runs',
    'supplier-invoices': 'Register and approve incoming purchase invoices',
    'expenses': 'Review and reimburse receipts from the field',
    clients: 'Manage your clients',
    articles: 'Manage your articles',
    profile: 'Manage your account and company details',
  },
  company: {
    'my-tasks': 'Everything assigned to you, one click to tick off',
    modules: 'Hide sections you don’t use from your menu',
    users: 'Manage your team members and their access',
    tools: 'Manage your tools',
    projects: 'Manage and track all projects',
    tasks: 'Manage and track all tasks',
    shifts: 'Manage and track all worker shifts',
    schedule: 'View employee schedules and project assignments',
    dagbok: 'Site diary â weather, crew and work performed per day',
    kma: 'Quality, environment and work-environment self-inspections',
    leave: 'Absence requests — vacation, sick leave and VAB',
    korjournal: 'Business trips by car, from the day reports',
    offers: 'Manage and track all offers',
    invoices: 'Manage and track all invoices',
    payroll: 'Turn worked hours into salary runs',
    'supplier-invoices': 'Register and approve incoming purchase invoices',
    'expenses': 'Review and reimburse receipts from the field',
    clients: 'Manage your clients',
    articles: 'Manage your articles',
    profile: 'Manage your account and company details',
  },
  worker: {
    my: 'View projects assigned to you',
    tools: 'View instruments assigned to you',
    tasks: 'View your assigned tasks',
    shifts: 'View your work shifts',
    schedule: 'View your shift and task calendar',
    'time-report': 'Track your working time',
    upload: 'Upload your work photos',
  },
};

const DETAIL_TITLES = {
  users: 'User Details',
  shifts: 'Shift Details',
  projects: 'Project Details',
  newsletters: 'Edit newsletter',
};

export const getPageMeta = (section, pathname) => {
  const segments = pathname.split('/').filter(Boolean);
  const projectsIndex = segments.indexOf('projects');
  const projectDetailId = projectsIndex >= 0 ? segments[projectsIndex + 1] : null;
  const isProjectDetailPage = Boolean(projectDetailId) && projectDetailId !== 'my';

  if (isProjectDetailPage) {
    return { title: null, subtitle: null, hidden: true };
  }

  const isNestedInvoicing = (segments[1] === 'invoicing' || segments[1] === 'mailer') && segments[2];
  const pageKey = isNestedInvoicing ? segments[2] : (segments[1] || 'dashboard');
  const detailKey = !isNestedInvoicing && segments.length > 2 ? pageKey : '';

  if (section === 'projects' && segments[1] && segments[1] !== 'my') {
    return { title: DETAIL_TITLES.projects, subtitle: null, hidden: false };
  }

  if (detailKey && DETAIL_TITLES[detailKey]) {
    return { title: DETAIL_TITLES[detailKey], subtitle: null, hidden: false };
  }

  return {
    title: PAGE_TITLES[section]?.[pageKey] || 'Dashboard',
    subtitle: PAGE_SUBTITLES[section]?.[pageKey] || null,
    hidden: false,
  };
};

// The page's create actions: secondary ones (extra, bulk) and «+ Lägg till …».
// Shown in the list's table toolbar left of the search (owner 11.12); only a
// page without a table keeps them in the row above the content.
export function usePageCreateActions(section) {
  const pathname = usePathname();
  const {
    addClickHandler,
    bulkClickHandler,
    headerActionsVisible,
  } = useDashboardActions();
  const isSubcontractor = useAuthStore((state) => state.user?.role) === 'subcontractor';
  const segments = pathname.split('/').filter(Boolean);
  const pageSection = section || segments[0];
  const { hidden } = getPageMeta(pageSection, pathname);
  const isDashboardPage = pathname === `/${pageSection}`;
  const visible = pageSection !== 'worker' && headerActionsVisible && Boolean(addClickHandler)
    && !isDashboardPage && !hidden;
  const isClientsPage = segments[1] === 'invoicing' && segments[2] === 'clients';
  const isProjectsPage = segments[1] === 'projects';
  const isUsersPage = segments[1] === 'users';
  // Show the secondary button on projects/users (bulk import) and on any page
  // that registers its own secondary action (e.g. Scan on expenses / purchase
  // invoices). A subcontractor's contact adds its people one by one.
  const showBulk = (pageSection === 'admin' || pageSection === 'company')
    && !isSubcontractor
    && (isProjectsPage || isUsersPage || Boolean(bulkClickHandler));
  return { visible, showBulk, isClientsPage, isProjectsPage };
}

export function PageCreateActions({ section, className = '' }) {
  const t = useT();
  const {
    addBtnText,
    addClickHandler,
    bulkClickHandler,
    bulkBtnText,
    extraClickHandler,
    extraBtnText,
  } = useDashboardActions();
  const { visible, showBulk, isClientsPage, isProjectsPage } = usePageCreateActions(section);
  if (!visible) return null;

  return (
    <div className={['dashboard-page-header__actions', className].filter(Boolean).join(' ')}>
      {extraClickHandler ? (
        <Button variant="secondary" icon={<PlusOutlined />} onClick={extraClickHandler}>
          {t(extraBtnText)}
        </Button>
      ) : null}
      {showBulk ? (
        // «Lägg till flera» (bulk import) is an icon with a tooltip (owner 22.12);
        // other secondary actions (Export SIE, Scan) keep their label.
        (() => {
          const isAddInBulk = bulkBtnText === 'Add in bulk';
          const onBulkClick = () => {
            if (bulkClickHandler) {
              bulkClickHandler();
            } else if (isClientsPage) {
              appMessage.info('For bulk client import, contact support at support@byggexp.se');
            }
          };
          const button = (
            <Button
              variant="secondary"
              className={isAddInBulk ? 'page-create__icon-btn' : undefined}
              icon={isAddInBulk ? (isProjectsPage ? <FolderAddOutlined /> : <UsergroupAddOutlined />) : undefined}
              aria-label={t(bulkBtnText)}
              onClick={onBulkClick}
              disabled={!bulkClickHandler && !isClientsPage}
            >
              {isAddInBulk ? null : t(bulkBtnText)}
            </Button>
          );
          return isAddInBulk ? <Tooltip title={t(bulkBtnText)}>{button}</Tooltip> : button;
        })()
      ) : null}
      <Button icon={<PlusOutlined />} onClick={addClickHandler} disabled={!addClickHandler}>
        {t(addBtnText)}
      </Button>
    </div>
  );
}

export default function DashboardPageHeader({ section }) {
  const { toolbarOwner } = useDashboardActions();
  const { visible } = usePageCreateActions(section);

  // The page title lives in the top bar (DashboardHeader, owner 12.11); this row
  // only carries the page's create actions, and only on pages without a table
  // (a list shows them in its toolbar, owner 11.12) — otherwise it disappears.
  if (!visible || toolbarOwner) {
    return null;
  }

  return (
    <div className="dashboard-page-header">
      <PageCreateActions section={section} />
    </div>
  );
}
