import { useEffect, useState } from 'react';
import apiClient from '@/src/api/apiClient';
import { materialOrdersApi } from '@/src/features/materialOrders/materialOrdersApi';

// Loads the per-project financial/headcount summaries the overview tab needs
// (labour cost, team size, supplier + expense costs, approved ÄTA, invoiced
// total). Each is an independent best-effort fetch that resets to 0/null on
// error, so one failing endpoint never blanks the others.
export function useProjectOverviewData(projectId, subIds = []) {
  const [invoicedTotal, setInvoicedTotal] = useState(0);
  const [supplierCost, setSupplierCost] = useState(0);
  const [orderedMaterialCost, setOrderedMaterialCost] = useState(0);
  const [expenseCost, setExpenseCost] = useState(0);
  const [approvedAta, setApprovedAta] = useState(0);
  const [laborCost, setLaborCost] = useState(0);
  const [teamCount, setTeamCount] = useState(null);
  const [teamNames, setTeamNames] = useState({});

  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    apiClient
      .get('/hours/labor-cost')
      .then(({ data }) => { if (active) setLaborCost(Number(data?.byProject?.[projectId]) || 0); })
      .catch(() => { if (active) setLaborCost(0); });
    return () => { active = false; };
  }, [projectId]);

  // Real headcount from the same endpoint the Team card uses, so "Total
  // workers" matches the team list instead of the stale project.workers array.
  // Owner 09.12: everyone on the sub-orders counts too — each person once.
  const subKey = (subIds || []).join(',');
  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    const ids = [projectId, ...(subKey ? subKey.split(',') : [])];
    Promise.all(ids.map((id) => apiClient.get(`/users/project/${id}`).then(({ data }) => data).catch(() => [])))
      .then((lists) => {
        const people = new Set();
        const names = {};
        lists.forEach((list, i) => {
          names[ids[i]] = (Array.isArray(list) ? list : []).map((u) => u?.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
          (Array.isArray(list) ? list : []).forEach((u) => people.add(String(u?._id || u?.id || u)));
        });
        if (active) { setTeamCount(people.size); setTeamNames(names); }
      })
      .catch(() => { if (active) setTeamCount(null); });
    return () => { active = false; };
  }, [projectId, subKey]);

  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    apiClient
      .get(`/supplier-invoices/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setSupplierCost(Number(data?.total) || 0); })
      .catch(() => { if (active) setSupplierCost(0); });
    return () => { active = false; };
  }, [projectId]);

  // Material orders not yet billed on a purchase invoice (backend-computed).
  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    materialOrdersApi.summary(projectId)
      .then((data) => { if (active) setOrderedMaterialCost(Number(data?.total) || 0); })
      .catch(() => { if (active) setOrderedMaterialCost(0); });
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    apiClient
      .get(`/expenses/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setExpenseCost(Number(data?.total) || 0); })
      .catch(() => { if (active) setExpenseCost(0); });
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    apiClient
      .get(`/ata/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setApprovedAta(Number(data?.approvedTotal) || 0); })
      .catch(() => { if (active) setApprovedAta(0); });
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    if (!projectId) {
      return undefined;
    }

    let active = true;

    const loadInvoicedTotal = async () => {
      try {
        const { data } = await apiClient.get('/invoices');
        const total = (data || [])
          .filter((invoice) => {
            const invoiceProjectId = typeof invoice.projectId === 'object'
              ? invoice.projectId?._id
              : invoice.projectId;
            if (!invoiceProjectId || String(invoiceProjectId) !== String(projectId)) return false;
            // Only count issued invoices (sent/overdue/paid) — a draft is not
            // revenue yet, so it must not inflate the project's invoiced total.
            return String(invoice.status || '').toLowerCase() !== 'draft';
          })
          .reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);

        if (active) {
          setInvoicedTotal(total);
        }
      } catch {
        if (active) {
          setInvoicedTotal(0);
        }
      }
    };

    void loadInvoicedTotal();

    return () => {
      active = false;
    };
  }, [projectId]);

  return { invoicedTotal, supplierCost, orderedMaterialCost, expenseCost, approvedAta, laborCost, teamCount, teamNames };
}
