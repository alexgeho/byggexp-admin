import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Select } from '@/src/ui-kit';
import { Card, Empty, Image, Pagination, Spin, message } from 'antd';
import apiClient from '@/src/api/apiClient';
import ShiftPhotoCard from '@/src/features/projects/components/ShiftPhotoCard';
import { Button } from '@/src/ui-kit';
import ProjectPhotoSortSelect from '@/src/features/projects/components/ProjectPhotoSortSelect';
import ProjectFilterSelect from '@/src/shared/components/ProjectFilterSelect';
import RoleBasedAccess from '@/src/shared/auth/RoleBasedAccess';
import { useShiftStore } from '@/src/store/shiftStore';
import { getEntityId } from '@/src/utils/entityId';
import { resolveDocumentUrl } from '@/src/features/projects/utils/projectDetailUtils';
import { useT, useLanguage } from '@/src/i18n/LanguageProvider';

const PHOTOS_PAGE_SIZE = 12;

import { isImageFile } from '@/src/utils/assets';

const getPhotoSortTime = (photo) => new Date(
  photo.uploadedAt || photo.shiftStartedAt || photo.shiftDate || 0,
).getTime();

const getUploadShiftId = (shifts) => {
  const activeShift = shifts.find((shift) => (
    ['active', 'paused'].includes(String(shift.status || '').toLowerCase())
  ));

  if (activeShift) {
    return getEntityId(activeShift);
  }

  const sortedShifts = [...shifts].sort(
    (left, right) => getPhotoSortTime({
      shiftStartedAt: right.startedAt,
      shiftDate: right.shiftDate,
    }) - getPhotoSortTime({
      shiftStartedAt: left.startedAt,
      shiftDate: left.shiftDate,
    }),
  );

  return sortedShifts[0] ? getEntityId(sortedShifts[0]) : null;
};

