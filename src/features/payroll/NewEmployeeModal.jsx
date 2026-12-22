import { useEffect, useState } from 'react';
import { Checkbox, DatePicker, Form, Radio } from 'antd';
import AdminModal from '@/src/shared/components/AdminModal';
import { Field, Input, Select } from '@/src/ui-kit';
import apiClient from '@/src/api/apiClient';
import { useAuthStore } from '@/src/store/authStore';
import { useT } from '@/src/i18n/LanguageProvider';
import { appMessage } from '@/src/utils/appMessage';
import { formatApiError } from '@/src/utils/formError';
import { getEntityId } from '@/src/utils/entityId';
import { isValidNationalId } from '@/src/config/markets';
import { DATE_PLACEMENTS } from '@/src/shared/components/DateInput';
import {
  KOMMUN_OPTIONS, KOMMUN_RATES, KOMMUN_YEAR, buildNewEmployee, nextEmployeeNo, taxTableForKommun,
} from './newEmployeeUtils';

// Löner → «+ Ny anställd» (owner 21.12 «как в фортноксе», mockup approved):
// everything payroll needs, no app account, no invite, e-post optional.
export default function NewEmployeeModal({ open, onClose, onCreated }) {
  const t = useT();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const companyId = useAuthStore((s) => s.user?.companyId);
  const taxMode = Form.useWatch('taxMode', form);
  const kommun = Form.useWatch('kommun', form);
  const salaryForm = Form.useWatch('salaryForm', form);
  const employmentForm = Form.useWatch('employmentForm', form);
  const email = Form.useWatch('email', form);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ taxMode: 'table', taxColumn: 1, salaryForm: 'hourly', employmentForm: 'tillsvidare' });
    if (!companyId) return;
    apiClient.get(`/users/company/${companyId}`)
      .then((r) => form.setFieldValue('payrollEmployeeId', nextEmployeeNo(Array.isArray(r.data) ? r.data : [])))
      .catch(() => null);
  }, [open, companyId, form]);

  // The tax table follows the kommun (a skattebesked with another table: change it by hand).
  useEffect(() => {
    if (kommun && taxMode === 'table') form.setFieldValue('taxTable', taxTableForKommun(kommun));
  }, [kommun, taxMode, form]);

  const save = async (values) => {
    if (!companyId) return;
    const { user, contract } = buildNewEmployee(values, companyId);
    setSaving(true);
    try {
      const { data } = await apiClient.post('/users', user);
      const created = data?.user || data;
      const id = getEntityId(created);
      if (id) await apiClient.put(`/users/${id}/contract`, { contract }).catch(() => null);
      appMessage.success(`${t('Employee created')}: ${user.name}`);
      onCreated?.(created);
      onClose();
    } catch (err) {
      appMessage.error(formatApiError(err, t('Failed to save employee')));
    } finally {
      setSaving(false);
    }
  };

  const req = [{ required: true, message: t('Required') }];
  const kommunRate = kommun ? String(KOMMUN_RATES[kommun]).replace('.', ',') : null;

  return (
    <AdminModal
      title={t('New employee')}
      open={open}
      onCancel={onClose}
      saveForm="new-employee-form"
      saveText={t('Save employee')}
      saveLoading={saving}
      destroyOnHidden
      width={920}
    >
      <Form id="new-employee-form" name="newEmployee" className="admin-modal-form" form={form} layout="vertical" onFinish={save}>
        <p style={{ margin: '0 0 8px', color: 'var(--text-secondary, #4a5a70)' }}>
          {t('No app account and no invitation. Everything payroll needs is filled in here.')}
        </p>

        <section className="admin-modal-form__section">
          <h3 className="admin-modal-form__section-title">{`1. ${t('Personal details')}`}</h3>
          <div className="admin-modal-form__grid">
            <Field name="payrollEmployeeId" label={t('Employee no.')} extra={t('Next free number is suggested')}>
              <Input />
            </Field>
            <Field
              name="personalNumber"
              label={t('Personal identity number')}
              rules={[...req, { validator: (_, v) => (isValidNationalId(v, 'SE') ? Promise.resolve() : Promise.reject(new Error(t('Check the number')))) }]}
            >
              <Input placeholder="ÅÅÅÅMMDD-XXXX" />
            </Field>
            <Field name="firstName" label={t('First name')} rules={req}><Input /></Field>
            <Field name="lastName" label={t('Last name')} rules={req}><Input /></Field>
            <Field name="gender" label={t('Gender')}>
              <Select allowClear options={[{ value: 'man', label: t('Man') }, { value: 'kvinna', label: t('Woman') }]} />
            </Field>
            <Field name="email" label={`${t('E-mail')} (${t('optional')})`} rules={[{ type: 'email', message: t('Check the e-mail') }]}>
              <Input />
            </Field>
            <Field name="phone" label={`${t('Phone')} (${t('optional')})`}><Input /></Field>
            <Field name="payslipByEmail" valuePropName="checked" label=" ">
              <Checkbox disabled={!email}>{t('Send payslips as PDF by e-mail')}</Checkbox>
            </Field>
          </div>
        </section>

        <section className="admin-modal-form__section">
          <h3 className="admin-modal-form__section-title">{`2. ${t('Address (folkbokföring)')}`}</h3>
          <div className="admin-modal-form__grid">
            <Field name="street" label={t('Street address')} rules={req}><Input /></Field>
            <Field name="postalCode" label={t('Postal code')} rules={req}><Input /></Field>
            <Field name="city" label={t('City')} rules={req}><Input /></Field>
            <Field name="kommun" label={t('Municipality')} rules={taxMode === 'table' ? req : []}>
              <Select showSearch allowClear options={KOMMUN_OPTIONS} optionFilterProp="label" placeholder={t('Select')} />
            </Field>
          </div>
        </section>

        <section className="admin-modal-form__section">
          <h3 className="admin-modal-form__section-title">{`3. ${t('Tax')}`}</h3>
          <Field name="taxMode" label={t('Tax deduction method')}>
            <Radio.Group>
              <Radio value="table">{t('Main employer – tax table')}</Radio>
              <Radio value="percent">{t('Percent (side income 30 %, adjustment, SINK 25 %)')}</Radio>
              <Radio value="none">{t('No tax deduction')}</Radio>
            </Radio.Group>
          </Field>
          {taxMode === 'table' ? (
            <div className="admin-modal-form__grid">
              <Field
                name="taxTable"
                label={t('Tax table')}
                rules={req}
                extra={kommunRate ? `${t('Automatic')}: ${KOMMUN_OPTIONS.find((o) => o.value === kommun)?.label} ${kommunRate} % (${KOMMUN_YEAR}) → ${t('table')} ${taxTableForKommun(kommun)}` : t('Chosen from the municipality')}
              >
                <Input type="number" />
              </Field>
              <Field name="taxColumn" label={t('Column')}>
                <Select options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: n === 1 ? `1 – ${t('under 66, salary')}` : String(n) }))} />
              </Field>
            </div>
          ) : null}
          {taxMode === 'percent' ? (
            <div className="admin-modal-form__grid">
              <Field name="taxPercent" label={t('Tax, %')} rules={req}><Input type="number" placeholder="30" /></Field>
            </div>
          ) : null}
        </section>

        <section className="admin-modal-form__section">
          <h3 className="admin-modal-form__section-title">{`4. ${t('Employment and pay')}`}</h3>
          <div className="admin-modal-form__grid">
            <Field name="startDate" label={t('Employed from')} rules={req}>
              <DatePicker builtinPlacements={DATE_PLACEMENTS} size="large" style={{ width: '100%' }} format="YYYY-MM-DD" />
            </Field>
            <Field name="employmentForm" label={t('Form of employment')}>
              <Select options={[
                { value: 'tillsvidare', label: t('Permanent') },
                { value: 'provanstallning', label: t('Probationary') },
                { value: 'visstid', label: t('Fixed term') },
                { value: 'projekt', label: t('Project employment') },
                { value: 'sasong', label: t('Seasonal') },
              ]}
              />
            </Field>
            {employmentForm && employmentForm !== 'tillsvidare' ? (
              <Field name="endDate" label={t('Employed until')}>
                <DatePicker builtinPlacements={DATE_PLACEMENTS} size="large" style={{ width: '100%' }} format="YYYY-MM-DD" />
              </Field>
            ) : null}
            <Field name="title" label={t('Position')}><Input /></Field>
            <Field name="salaryForm" label={t('Salary form')}>
              <Select options={[{ value: 'hourly', label: t('Hourly wage') }, { value: 'monthly', label: t('Monthly salary') }]} />
            </Field>
            {salaryForm === 'monthly' ? (
              <Field name="monthlySalary" label={t('Monthly salary, SEK')} rules={req}><Input /></Field>
            ) : (
              <Field name="hourlyRate" label={t('Hourly wage, SEK')} rules={req}><Input placeholder="216,34" /></Field>
            )}
          </div>
        </section>

        <section className="admin-modal-form__section">
          <h3 className="admin-modal-form__section-title">{`5. ${t('Payment')}`}</h3>
          <div className="admin-modal-form__grid">
            <Field name="clearingNumber" label={t('Clearing number')}><Input /></Field>
            <Field name="accountNumber" label={t('Account number')}><Input /></Field>
            <Field name="bank" label={t('Bank')}><Input /></Field>
          </div>
        </section>
      </Form>
    </AdminModal>
  );
}
