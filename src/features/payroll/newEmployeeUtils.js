import KOMMUN from './kommunRates.json';

// «Ny anställd» in Löner (owner 21.12 mockup, built 22.12): a payroll-only
// employee — no app account, no invite, e-post optional, as in Fortnox.

// Kommun + region tax of the kommun (Skatteverket open data, year in the file).
export const KOMMUN_YEAR = KOMMUN.year;
export const KOMMUN_RATES = KOMMUN.rates;

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

export const KOMMUN_OPTIONS = Object.keys(KOMMUN_RATES)
  .map((key) => ({ value: key, label: titleCase(key) }))
  .sort((a, b) => a.label.localeCompare(b.label, 'sv'));

// Skattetabell = the kommun's total rate in whole percent: up to and including
// 50 öre rounds down, above rounds up (Skatteverket's rule for the tables).
export function taxTableForRate(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r) || r <= 0) return null;
  const whole = Math.floor(r);
  return Math.round((r - whole) * 100) > 50 ? whole + 1 : whole;
}

export const taxTableForKommun = (kommun) => taxTableForRate(KOMMUN_RATES[kommun]);

// The next free anställningsnummer: one above the highest numeric one in use.
export function nextEmployeeNo(users = []) {
  const nums = users
    .map((u) => parseInt(String(u?.payrollEmployeeId || '').trim(), 10))
    .filter((n) => Number.isFinite(n));
  return String(nums.length ? Math.max(...nums) + 1 : 1);
}

// "070-123 45 67" → { phoneAreaCode: 70, phoneNumber: 1234567 } (as Personal).
export function phoneFields(value) {
  const digits = String(value || '').replace(/\D/g, '').replace(/^0/, '');
  if (digits.length < 3) return {};
  return { phoneAreaCode: parseInt(digits.slice(0, 2), 10), phoneNumber: parseInt(digits.slice(2), 10) };
}

const randomPassword = () => {
  const bytes = new Uint8Array(18);
  (globalThis.crypto || window.crypto).getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

// Form values → the POST /users body (the user card) and the contract fields
// kept on the worker (PUT /users/:id/contract).
export function buildNewEmployee(v, companyId) {
  const name = [v.firstName, v.lastName].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
  const postLine = [String(v.postalCode || '').trim(), String(v.city || '').trim()].filter(Boolean).join(' ');
  const homeAddress = [String(v.street || '').trim(), postLine].filter(Boolean).join('\n');
  const email = String(v.email || '').trim();
  const table = v.taxMode === 'table' ? Number(v.taxTable) || null : null;
  const user = {
    name,
    role: 'worker',
    companyId,
    inviteViaEmail: false,
    // No account is used: a random password nobody knows (the backend needs one).
    password: randomPassword(),
    ...(email ? { email } : {}),
    ...phoneFields(v.phone),
    profession: String(v.title || '').trim(),
    personalNumber: String(v.personalNumber || '').trim(),
    homeAddress,
    payrollEmployeeId: String(v.payrollEmployeeId || '').trim(),
    ...(v.salaryForm === 'hourly' && v.hourlyRate != null && v.hourlyRate !== ''
      ? { hourlyRate: Number(String(v.hourlyRate).replace(',', '.')) }
      : {}),
    ...(table ? { taxTable: table, taxColumn: Number(v.taxColumn) || 1 } : {}),
  };
  const contract = {
    firstName: String(v.firstName || '').trim(),
    lastName: String(v.lastName || '').trim(),
    gender: v.gender || '',
    street: String(v.street || '').trim(),
    postalCode: String(v.postalCode || '').trim(),
    city: String(v.city || '').trim(),
    kommun: v.kommun || '',
    taxMode: v.taxMode || 'table',
    taxPercent: v.taxMode === 'percent' ? String(v.taxPercent ?? '') : '',
    startDate: v.startDate ? v.startDate.format('YYYY-MM-DD') : '',
    endDate: v.endDate ? v.endDate.format('YYYY-MM-DD') : '',
    employmentForm: v.employmentForm || '',
    salaryForm: v.salaryForm || 'hourly',
    monthlySalary: v.salaryForm === 'monthly' ? String(v.monthlySalary ?? '') : '',
    clearingNumber: String(v.clearingNumber || '').trim(),
    accountNumber: String(v.accountNumber || '').trim(),
    bank: String(v.bank || '').trim(),
    payslipByEmail: Boolean(v.payslipByEmail && email),
  };
  return { user, contract };
}
