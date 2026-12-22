import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import {
  KOMMUN_OPTIONS, KOMMUN_RATES, buildNewEmployee, nextEmployeeNo, phoneFields, taxTableForKommun, taxTableForRate,
} from './newEmployeeUtils';

describe('Ny anställd (Löner)', () => {
  it('rounds the kommun rate to the tax table: 50 öre and below down, above up', () => {
    expect(taxTableForRate(32.18)).toBe(32);
    expect(taxTableForRate(31.5)).toBe(31);
    expect(taxTableForRate(31.51)).toBe(32);
    expect(taxTableForRate(null)).toBe(null);
  });

  it('has all 290 kommuner with a rate', () => {
    expect(KOMMUN_OPTIONS).toHaveLength(290);
    expect(KOMMUN_OPTIONS.find((o) => o.value === 'BOTKYRKA').label).toBe('Botkyrka');
    expect(taxTableForKommun('BOTKYRKA')).toBe(taxTableForRate(KOMMUN_RATES.BOTKYRKA));
  });

  it('suggests the next free anställningsnummer', () => {
    expect(nextEmployeeNo([{ payrollEmployeeId: '2' }, { payrollEmployeeId: '3' }, {}])).toBe('4');
    expect(nextEmployeeNo([])).toBe('1');
  });

  it('reads a Swedish phone number like Personal does', () => {
    expect(phoneFields('070-123 45 67')).toEqual({ phoneAreaCode: 70, phoneNumber: 1234567 });
    expect(phoneFields('')).toEqual({});
  });

  it('builds a payroll-only worker: no e-post, no invite, address on two lines', () => {
    const { user, contract } = buildNewEmployee({
      firstName: 'Anna', lastName: 'Test', street: 'Storgatan 1', postalCode: '145 57', city: 'Norsborg',
      kommun: 'BOTKYRKA', taxMode: 'table', taxTable: 32, taxColumn: 1, salaryForm: 'hourly', hourlyRate: '216,34',
      startDate: dayjs('2026-12-01'), employmentForm: 'tillsvidare', payrollEmployeeId: '4', payslipByEmail: true,
    }, 'c1');
    expect(user).toMatchObject({
      name: 'Anna Test', role: 'worker', inviteViaEmail: false, companyId: 'c1',
      homeAddress: 'Storgatan 1\n145 57 Norsborg', hourlyRate: 216.34, taxTable: 32, taxColumn: 1, payrollEmployeeId: '4',
    });
    expect(user.email).toBeUndefined();
    expect(user.password.length).toBeGreaterThanOrEqual(12);
    expect(contract).toMatchObject({ startDate: '2026-12-01', kommun: 'BOTKYRKA', payslipByEmail: false });
  });

  it('percent tax: no table on the card', () => {
    const { user, contract } = buildNewEmployee({ firstName: 'A', taxMode: 'percent', taxPercent: 30 }, 'c1');
    expect(user.taxTable).toBeUndefined();
    expect(contract.taxPercent).toBe('30');
  });
});
