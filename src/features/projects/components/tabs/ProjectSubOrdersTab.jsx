import { useEffect, useState } from 'react';
import { Card } from 'antd';
import StatusTag from '@/src/shared/components/StatusTag';
import PeopleTip from '@/src/shared/components/PeopleTip';
import useOrderStages from '@/src/features/projects/hooks/useOrderStages';
import { getEntityId } from '@/src/utils/entityId';
import { formatAdminDateRange } from '@/src/utils/formatDateTime';
import { formatAmount } from '@/src/utils/formatCurrency';
import { getProjectDetailPath } from '@/src/utils/projectRoutes';
import { useNavigate, useLocation } from '@/src/shared/routing/routerCompat';
import apiClient from '@/src/api/apiClient';
import { useT } from '@/src/i18n/LanguageProvider';

// «Sub-orders» tab of an order (owner 09.12): one row per stage — name, dates,
// team size (hover = names), budget, status; a row opens that sub-order.
export default function ProjectSubOrdersTab({ projectId }) {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const stages = useOrderStages(projectId);
  const [names, setNames] = useState({});
  const key = stages.map((s) => String(getEntityId(s))).join(',');

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const ids = key.split(',');
    Promise.all(ids.map((id) => apiClient.get(`/users/project/${id}`).then(({ data }) => data).catch(() => [])))
      .then((lists) => {
        const out = {};
        lists.forEach((list, i) => {
          out[ids[i]] = (Array.isArray(list) ? list : []).map((u) => u?.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
        });
        if (active) setNames(out);
      });
    return () => { active = false; };
  }, [key]);

  return (
    <Card className="dashboard-section-card project-overview__suborders-card" title={`${t('Sub-projects')} (${stages.length})`}>
      {stages.length ? (
        <div className="project-suborders">
          {stages.map((st) => {
            const id = String(getEntityId(st));
            const n = new Set([...(st.workers || []), ...(st.projectAdmins || [])].map((x) => String(getEntityId(x) || x)).filter(Boolean)).size;
            return (
              <PeopleTip key={id} names={names[id]}>
                <button type="button" className="project-suborders__row" onClick={() => navigate(getProjectDetailPath(pathname, id))}>
                  <span className="project-suborders__name">{st.name}</span>
                  <span className="project-suborders__muted">{formatAdminDateRange(st.beginningDate, st.endDate, ' – ')}</span>
                  <span className="project-suborders__muted">{t('{n} people').replace('{n}', n)}</span>
                  <span className="project-suborders__muted">{Number(st.budget) > 0 ? `${formatAmount(st.budget, { decimals: false })} kr` : ''}</span>
                  {st.status ? <StatusTag status={st.status} /> : <span />}
                </button>
              </PeopleTip>
            );
          })}
        </div>
      ) : (
        <p className="project-suborders__muted">{t('No stages yet')}</p>
      )}
    </Card>
  );
}
