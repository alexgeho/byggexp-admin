'use client';

import { useEffect, useState } from 'react';
import { FilePdfOutlined } from '@ant-design/icons';
import { useParams } from '@/src/shared/routing/routerCompat';
import { useT } from '@/src/i18n/LanguageProvider';
import apiClient from '@/src/api/apiClient';
import { resolveToolPhotoUrl } from '@/src/utils/toolPhotos';
import './DagbokPublicView.scss';

// The client's (beställare) read-only diary of one project, opened from the
// link the builder shares — no login. Only filled fields are shown.
export default function DagbokPublicView() {
  const { token } = useParams();
  const t = useT();
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    apiClient.get(`/public/dagbok/${token}`)
      .then(({ data: d }) => { setData(d); setState('ok'); })
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return <div className="dagbok-pub__center">{t('Loading…')}</div>;
  if (state === 'error' || !data) return <div className="dagbok-pub__center">{t('This link has expired or is invalid')}</div>;

  const pdfHref = `${apiClient.defaults.baseURL || ''}/public/dagbok/${token}/pdf`;
  const rows = (e) => [
    [t('Weather'), [e.weather, e.temperature].filter(Boolean).join(' · ')],
    [t('Crew on site'), e.crewCount || ''],
    [t('Crew and hours'), e.personnel],
    [t('Work performed'), e.workPerformed],
    [t('ÄTA (changes and additional work)'), e.deviations],
    [t('Hinder'), e.hinder],
    [t('Deliveries / materials'), e.materials],
    [t('Notes'), e.notes],
  ].filter(([, v]) => String(v || '').trim());

  return (
    <div className="dagbok-pub">
      <header className="dagbok-pub__head">
        <div>
          <div className="dagbok-pub__kicker">{[t('Site diary'), data.companyName].filter(Boolean).join(' · ')}</div>
          <h1>{data.projectName}</h1>
          {data.projectAddress ? <div className="dagbok-pub__addr">{data.projectAddress}</div> : null}
        </div>
        <a className="dagbok-pub__pdf" href={pdfHref}>
          <FilePdfOutlined /> PDF
        </a>
      </header>

      {data.entries?.length ? data.entries.map((e, i) => (
        <section key={`${e.date}-${i}`} className="dagbok-pub__day">
          <h2>{e.date}</h2>
          <dl>
            {rows(e).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {e.photoUrls?.length ? (
            <div className="dagbok-pub__photos">
              {e.photoUrls.map((u) => (
                <a key={u} href={resolveToolPhotoUrl(u)} target="_blank" rel="noreferrer">
                  <img src={resolveToolPhotoUrl(u)} alt="" />
                </a>
              ))}
            </div>
          ) : null}
          {e.signedByName ? (
            <p className="dagbok-pub__sign">
              {t('Signed by {name}, {time}').replace('{name}', e.signedByName).replace('{time}', e.signedAt || '')}
            </p>
          ) : null}
        </section>
      )) : <p className="dagbok-pub__center">{t('No diary entries yet')}</p>}
    </div>
  );
}
