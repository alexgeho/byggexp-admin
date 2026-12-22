'use client';

import { CloseOutlined, DownOutlined, GlobalOutlined, LogoutOutlined, MenuOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, Button, Dropdown, Input, Space, Tooltip } from 'antd';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { getPageMeta, PageCreateActions } from '@/src/shared/layouts/DashboardPageHeader';
import NotificationsDropdown from '@/src/shared/components/NotificationsDropdown';
import ApprovalsButton from '@/src/shared/components/ApprovalsButton';
import searchIcon from '@/src/assets/icons/search.svg';
import { useLanguage } from '@/src/i18n/LanguageProvider';
import { getRedirectPathForUser, useAuthStore } from '@/src/store/authStore';
import { useThemeStore } from '@/src/store/themeStore';
import { useSubcontractorStore } from '@/src/store/subcontractorStore';

import { resolveSvgSrc } from '@/src/utils/assets';

// Theme-toggle glyphs: a sun (shown in dark mode → click for light) and a moon
// (shown in light mode → click for dark), the familiar convention.
// Sized to match the antd outline icons in the same row (20px, hollow/stroked).
const SunIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2v2.4M12 19.6V22M4.22 4.22l1.7 1.7M18.08 18.08l1.7 1.7M2 12h2.4M19.6 12H22M4.22 19.78l1.7-1.7M18.08 5.92l1.7-1.7" />
  </svg>
);
const MoonIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

export default function DashboardHeader({ section, isMenuOpen, onMenuToggle }) {
  const router = useRouter();
  const pathname = usePathname();
  // Page title sits in the top bar next to the menu toggle (owner 12.11), not as a big H1 in the content.
  const pageTitle = useMemo(() => {
    if (!section || pathname === `/${section}`) return null;
    const meta = getPageMeta(section, pathname);
    return meta.hidden ? null : meta.title;
  }, [pathname, section]);
  const user = useAuthStore((state) => state.user);
  const { lang, setLang, t } = useLanguage();
  // A subcontractor's contact: its firm and the company it works for, shown
  // under the name instead of the role.
  const isSubcontractor = user?.role === 'subcontractor';
  const subcontractors = useSubcontractorStore((state) => state.subcontractors);
  const fetchSubcontractors = useSubcontractorStore((state) => state.fetchAll);
  useEffect(() => {
    if (isSubcontractor) fetchSubcontractors();
  }, [isSubcontractor, fetchSubcontractors]);
  const ownFirm = isSubcontractor ? subcontractors[0] : null;
  const themeMode = useThemeStore((state) => state.mode);
  const toggleTheme = useThemeStore((state) => state.toggle);
  const isDark = themeMode === 'dark';

  const languageMenu = {
    selectable: true,
    selectedKeys: [lang],
    items: [
      { key: 'sv', label: 'Svenska' },
      { key: 'en', label: 'Engelska' },
      { key: 'pl', label: 'Polska' },
      { key: 'et', label: 'Estniska' },
      { key: 'fi', label: 'Finska' },
      { key: 'lv', label: 'Lettiska' },
      { key: 'lt', label: 'Litauiska' },
      { key: 'nb', label: 'Norska' },
      { key: 'ru', label: 'Ryska' },
      { key: 'bs', label: 'Bosniska / Kroatiska / Serbiska' },
      { key: 'uk', label: 'Ukrainska' },
    ],
    onClick: ({ key }) => setLang(key),
  };

  const getProfilePath = () => {
    const currentUser = useAuthStore.getState().user;
    const role = currentUser?.role;

    if (role === 'superadmin') {
      return '/admin/profile';
    }

    if (role === 'companyAdmin') {
      return '/company/profile';
    }

    return getRedirectPathForUser(currentUser);
  };

  const profileMenu = {
    items: [
      {
        key: 'profile',
        icon: <UserOutlined />,
        label: t('Profile'),
      },
      {
        type: 'divider',
      },
      {
        key: 'logout',
        icon: <LogoutOutlined />,
        label: t('Log out'),
      },
    ],
    onClick: ({ key }) => {
      if (key === 'logout') {
        useAuthStore.getState().logout();
        router.replace('/login');
        return;
      }

      if (key === 'profile') {
        router.push(getProfilePath());
      }
    },
  };

  // Too narrow for the page's create buttons (owner 22.12): first the secondary
  // ones fold to icons, then «+ Lägg till …», last the name under the avatar — the
  // profile never leaves the screen.
  const innerRef = useRef(null);
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === 'undefined') return undefined;
    const levels = ['dashboard-header__inner--fold-secondary', 'dashboard-header__inner--fold-all', 'dashboard-header__inner--fold-profile'];
    const fit = () => {
      inner.classList.remove(...levels);
      for (const level of levels) {
        if (inner.scrollWidth <= inner.clientWidth) break;
        inner.classList.add(level);
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(inner);
    const mutations = new MutationObserver(fit);
    mutations.observe(inner, { childList: true, subtree: true, characterData: true });
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, []);

  return (
    <div className="dashboard-header__inner" ref={innerRef}>
      <button
        type="button"
        className="dashboard-header__menu-toggle"
        onClick={onMenuToggle}
        aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={isMenuOpen}
      >
        {isMenuOpen ? <CloseOutlined /> : <MenuOutlined />}
      </button>

      {pageTitle ? <h1 className="dashboard-header__title">{t(pageTitle)}</h1> : null}

      {/* The page's «+ Lägg till …» right after the title (owner 22.12). */}
      <PageCreateActions section={section} className="dashboard-header__create" />

      <div className="dashboard-header__spacer" />

      <div className="dashboard-header__right">
        <Input
          className="dashboard-header__search"
          prefix={(
            <img
              src={resolveSvgSrc(searchIcon)}
              width={20}
              height={20}
              alt=""
              aria-hidden="true"
            />
          )}
          placeholder={`${t('Search')}...`}
          allowClear
        />

        <Space className="dashboard-header__actions" size={12} data-tour="header-actions">
          <Tooltip title={isDark ? t('Light mode') : t('Dark mode')}>
            <Button
              type="text"
              icon={isDark ? <SunIcon /> : <MoonIcon />}
              onClick={toggleTheme}
              aria-label={isDark ? t('Light mode') : t('Dark mode')}
            />
          </Tooltip>

          <Dropdown menu={languageMenu} placement="bottomRight" trigger={['click']}>
            <Button type="text" icon={<GlobalOutlined />} aria-label={t('Language')}>
              {lang.toUpperCase()}
            </Button>
          </Dropdown>

          {/* The owner, and a bookkeeper with finance.manage who attests hours. */}
          {user?.role === 'companyAdmin' || (user?.role !== 'superadmin' && (user?.effectivePermissions || []).includes('finance.manage'))
            ? <ApprovalsButton />
            : null}

          <NotificationsDropdown />

          <Dropdown menu={profileMenu} placement="bottomRight" trigger={['click']}>
            <button type="button" className="dashboard-header__profile">
              <Avatar size={40} icon={<UserOutlined />} src={user?.avatarUrl} />
              <span className="dashboard-header__profile-text">
                <strong>{user?.name || 'Profile'}</strong>
                <span>{ownFirm ? [ownFirm.name, ownFirm.clientCompanyName ? `${t('working for')} ${ownFirm.clientCompanyName}` : ''].filter(Boolean).join(' · ') : (user?.role || 'User')}</span>
              </span>
              <DownOutlined className="dashboard-header__profile-chevron" />
            </button>
          </Dropdown>
        </Space>
      </div>
    </div>
  );
}
