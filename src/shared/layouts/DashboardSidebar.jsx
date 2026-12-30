'use client';

import { AppstoreOutlined, BankOutlined, BarChartOutlined, BookOutlined, CalculatorOutlined, BugOutlined, CalendarOutlined, CarOutlined, CheckCircleOutlined, CheckSquareOutlined, ClockCircleOutlined, CloudServerOutlined, CoffeeOutlined, ContactsOutlined, CreditCardOutlined, DatabaseOutlined, EnvironmentOutlined, FieldTimeOutlined, FileImageOutlined, FileTextOutlined, FolderOutlined, FundOutlined, FunnelPlotOutlined, HistoryOutlined, HomeOutlined, MailOutlined, ProfileOutlined, QuestionCircleOutlined, SendOutlined, UnorderedListOutlined, ReconciliationOutlined, RiseOutlined, SafetyCertificateOutlined, SettingOutlined, ShopOutlined, ShoppingOutlined, SolutionOutlined, StarFilled, StarOutlined, TagsOutlined, TeamOutlined, ThunderboltOutlined, ToolOutlined, UploadOutlined, UserAddOutlined, UsergroupAddOutlined, WalletOutlined, WarningOutlined } from '@ant-design/icons';
import { Menu } from 'antd';
import Link from 'next/link';
import { useT } from '@/src/i18n/LanguageProvider';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/src/store/authStore';
import { useModuleStore, isEgenkontrollOnly } from '@/src/store/moduleStore';
import { NAV_CAPABILITY, FULL_COMPANY_ROLES, SUBCONTRACTOR_ROLE, SUBCONTRACTOR_NAV_KEYS } from '@/src/shared/config/companyCapabilities';
import logo from '@/src/assets/byggexp-logo.svg';

const logoSrc = typeof logo === 'string' ? logo : logo.src;

// One antd icon per menu key: a single library, a single (inherited) colour and
// a unique glyph for every item — no icon is reused across two entries.
const ICONS = {
  dashboard: <HomeOutlined />,
  approvals: <CheckSquareOutlined />,
  my: <ProfileOutlined />,
  projects: <FolderOutlined />,
  tasks: <CheckCircleOutlined />,
  dagbok: <BookOutlined />,
  kma: <SafetyCertificateOutlined />,
  bemanning: <TeamOutlined />,
  tools: <ToolOutlined />,
  users: <UsergroupAddOutlined />,
  shifts: <ClockCircleOutlined />,
  schedule: <CalendarOutlined />,
  leave: <CoffeeOutlined />,
  korjournal: <CarOutlined />,
  offers: <SolutionOutlined />,
  invoices: <FileTextOutlined />,
  'supplier-invoices': <ShoppingOutlined />,
  expenses: <FileImageOutlined />,
  payroll: <WalletOutlined />,
  profitability: <RiseOutlined />,
  clients: <ContactsOutlined />,
  articles: <TagsOutlined />,
  audit: <HistoryOutlined />,
  billing: <CreditCardOutlined />,
  modules: <AppstoreOutlined />,
  map: <EnvironmentOutlined />,
  help: <QuestionCircleOutlined />,
  companies: <BankOutlined />,
  registrations: <UserAddOutlined />,
  'system-status': <ThunderboltOutlined />,
  'bug-reports': <BugOutlined />,
  'time-report': <FieldTimeOutlined />,
  upload: <UploadOutlined />,
};

