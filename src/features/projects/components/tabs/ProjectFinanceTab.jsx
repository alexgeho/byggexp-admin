'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, InputNumber, message } from 'antd';
import apiClient from '@/src/api/apiClient';
import { useShiftStore } from '@/src/store/shiftStore';
import { formatMoney } from '@/src/utils/formatCurrency';
import { useCompanyCurrency } from '@/src/hooks/useActiveCompany';
import { useT } from '@/src/i18n/LanguageProvider';
import { materialOrdersApi } from '@/src/features/materialOrders/materialOrdersApi';
import useOrderStages from '@/src/features/projects/hooks/useOrderStages';
import { stageDelays } from './stageDelays';

const MS_PER_HOUR = 3600000;
const num = (v) => Number(v) || 0;

function Row({ label, value, tone, onClick }) {
  const valueEl = (
    <strong className={`project-finance__row-v${tone ? ` project-finance__row-v--${tone}` : ''}`}>{value}</strong>
  );
  if (onClick) {
    return (
      <button type="button" className="project-finance__row project-finance__row--link" onClick={onClick}>
        <span className="project-finance__row-k">
          {label}
          <span className="project-finance__row-arrow" aria-hidden="true">›</span>
        </span>
        {valueEl}
      </button>
    );
  }
  return (
    <div className="project-finance__row">
      <span className="project-finance__row-k">{label}</span>
      {valueEl}
    </div>
  );
}

