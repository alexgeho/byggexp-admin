import apiClient from '@/src/api/apiClient';
import { filenameFrom } from '@/src/features/payroll/korjournalDownload';

// Fill only the fields the user left empty — typed text is never overwritten.
// Only who was on site (from the shifts); no weather (owner 08.12).
export function mergePrefill(current = {}, prefill = {}) {
  const out = {};
  ['personnel'].forEach((key) => {
    if (!String(current[key] || '').trim() && prefill[key]) out[key] = prefill[key];
  });
  if (!Number(current.crewCount) && Number(prefill.crewCount) > 0) out.crewCount = prefill.crewCount;
  return out;
}

// Who was on site (shifts) for a day.
export async function fetchPrefill(projectId, date) {
  if (!projectId || !date) return null;
  try {
    const { data } = await apiClient.get('/dagbok/prefill', { params: { projectId, date } });
    return data || null;
  } catch {
    return null;
  }
}

// Diary PDF: a whole project, or one day (from = to).
export async function downloadDagbokPdf({ projectId, from, to, name = 'byggdagbok' }) {
  const res = await apiClient.get('/dagbok/pdf', {
    params: { projectId, ...(from ? { from } : {}), ...(to ? { to } : {}) },
    responseType: 'blob',
  });
  const filename = filenameFrom(res.headers?.['content-disposition'], `${name}.pdf`);
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