export const NAVIGATION = {
  admin: {
    homePath: '/admin',
    items: [
      { key: 'dashboard', href: '/admin', label: 'Dashboard', iconKey: 'dashboard', roles: ['superadmin'] },
      {
        key: 'system',
        label: 'System',
        icon: <SettingOutlined />,
        children: [
          { key: 'companies', href: '/admin/companies', label: 'Companies', iconKey: 'companies', roles: ['superadmin'] },
          { key: 'registrations', href: '/admin/registrations', label: 'Registration requests', iconKey: 'registrations', roles: ['superadmin'] },
          { key: 'system-status', href: '/admin/system', label: 'System status', icon: <ThunderboltOutlined />, roles: ['superadmin'] },
          { key: 'storage', href: '/admin/storage', label: 'Storage usage', icon: <CloudServerOutlined />, roles: ['superadmin'] },
          { key: 'onboarding-funnel', href: '/admin/analytics/onboarding', label: 'Onboarding funnel', icon: <RiseOutlined />, roles: ['superadmin'] },
          { key: 'bug-reports', href: '/admin/bug-reports', label: 'Bug Reports', iconKey: 'bug-reports', roles: ['superadmin'] },
          { key: 'audit-all', href: '/admin/audit', label: 'Audit log', icon: <HistoryOutlined />, roles: ['superadmin'] },
        ],
      },
      {
        key: 'mailer',
        label: 'Email marketing',
        icon: <MailOutlined />,
        children: [
          { key: 'mailer-funnel', href: '/admin/mailer/funnel', label: 'Funnel', icon: <FunnelPlotOutlined />, roles: ['superadmin'] },
          { key: 'mailer-campaigns', href: '/admin/mailer/campaigns', label: 'Campaigns', icon: <SendOutlined />, roles: ['superadmin'] },
          { key: 'newsletters', href: '/admin/newsletters', label: 'Designs', icon: <FileImageOutlined />, roles: ['superadmin'] },
          { key: 'mailer-subscribers', href: '/admin/mailer/subscribers', label: 'Subscribers', icon: <TeamOutlined />, roles: ['superadmin'] },
          { key: 'mailer-lists', href: '/admin/mailer/lists', label: 'Subscriber lists', icon: <UnorderedListOutlined />, roles: ['superadmin'] },
          { key: 'mailer-log', href: '/admin/mailer/log', label: 'Live log', icon: <HistoryOutlined />, roles: ['superadmin'] },
          { key: 'mailer-settings', href: '/admin/mailer/settings', label: 'Mailer settings', icon: <SettingOutlined />, roles: ['superadmin'] },
        ],
      },
      {
        key: 'produktion',
        label: 'Production',
        icon: <FolderOutlined />,
        children: [
          { key: 'projects', href: '/admin/projects', label: 'Projects', iconKey: 'projects', roles: ['superadmin'] },
          { key: 'map', href: '/admin/map', label: 'Site map', iconKey: 'map', roles: ['superadmin'] },
          { key: 'tasks', href: '/admin/tasks', label: 'Tasks', iconKey: 'tasks', roles: ['superadmin'] },
          { key: 'dagbok', href: '/admin/dagbok', label: 'Dagbok', icon: <BookOutlined />, roles: ['superadmin'] },
          { key: 'kma', href: '/admin/kma', label: 'KMA', icon: <SafetyCertificateOutlined />, roles: ['superadmin'] },
          { key: 'avvik', href: '/admin/avvik', label: 'Deviations', icon: <WarningOutlined />, roles: ['superadmin'] },
        ],
      },
      {
        key: 'personal',
        label: 'Time & staff',
        icon: <TeamOutlined />,
        children: [
          { key: 'shifts', href: '/admin/shifts', label: 'Shifts', iconKey: 'shifts', roles: ['superadmin'] },
          { key: 'schedule', href: '/admin/schedule', label: 'Schedule', iconKey: 'calendar', roles: ['superadmin'] },
          { key: 'leave', href: '/admin/leave', label: 'Leave', icon: <CalendarOutlined />, roles: ['superadmin'] },
          { key: 'users', href: '/admin/users', label: 'Staff', iconKey: 'users', roles: ['superadmin'] },
        ],
      },
      {
        key: 'ekonomi',
        label: 'Economy',
        icon: <WalletOutlined />,
        children: [
          { key: 'offers', href: '/admin/invoicing/offers', label: 'Offers', iconKey: 'offers', roles: ['superadmin'] },
          { key: 'invoices', href: '/admin/invoicing/invoices', label: 'Invoices', iconKey: 'invoices', roles: ['superadmin'] },
          { key: 'planning', href: '/admin/invoicing/planning', label: 'Financial planning', icon: <FundOutlined />, roles: ['superadmin'] },
          { key: 'budget', href: '/admin/invoicing/budget', label: 'Budget', icon: <BarChartOutlined />, roles: ['superadmin'] },
          { key: 'supplier-invoices', href: '/admin/invoicing/supplier-invoices', label: 'Purchase invoices', icon: <ShoppingOutlined />, roles: ['superadmin'] },
          { key: 'expenses', href: '/admin/invoicing/expenses', label: 'Expenses', icon: <FileImageOutlined />, roles: ['superadmin'] },
          { key: 'payroll', href: '/admin/invoicing/payroll', label: 'Payroll', icon: <WalletOutlined />, roles: ['superadmin'] },
          { key: 'projektkalkyl', href: '/admin/projektkalkyl', label: 'Projektkalkyl', icon: <CalculatorOutlined />, roles: ['superadmin'] },
        ],
      },
      {
        key: 'register',
        label: 'Register',
        icon: <DatabaseOutlined />,
        children: [
          { key: 'clients', href: '/admin/invoicing/clients', label: 'Clients', iconKey: 'clients', roles: ['superadmin'] },
          { key: 'articles', href: '/admin/invoicing/articles', label: 'Articles', iconKey: 'articles', roles: ['superadmin'] },
          { key: 'tools', href: '/admin/tools', label: 'Tools', iconKey: 'instruments', roles: ['superadmin'] },
        ],
      },
    ],
  },
  company: {
    homePath: '/company',
    items: [
      { key: 'dashboard', href: '/company', label: 'Dashboard', iconKey: 'dashboard' },
      // Unified "Mitt arbete" surface (approvals + personal tasks). Keeps the
      // `approvals` key so per-company module visibility behaves exactly as the
      // old "To do" entry did.
      { key: 'approvals', href: '/company/my-work', label: 'My work', icon: <CheckSquareOutlined /> },
      {
        key: 'produktion',
        label: 'Production',
        icon: <FolderOutlined />,
        children: [
          { key: 'projects', href: '/company/projects', label: 'Projects', iconKey: 'projects' },
          { key: 'map', href: '/company/map', label: 'Site map', iconKey: 'map' },
          { key: 'tasks', href: '/company/tasks', label: 'Tasks', iconKey: 'tasks' },
          { key: 'dagbok', href: '/company/dagbok', label: 'Dagbok', icon: <BookOutlined /> },
          { key: 'kma', href: '/company/kma', label: 'KMA', icon: <SafetyCertificateOutlined /> },
          { key: 'avvik', href: '/company/avvik', label: 'Deviations', icon: <WarningOutlined /> },
          { key: 'tools', href: '/company/tools', label: 'Tools', iconKey: 'instruments' },
          { key: 'users', href: '/company/users', label: 'Staff', iconKey: 'users' },
        ],
      },
      {
        key: 'personal',
        label: 'Time & staff',
        icon: <TeamOutlined />,
        children: [
          { key: 'shifts', href: '/company/shifts', label: 'Shifts', iconKey: 'shifts' },
          { key: 'schedule', href: '/company/schedule', label: 'Schedule', iconKey: 'calendar' },
          { key: 'leave', href: '/company/leave', label: 'Leave', icon: <CalendarOutlined /> },
          { key: 'korjournal', href: '/company/korjournal', label: 'Körjournal', icon: <CarOutlined />, module: 'shifts' },
        ],
      },
      {
        key: 'ekonomi',
        label: 'Economy',
        icon: <WalletOutlined />,
        children: [
          { key: 'offers', href: '/company/invoicing/offers', label: 'Offers', iconKey: 'offers' },
          { key: 'invoices', href: '/company/invoicing/invoices', label: 'Invoices', iconKey: 'invoices' },
          { key: 'planning', href: '/company/invoicing/planning', label: 'Financial planning', icon: <FundOutlined /> },
          { key: 'budget', href: '/company/invoicing/budget', label: 'Budget', icon: <BarChartOutlined /> },
          { key: 'supplier-invoices', href: '/company/invoicing/supplier-invoices', label: 'Purchase invoices', icon: <ShoppingOutlined /> },
          { key: 'expenses', href: '/company/invoicing/expenses', label: 'Expenses', icon: <FileImageOutlined /> },
          { key: 'payroll', href: '/company/invoicing/payroll', label: 'Payroll', icon: <WalletOutlined /> },
          { key: 'ledger', href: '/company/invoicing/ledger', label: 'Bookkeeping', icon: <ReconciliationOutlined />, module: 'invoices', roles: ['superadmin', 'companyAdmin'] },
          { key: 'profitability', href: '/company/profitability', label: 'Profitability', icon: <RiseOutlined /> },
          { key: 'projektkalkyl', href: '/company/projektkalkyl', label: 'Projektkalkyl', icon: <CalculatorOutlined /> },
        ],
      },
      {
        key: 'register',
        label: 'Register',
        icon: <DatabaseOutlined />,
        children: [
          { key: 'clients', href: '/company/invoicing/clients', label: 'Clients', iconKey: 'clients' },
          { key: 'articles', href: '/company/invoicing/articles', label: 'Articles', iconKey: 'articles' },
          { key: 'suppliers', href: '/company/invoicing/suppliers', label: 'Suppliers', icon: <ShopOutlined />, module: 'articles', roles: ['superadmin', 'companyAdmin'] },
          { key: 'audit', href: '/company/audit', label: 'Audit log', icon: <HistoryOutlined /> },
          { key: 'billing', href: '/company/billing', label: 'Subscription', icon: <CreditCardOutlined /> },
          { key: 'modules', href: '/company/modules', label: 'Customize menu', icon: <AppstoreOutlined /> },
        ],
      },
      { key: 'help', href: '/company/help', label: 'Help', icon: <QuestionCircleOutlined /> },
    ],
  },
  projects: {
    homePath: '/projects',
    items: [
      { key: 'dashboard', href: '/projects', label: 'Dashboard', iconKey: 'dashboard' },
      {
        key: 'others',
        label: 'Others',
        children: [
          { key: 'my', href: '/projects/my', label: 'My Projects', iconKey: 'projects' },
        ],
      },
    ],
  },
  worker: {
    homePath: '/worker',
    items: [
      { key: 'dashboard', href: '/worker', label: 'Dashboard', iconKey: 'dashboard' },
      {
        key: 'others',
        label: 'Others',
        children: [
          { key: 'my', href: '/worker/my', label: 'Projects', iconKey: 'projects' },
          { key: 'tools', href: '/worker/tools', label: 'Tools', iconKey: 'instruments' },
          { key: 'tasks', href: '/worker/tasks', label: 'Tasks', iconKey: 'tasks' },
          { key: 'shifts', href: '/worker/shifts', label: 'Shifts', iconKey: 'shifts' },
          { key: 'schedule', href: '/worker/schedule', label: 'Schedule', iconKey: 'calendar' },
          { key: 'time-report', href: '/worker/time-report', label: 'Log Time', iconKey: 'shifts' },
          { key: 'upload', href: '/worker/upload', label: 'Upload Photos', icon: <UploadOutlined /> },
        ],
      },
    ],
  },
};