// Deep-dive economy for one project: the two hourly rates (självkostnad /
// debiteras), labour cost vs billed, a full cost breakdown and the result.
export default function ProjectFinanceTab({ project, projectId, onRefresh, onNavigateTab }) {
  const t = useT();
  const currency = useCompanyCurrency();
  const { shifts, fetchAllAccessible } = useShiftStore();

  const [invoiced, setInvoiced] = useState(0);
  const [supplier, setSupplier] = useState(0);
  const [ordered, setOrdered] = useState(0);
  const [expenses, setExpenses] = useState(0);
  const [ata, setAta] = useState(0);
  const [perEmployeeLabor, setPerEmployeeLabor] = useState(0);

  const [costRate, setCostRate] = useState(num(project?.costRatePerHour));
  const [billRate, setBillRate] = useState(num(project?.billRatePerHour));
  const [budget, setBudget] = useState(num(project?.budget));
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (projectId) fetchAllAccessible({ projectId }); }, [fetchAllAccessible, projectId]);

  useEffect(() => {
    setCostRate(num(project?.costRatePerHour));
    setBillRate(num(project?.billRatePerHour));
  }, [project?.costRatePerHour, project?.billRatePerHour]);

  useEffect(() => { setBudget(num(project?.budget)); }, [project?.budget]);

  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    apiClient.get(`/supplier-invoices/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setSupplier(num(data?.total)); }).catch(() => {});
    materialOrdersApi.summary(projectId)
      .then((data) => { if (active) setOrdered(num(data?.total)); }).catch(() => {});
    apiClient.get(`/expenses/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setExpenses(num(data?.total)); }).catch(() => {});
    apiClient.get(`/ata/project/${projectId}/summary`)
      .then(({ data }) => { if (active) setAta(num(data?.total)); }).catch(() => {});
    apiClient.get('/hours/labor-cost')
      .then(({ data }) => { if (active) setPerEmployeeLabor(num(data?.byProject?.[projectId])); }).catch(() => {});
    apiClient.get('/invoices').then(({ data }) => {
      if (!active) return;
      const total = (data || [])
        .filter((inv) => {
          const pid = typeof inv.projectId === 'object' ? inv.projectId?._id : inv.projectId;
          return pid && String(pid) === String(projectId) && String(inv.status || '').toLowerCase() !== 'draft';
        })
        .reduce((sum, inv) => sum + num(inv.total), 0);
      setInvoiced(total);
    }).catch(() => {});
    return () => { active = false; };
  }, [projectId]);

  const hours = useMemo(
    () => Math.round((shifts
      .filter((sh) => String(typeof sh.projectId === 'object' ? sh.projectId?._id : sh.projectId) === String(projectId))
      .reduce((sum, sh) => sum + num(sh.durationMs), 0) / MS_PER_HOUR) * 10) / 10,
    [shifts, projectId],
  );

  const materials = num(project?.spentMaterialsCost);
  const laborCost = costRate > 0 ? hours * costRate : perEmployeeLabor;
  const laborBilled = billRate > 0 ? hours * billRate : 0;
  // Ordered material counts from the moment it is ordered; orders already
  // billed on a purchase invoice are left out by the backend (no double count).
  const totalCost = materials + ordered + supplier + expenses + laborCost;
  const margin = invoiced - totalCost;
  const marginPct = invoiced > 0 ? Math.round((margin / invoiced) * 100) : 0;
  const laborMargin = laborBilled - laborCost;
  const marginPerHour = billRate - costRate;

  // Late stages (owner 09.12): weekdays past the first planned end × people × 8 h × cost rate.
  const stages = useOrderStages(projectId);
  const delays = useMemo(() => stageDelays(stages, costRate), [stages, costRate]);
  const delayTotal = delays.reduce((sum, d) => sum + d.cost, 0);

  const budgetFromStages = !project?.parentProjectId && stages.length > 0;

  const saveRates = async () => {
    setSaving(true);
    try {
      await apiClient.put(`/projects/${projectId}`, {
        costRatePerHour: num(costRate),
        billRatePerHour: num(billRate),
        // Budget is edited here too (owner 09.12); an order with stages sums them.
        ...(budgetFromStages ? {} : { budget: num(budget) }),
      });
      message.success(t('Rates saved'));
      onRefresh?.();
    } catch (err) {
      message.error(err.response?.data?.message || t('Could not save rates'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="project-finance">
      <div className="project-finance__top">
        <Card className="dashboard-section-card" title={`${t('Budget')} · ${t('Hourly rates')}`}>
          <div className="project-finance__rates">
            <label className="project-finance__rate project-finance__rate--wide">
              <span>{t('Budget')}{budgetFromStages ? <em> {t('Sum of the stages’ budgets')}</em> : null}</span>
              <InputNumber
                min={0}
                controls={false}
                value={budget}
                onChange={setBudget}
                onFocus={(e) => e.target.select()}
                disabled={budgetFromStages}
                formatter={(v) => String(v ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
                parser={(v) => String(v ?? '').replace(/\s/g, '')}
                addonAfter="kr"
                style={{ width: '100%' }}
              />
            </label>
            <label className="project-finance__rate project-finance__rate--cost">
              <span>{t('Cost rate / hour')} <em>{t('(självkostnad)')}</em></span>
              <InputNumber min={0} controls={false} value={costRate} onChange={setCostRate} addonAfter="kr" style={{ width: '100%' }} />
            </label>
            <label className="project-finance__rate project-finance__rate--bill">
              <span>{t('Bill rate / hour')} <em>{t('(debiteras)')}</em></span>
              <InputNumber min={0} controls={false} value={billRate} onChange={setBillRate} addonAfter="kr" style={{ width: '100%' }} />
            </label>
          </div>
          <div className="project-finance__ratefoot">
            <span>
              {t('Margin / hour')}: <strong>{formatMoney(marginPerHour, currency, { decimals: false })}</strong>
              {billRate > 0 ? ` (${Math.round((marginPerHour / billRate) * 100)}%)` : ''}
            </span>
            <Button type="primary" loading={saving} onClick={saveRates}>{t('Save')}</Button>
          </div>
        </Card>

        <Card className="dashboard-section-card" title={t('Labour')}>
          <Row label={t('Hours worked')} value={`${hours} h`} />
          <Row label={`${t('Cost')} · ${hours} × ${formatMoney(costRate, currency, { decimals: false })}`} value={formatMoney(laborCost, currency, { decimals: false })} tone="cost" />
          <Row label={`${t('Billed')} · ${hours} × ${formatMoney(billRate, currency, { decimals: false })}`} value={formatMoney(laborBilled, currency, { decimals: false })} tone="bill" />
          <div className="project-finance__sep" />
          <Row label={t('Labour margin')} value={formatMoney(laborMargin, currency, { decimals: false })} tone={laborMargin >= 0 ? 'bill' : 'over'} />
        </Card>
      </div>

      <Card className="dashboard-section-card" title={t('Costs breakdown')}>
        <Row label={t('Materials')} value={formatMoney(materials, currency, { decimals: false })} />
        <Row
          label={t('Ordered material')}
          value={formatMoney(ordered, currency, { decimals: false })}
          onClick={onNavigateTab ? () => onNavigateTab('material') : undefined}
        />
        <Row label={t('Purchase invoices')} value={formatMoney(supplier, currency, { decimals: false })} />
        <Row
          label={t('Expenses')}
          value={formatMoney(expenses, currency, { decimals: false })}
          onClick={onNavigateTab ? () => onNavigateTab('expenses') : undefined}
        />
        <Row label={t('Labour')} value={formatMoney(laborCost, currency, { decimals: false })} tone="cost" />
        {ata !== 0 ? (
          <Row
            label={t('ÄTA')}
            value={formatMoney(ata, currency, { decimals: false })}
            onClick={onNavigateTab ? () => onNavigateTab('ata') : undefined}
          />
        ) : null}
        <div className="project-finance__sep" />
        <Row label={t('Total cost')} value={formatMoney(totalCost, currency, { decimals: false })} tone="cost" />
      </Card>

      {delays.length ? (
        <Card className="dashboard-section-card" title={t('Stage delays')}>
          {delays.map((d) => (
            <Row
              key={d.id}
              label={`${d.name} · +${d.days} ${t('working days')} × ${t('{n} people').replace('{n}', d.people)} × 8 h`}
              value={`≈ ${formatMoney(d.cost, currency, { decimals: false })}`}
              tone="over"
            />
          ))}
          <div className="project-finance__sep" />
          <Row label={t('Delays total')} value={`≈ ${formatMoney(delayTotal, currency, { decimals: false })}`} tone="over" />
        </Card>
      ) : null}

      <Card className="dashboard-section-card" title={t('Result')}>
        <Row label={t('Invoiced')} value={formatMoney(invoiced, currency, { decimals: false })} tone="bill" />
        <Row label={t('Total cost')} value={`− ${formatMoney(totalCost, currency, { decimals: false })}`} tone="cost" />
        <div className="project-finance__sep" />
        <Row label={t('Margin')} value={`${formatMoney(margin, currency, { decimals: false })} · ${marginPct}%`} tone={margin >= 0 ? 'bill' : 'over'} />
      </Card>
    </div>
  );
}