// One photo grid for a project or for one employee (owner 28.12: «через
// сотрудника посмотреть фотоотчёты»). With workerId the caption names the
// project instead of the worker, and uploading stays on the project tab.
export default function ProjectPhotosTab({ projectId, workerId }) {
  const t = useT();
  const { lang } = useLanguage();
  const fetchParams = useMemo(
    () => (workerId ? { workerId } : { projectId }),
    [projectId, workerId],
  );
  const { shifts, loading, fetchAllAccessible, uploadPhotos } = useShiftStore();
  const [sortOrder, setSortOrder] = useState('newest');
  // Employee view: narrow the photos to one order (owner 28.12).
  const [orderFilter, setOrderFilter] = useState(undefined);
  // Owner 30.12: photos of one month (or all).
  const [monthFilter, setMonthFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    void fetchAllAccessible(fetchParams);
  }, [fetchAllAccessible, fetchParams]);

  // Employee view: also the photos the worker took without a shift; they
  // carry a «Utan arbetspass» tag. Only rows that name this worker are kept.
  const [loosePhotos, setLoosePhotos] = useState([]);
  useEffect(() => {
    if (!workerId) {
      setLoosePhotos([]);
      return undefined;
    }
    let cancelled = false;
    apiClient
      .get('/shifts/photos/loose', { params: { workerId } })
      .then((res) => {
        if (!cancelled) {
          setLoosePhotos((res.data || []).filter((p) => String(p.workerId) === String(workerId)));
        }
      })
      .catch(() => {
        if (!cancelled) setLoosePhotos([]);
      });
    return () => { cancelled = true; };
  }, [workerId]);

  const photos = useMemo(
    () => shifts.flatMap((shift) => (
      (shift.photos || [])
        .filter(isImageFile)
        .map((photo, index) => ({
          key: `${getEntityId(shift) || shift.id}-${photo.url || index}`,
          url: resolveDocumentUrl(photo.url),
          shiftDate: shift.shiftDate,
          shiftStartedAt: shift.startedAt,
          workerName: shift.workerName,
          projectName: shift.projectName,
          projectId: String(shift.projectId || ''),
          month: String(shift.shiftDate || (photo.uploadedAt ? dayjs(photo.uploadedAt).format('YYYY-MM-DD') : '')).slice(0, 7),
          uploadedAt: photo.uploadedAt,
          comment: photo.comment || '',
        }))
    )).concat(
      loosePhotos
        .filter(isImageFile)
        .map((photo) => ({
          key: `loose-${photo.id}`,
          url: resolveDocumentUrl(photo.url),
          shiftDate: photo.uploadedAt ? dayjs(photo.uploadedAt).format('YYYY-MM-DD') : '',
          projectId: '',
          month: photo.uploadedAt ? dayjs(photo.uploadedAt).format('YYYY-MM') : '',
          uploadedAt: photo.uploadedAt,
          comment: photo.comment || '',
          loose: true,
        })),
    ).filter((photo) => photo.url),
    [shifts, loosePhotos],
  );

  const orderPhotos = useMemo(
    () => (orderFilter ? photos.filter((photo) => photo.projectId === String(orderFilter)) : photos),
    [photos, orderFilter],
  );

  // «Alla månader», then every month that has photos, newest first —
  // no counts (owner 30.12).
  const monthOptions = useMemo(() => {
    const counts = new Map();
    orderPhotos.forEach((photo) => {
      if (photo.month) counts.set(photo.month, (counts.get(photo.month) || 0) + 1);
    });
    return [
      { value: 'all', label: t('All months') },
      ...[...counts.keys()].sort().reverse().map((month) => ({
        value: month,
        label: new Date(`${month}-01T12:00:00`).toLocaleDateString(lang, { month: 'long', year: 'numeric' }),
      })),
    ];
  }, [orderPhotos, t, lang]);

  const sortedPhotos = useMemo(() => {
    const nextPhotos = orderPhotos.filter((photo) => monthFilter === 'all' || photo.month === monthFilter);

    nextPhotos.sort((left, right) => {
      const diff = getPhotoSortTime(right) - getPhotoSortTime(left);
      return sortOrder === 'newest' ? diff : -diff;
    });

    return nextPhotos;
  }, [orderPhotos, sortOrder, monthFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [sortOrder, orderFilter, monthFilter, photos.length]);

  const totalPhotos = sortedPhotos.length;
  const paginatedPhotos = useMemo(() => {
    const startIndex = (currentPage - 1) * PHOTOS_PAGE_SIZE;
    return sortedPhotos.slice(startIndex, startIndex + PHOTOS_PAGE_SIZE);
  }, [currentPage, sortedPhotos]);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event) => {
    const files = Array.from(event.target.files || []);

    if (!files.length) {
      return;
    }

    const shiftId = getUploadShiftId(shifts);

    if (!shiftId) {
      message.warning('Create a shift before uploading photos');
      event.target.value = '';
      return;
    }

    setUploading(true);
    try {
      await uploadPhotos(shiftId, files);
      await fetchAllAccessible(fetchParams);
    } catch {
      // Store handles error message.
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={handleFileChange}
      />

      <div className="admin-table-container project-photos-tab">
        <Card className="admin-table-card project-photos-card">
          <div className="admin-table-toolbar">
            <div className="admin-table-toolbar__leading">
              <div className="admin-table-toolbar-filters">
                {workerId ? (
                  <ProjectFilterSelect value={orderFilter} onChange={(v) => { setOrderFilter(v); setMonthFilter('all'); }} />
                ) : null}
                <Select
                  className="admin-table-filter-select"
                  style={{ width: 240 }}
                  value={monthFilter}
                  onChange={setMonthFilter}
                  options={monthOptions}
                  popupMatchSelectWidth={false}
                  prefix={<CalendarOutlined style={{ fontSize: 18, color: '#698196' }} />}
                />
                <ProjectPhotoSortSelect
                  value={sortOrder}
                  onChange={setSortOrder}
                />
              </div>
            </div>

            {workerId ? null : (
            <div className="admin-table-toolbar__trailing">
              <RoleBasedAccess allowedRoles={['superadmin', 'companyAdmin', 'projectAdmin', 'worker']}>
                <Button
                  icon={<PlusOutlined />}
                  loading={uploading}
                  onClick={handleUploadClick}
                >
                  Upload photo
                </Button>
              </RoleBasedAccess>
            </div>
            )}
          </div>

          <div className="project-photos-panel">
            {loading ? (
              <div className="project-photos-panel__loading">
                <Spin size="large" tip="Loading photos..." />
              </div>
            ) : !totalPhotos ? (
              <Empty
                description={workerId ? t('No photos yet') : 'No photos for this project yet'}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : (
              <>
                <Image.PreviewGroup>
                  <div className="project-photos-grid">
                    {paginatedPhotos.map((photo) => (
                      <ShiftPhotoCard
                        key={photo.key}
                        photo={photo}
                        caption={`${photo.shiftDate || 'Shift photo'}${workerId
                          ? (photo.projectName ? ` · ${photo.projectName}` : '')
                          : (photo.workerName ? ` · ${photo.workerName}` : '')}`}
                      />
                    ))}
                  </div>
                </Image.PreviewGroup>

                {totalPhotos > PHOTOS_PAGE_SIZE ? (
                  <div className="project-photos-pagination">
                    <Pagination
                      current={currentPage}
                      pageSize={PHOTOS_PAGE_SIZE}
                      total={totalPhotos}
                      showSizeChanger={false}
                      onChange={setCurrentPage}
                    />
                  </div>
                ) : null}
              </>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