const canShowItem = (item, userRole) => !item.roles || (userRole && item.roles.includes(userRole));

const getVisibleNavigationItems = (items, userRole) => items
  .map((item) => {
    if (!item.children) {
      return canShowItem(item, userRole) ? item : null;
    }

    const children = getVisibleNavigationItems(item.children, userRole);
    return children.length ? { ...item, children } : null;
  })
  .filter(Boolean);

// Drop any leaf whose required capability the (delegated) user lacks. Full
// company admins pass everything; projectAdmin only sees items they're granted.
const filterByCapability = (items, hasCap) => items
  .map((item) => {
    if (!item.children) {
      const cap = NAV_CAPABILITY[item.key];
      return !cap || hasCap(cap) ? item : null;
    }
    const children = filterByCapability(item.children, hasCap);
    return children.length ? { ...item, children } : null;
  })
  .filter(Boolean);

// Keep only the leaves whose key is listed (a subcontractor's contact: its own
// people and their hours).
const filterByKeys = (items, keys) => items
  .map((item) => {
    if (!item.children) return keys.includes(item.key) ? item : null;
    const children = filterByKeys(item.children, keys);
    return children.length ? { ...item, children } : null;
  })
  .filter(Boolean);

// Solo "Egenkontroll" plan: a flat, minimal menu — nothing else exists there.
const EGENKONTROLL_ONLY_ITEMS = [
  { key: 'kma', href: '/company/kma', label: 'Egenkontroll', icon: <SafetyCertificateOutlined /> },
  { key: 'billing', href: '/company/billing', label: 'Subscription', icon: <CreditCardOutlined /> },
  { key: 'help', href: '/company/help', label: 'Help', icon: <QuestionCircleOutlined /> },
];

