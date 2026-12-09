import { useEffect, useState } from 'react';
import { Avatar } from 'antd';
import {
  ArrowLeftOutlined,
  CalendarOutlined,
  EnvironmentOutlined,
} from '@ant-design/icons';
import StatusTag from '@/src/shared/components/StatusTag';
import {
  formatProjectDateRange,
  resolveProjectPerson,
} from '@/src/features/projects/utils/projectDetailUtils';
import apiClient from '@/src/api/apiClient';
import { useT } from '@/src/i18n/LanguageProvider';
import { getEntityId } from '@/src/utils/entityId';
import { getProjectDetailPath } from '@/src/utils/projectRoutes';
import { useNavigate, useLocation } from '@/src/shared/routing/routerCompat';

const resolveAvatarUrl = (url) => {
  if (!url) {
    return null;
  }

  try {
    return new URL(url, apiClient.defaults.baseURL).toString();
  } catch {
    return url;
  }
};

export default function ProjectDetailHeader({
  project,
  manager,
}) {
  const t = useT();
  const managerPerson = manager || resolveProjectPerson(project?.projectManagerId);
  const dateRange = formatProjectDateRange(project?.beginningDate, project?.endDate);
  const managerAvatarUrl = resolveAvatarUrl(managerPerson?.avatarUrl);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // A sub-order shows its main order above the title — one click back (owner 09.12).
  const parentRef = project?.parentProjectId;
  const parentId = parentRef ? String(getEntityId(parentRef) || parentRef) : '';
  const [parentName, setParentName] = useState(parentRef?.name || '');
  useEffect(() => {
    if (!parentId || parentRef?.name) return undefined;
    let active = true;
    apiClient.get(`/projects/${parentId}`)
      .then(({ data }) => { if (active) setParentName(data?.name || data?.project?.name || ''); })
      .catch(() => {});
    return () => { active = false; };
  }, [parentId, parentRef?.name]);

  return (
    <header className="project-detail-header">
      {parentId && parentName ? (
        <button
          type="button"
          className="project-detail-header__parent"
          onClick={() => navigate(getProjectDetailPath(pathname, parentId))}
        >
          <ArrowLeftOutlined /> {parentName}
        </button>
      ) : null}
      <div className="project-detail-header__title-row">
        <h1 className="project-detail-header__title">{project.name}</h1>
        <StatusTag status={project.status} className="project-detail-header__status" />
      </div>

      <div className="project-detail-header__meta">
        {project.location ? (
          <div className="project-detail-header__meta-item">
            <EnvironmentOutlined className="project-detail-header__meta-icon" />
            <span>{project.location}</span>
          </div>
        ) : null}

        {dateRange ? (
          <div className="project-detail-header__meta-item">
            <CalendarOutlined className="project-detail-header__meta-icon" />
            <span>{dateRange}</span>
          </div>
        ) : null}

        {/* No «Owner: …» in the header (owner 09.12: «это не надо»). */}
        {managerPerson?.name ? (
          <div className="project-detail-header__meta-item project-detail-header__meta-item--manager">
            <span>{t('Project manager')}:</span>
            <Avatar
              size={24}
              src={managerAvatarUrl}
              className="project-detail-header__manager-avatar"
            >
              {managerPerson.name.slice(0, 1).toUpperCase()}
            </Avatar>
            <span>{managerPerson.name}</span>
          </div>
        ) : null}
      </div>
    </header>
  );
}
