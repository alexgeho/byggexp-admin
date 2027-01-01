import { Image, Tag } from 'antd';
import { useT } from '@/src/i18n/LanguageProvider';

// One photo card for every worker-photo grid (order photos, employee photos,
// order overview): the photo, «date · name», the worker's comment, and a red
// «Utan arbetspass» tag for a photo taken without a shift (owner 15.12).
export default function ShiftPhotoCard({ photo, caption }) {
  const t = useT();
  return (
    <article className="project-photo-card">
      <Image
        src={photo.url}
        alt={photo.comment || t('Project shift photo')}
        className="project-photo-card__image"
        rootClassName="project-photo-card__image"
      />
      <div className="project-photo-card__meta">
        {photo.loose ? (
          <Tag className="status-tag project-photo-card__tag" color="error">
            {t('Without shift')}
          </Tag>
        ) : null}
        <div>{caption}</div>
        {photo.comment ? (
          <div className="project-photo-card__comment">{photo.comment}</div>
        ) : null}
      </div>
    </article>
  );
}
