import { useEffect, useMemo } from 'react';
import { useProjectStore } from '@/src/store/projectStore';
import { useAuthStore } from '@/src/store/authStore';
import { getEntityId } from '@/src/utils/entityId';

const idOf = (x) => (x && typeof x === 'object' ? getEntityId(x) : x);
const dayOf = (v) => (v ? String(v).slice(0, 10) : '');

// An order's stages (sub-orders) in start order. Opened straight on an order,
// the store may hold no other orders yet — load them once.
export default function useOrderStages(projectId) {
  const storeProjects = useProjectStore((s) => s.projects);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    const store = useProjectStore.getState();
    if (store.projects.some((p) => p.parentProjectId)) return;
    if (user?.role === 'superadmin') void store.fetchAll();
    else if (user?.companyId) void store.fetchByCompany(user.companyId);
    else void store.fetchMy();
  }, [user?.role, user?.companyId]);

  return useMemo(
    () => storeProjects
      .filter((p) => projectId && String(idOf(p.parentProjectId) || '') === String(projectId))
      .sort((a, b) => dayOf(a.beginningDate).localeCompare(dayOf(b.beginningDate))),
    [storeProjects, projectId],
  );
}
