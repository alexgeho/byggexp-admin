'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/src/store/authStore';
import { useModuleStore, isModuleEnabled, isEgenkontrollOnly } from '@/src/store/moduleStore';

// Derive the module key a company path belongs to (mirrors the sidebar keys).
const moduleKeyForPath = (pathname) => {
  const seg = (pathname || '').split('/').filter(Boolean); // ['company', ...]
  if (seg[0] !== 'company') return null;
  // Help + profile are always-available utility pages, never toggleable
  // modules — don't let a company's module config redirect away from them.
  if (seg[1] === 'help' || seg[1] === 'profile') return null;
  // Leverantörer is part of the Articles module (price lists, ordering),
  // Bokföring of the Invoices module.
  if (seg[1] === 'invoicing') return { suppliers: 'articles', ledger: 'invoices' }[seg[2]] || seg[2] || null;
  // "Mitt arbete" merges the approvals + my-tasks pages; it shares the
  // `approvals` module so its visibility matches the sidebar entry.
  if (seg[1] === 'my-work') return 'approvals';
  // Körjournal comes from the shifts (day reports): it follows Arbetspass.
  if (seg[1] === 'korjournal') return 'shifts';
  return seg[1] || 'dashboard';
};

// Loads the current company's module set and soft-redirects away from any
// section that has been hidden (direct URL entry). Never blocks superadmin.
export default function ModuleGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const enabled = useModuleStore((s) => s.enabled);
  const plan = useModuleStore((s) => s.plan);
  const fetchForCompany = useModuleStore((s) => s.fetchForCompany);

  const isSuperadmin = user?.role === 'superadmin';
  const companyId = user?.companyId;

  useEffect(() => {
    if (!isSuperadmin && companyId) fetchForCompany(companyId);
  }, [isSuperadmin, companyId, fetchForCompany]);

  // Solo "Egenkontroll" mode: the egenkontroll page IS the start page.
  const solo = isEgenkontrollOnly(plan, enabled);
  const home = solo ? '/company/kma' : '/company';

  useEffect(() => {
    if (isSuperadmin || !enabled) return;
    if (solo && (pathname === '/company' || pathname === '/company/my-work')) {
      router.replace(home);
      return;
    }
    const key = moduleKeyForPath(pathname);
    if (key && !isModuleEnabled(enabled, key)) {
      router.replace(home);
    }
  }, [isSuperadmin, enabled, pathname, router, home, solo]);

  return null;
}