// Drop any leaf whose module has been hidden for this company. `enabled` null
// (superadmin / not loaded) means show everything.
const filterByEnabledModules = (items, enabled) => {
  if (!enabled) return items;
  return items
    .map((item) => {
      if (!item.children) {
        return enabled.includes(item.module || item.key) ? item : null;
      }
      const children = filterByEnabledModules(item.children, enabled);
      return children.length ? { ...item, children } : null;
    })
    .filter(Boolean);
};

// A leaf's label = the nav link plus a star that pins/unpins it to the top
// Favourites group. The star swallows the click so it never navigates.
const leafLabel = (item, t, isFav, toggleFav) => (
  <span className="nav-leaf">
    <Link href={item.href} className="nav-leaf__link">{t(item.label)}</Link>
    <span
      className={`nav-star${isFav ? ' nav-star--on' : ''}`}
      role="button"
      tabIndex={0}
      title={isFav ? t('Unpin from top') : t('Pin to top')}
      // Toggle on mousedown — antd Menu / the Link both act on the click that
      // follows, so doing the work (and stopping propagation) on mousedown is the
      // only reliable way to pin instead of navigate. onClick just swallows.
      onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(item.key); }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggleFav(item.key); } }}
    >
      {isFav ? <StarFilled /> : <StarOutlined />}
    </span>
  </span>
);

// Categories render as collapsible inline submenus (not static groups) so the
// user can fold away sections they don't need.
const toMenuItems = (items, t, favSet, toggleFav) => items.map((item) => {
  if (item.children) {
    return {
      key: item.key,
      label: t(item.label),
      children: toMenuItems(item.children, t, favSet, toggleFav),
    };
  }

  return {
    key: item.key,
    icon: ICONS[item.key] || item.icon,
    label: leafLabel(item, t, favSet.has(item.key), toggleFav),
  };
});

const flattenNavigationItems = (items) => items.flatMap((item) => (
  item.children ? flattenNavigationItems(item.children) : item
));

export default function DashboardSidebar({ onNavigate, section }) {
  const pathname = usePathname();
  const t = useT();

  useEffect(() => {
    onNavigate?.();
  }, [onNavigate, pathname]);
  const user = useAuthStore((state) => state.user);
  const userRole = user?.role;
  const config = NAVIGATION[section] || NAVIGATION.admin;

  const enabledModules = useModuleStore((state) => state.enabled);
  const companyPlan = useModuleStore((state) => state.plan);
  const userCaps = useMemo(() => new Set(user?.effectivePermissions || []), [user]);

  const visibleNavigationItems = useMemo(() => {
    const byRole = getVisibleNavigationItems(config.items, userRole);
    // Module hiding only applies to the company panel; superadmin sees all.
    if (section !== 'company' || userRole === 'superadmin') return byRole;
    if (userRole === SUBCONTRACTOR_ROLE) return filterByKeys(byRole, SUBCONTRACTOR_NAV_KEYS);
    if (FULL_COMPANY_ROLES.includes(userRole) && isEgenkontrollOnly(companyPlan, enabledModules)) {
      return EGENKONTROLL_ONLY_ITEMS;
    }
    const byModule = filterByEnabledModules(byRole, enabledModules);
    // Delegated roles (projectAdmin) see company items only where they hold the
    // capability; full company admins bypass.
    if (FULL_COMPANY_ROLES.includes(userRole)) return byModule;
    return filterByCapability(byModule, (cap) => userCaps.has(cap));
  }, [config.items, userRole, section, enabledModules, companyPlan, userCaps]);

  // Favourites: user-pinned leaves that surface in a group at the very top, so
  // the pages they use most are one click away without scrolling. Per user +
  // section, stored locally.
  const favStorageKey = `byggexp.sidebar.fav.${section}.${user?.id || user?._id || 'anon'}`;
  const [favorites, setFavorites] = useState([]);
  useEffect(() => {
    let stored = [];
    try {
      const raw = window.localStorage.getItem(favStorageKey);
      if (raw) stored = JSON.parse(raw);
    } catch { /* ignore */ }
    setFavorites(Array.isArray(stored) ? stored : []);
  }, [favStorageKey]);

  const toggleFav = useCallback((key) => {
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try { window.localStorage.setItem(favStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [favStorageKey]);

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  // Only pin leaves the user can actually see (respects role/capability/module
  // filtering), in the order they were starred.
  const favLeaves = useMemo(() => {
    const byKey = new Map(flattenNavigationItems(visibleNavigationItems).map((it) => [it.key, it]));
    return favorites.map((k) => byKey.get(k)).filter(Boolean);
  }, [favorites, visibleNavigationItems]);

  const items = useMemo(() => {
    const base = toMenuItems(visibleNavigationItems, t, favSet, toggleFav);
    if (!favLeaves.length) return base;
    // A collapsible submenu (not a static group) so the user can fold Favourites
    // away like any other category.
    const favGroup = {
      key: '__favorites',
      label: t('Favourites'),
      children: favLeaves.map((item) => ({
        key: `fav:${item.key}`,
        icon: ICONS[item.key] || item.icon,
        label: leafLabel(item, t, true, toggleFav),
      })),
    };
    return [favGroup, ...base];
  }, [visibleNavigationItems, t, favSet, toggleFav, favLeaves]);

  const selectedKey = useMemo(() => {
    const activeItem = flattenNavigationItems(visibleNavigationItems)
      .sort((a, b) => b.href.length - a.href.length)
      .find((item) => pathname === item.href || (item.href !== config.homePath && pathname.startsWith(`${item.href}/`)));
    if (!activeItem) return [];
    // Also light up the pinned copy in the Favourites group, if present.
    return favSet.has(activeItem.key) ? [activeItem.key, `fav:${activeItem.key}`] : [activeItem.key];
  }, [config.homePath, pathname, visibleNavigationItems, favSet]);

  // Collapsible categories: remember which are open per section, and always
  // keep the category holding the current page expanded.
  const groupKeys = useMemo(
    () => visibleNavigationItems.filter((item) => item.children).map((item) => item.key),
    [visibleNavigationItems],
  );

  const activeGroupKey = useMemo(() => {
    const sel = selectedKey[0];
    const group = visibleNavigationItems.find(
      (item) => item.children && item.children.some((child) => child.key === sel),
    );
    return group?.key || null;
  }, [visibleNavigationItems, selectedKey]);

  // v3: categories collapsed by default, but the Favourites submenu starts open
  // (it's the user's own shortlist) — still collapsible and remembered.
  const storageKey = `byggexp.sidebar.open.v3.${section}`;
  const [openKeys, setOpenKeys] = useState(null);

  useEffect(() => {
    let stored = null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) stored = JSON.parse(raw);
    } catch { /* ignore */ }
    // Default: only Favourites open (the active category still auto-opens via
    // effectiveOpenKeys) so the menu stays compact until the user expands.
    setOpenKeys(Array.isArray(stored) ? stored : ['__favorites']);
  }, [storageKey]);

  const effectiveOpenKeys = openKeys || groupKeys;

  const handleOpenChange = useCallback((keys) => {
    setOpenKeys(keys);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(keys));
    } catch { /* ignore */ }
  }, [storageKey]);

  // Auto-open the category that holds the current page ON NAVIGATION only — not
  // on every render — so the user can still collapse it manually afterwards.
  useEffect(() => {
    if (!activeGroupKey || openKeys === null) return;
    if (openKeys.includes(activeGroupKey)) return;
    const next = [...openKeys, activeGroupKey];
    setOpenKeys(next);
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupKey]);

  return (
    <aside className="dashboard-sidebar__inner" data-tour="nav">
      <Link href={config.homePath} className="dashboard-sidebar__brand" aria-label={t('Go to dashboard home')}>
        <img src={logoSrc} alt="ByggExp" className="dashboard-sidebar__logo" />
      </Link>

      <Menu
        className="dashboard-sidebar__menu"
        mode="inline"
        // Never switch to popup submenus: when the Sider collapses to width 0
        // its `collapsed` context would otherwise flip the menu to inline-
        // collapsed and pop group flyouts over the page. Keep it plain inline.
        inlineCollapsed={false}
        selectedKeys={selectedKey}
        openKeys={effectiveOpenKeys}
        onOpenChange={handleOpenChange}
        items={items}
      />
    </aside>
  );
}
