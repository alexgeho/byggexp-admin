// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import NewEmployeeModal from './NewEmployeeModal';
import { useAuthStore } from '@/src/store/authStore';

const calls = vi.hoisted(() => []);
vi.mock('@/src/api/apiClient', () => {
  const client = {
    get: () => Promise.resolve({ data: [{ payrollEmployeeId: '2' }, { payrollEmployeeId: '3' }] }),
    post: (url, body) => { calls.push(['post', url, body]); return Promise.resolve({ data: { user: { _id: 'u9' } } }); },
    put: (url, body) => { calls.push(['put', url, body]); return Promise.resolve({ data: {} }); },
    patch: () => Promise.resolve({ data: {} }),
    delete: () => Promise.resolve({ data: {} }),
    defaults: { baseURL: 'http://localhost' },
  };
  return { default: client, apiClient: client };
});

beforeAll(() => {
  useAuthStore.setState({ user: { _id: 'admin1', role: 'companyAdmin', companyId: 'c1', name: 'Admin' } });
});

const fill = (id, value) => fireEvent.change(document.querySelector(`#newEmployee_${id}`), { target: { value } });

describe('Löner → Ny anställd', () => {
  it('has a save button, suggests nr 4 and saves without e-post or invite', async () => {
    const onClose = vi.fn();
    render(<NewEmployeeModal open onClose={onClose} />);
    await waitFor(() => expect(document.querySelector('#newEmployee_payrollEmployeeId')).toHaveValue('4'));
    const save = screen.getAllByRole('button').find((b) => b.getAttribute('form') === 'new-employee-form');
    expect(save).toBeTruthy();
    fill('personalNumber', '19900101-1234');
    fill('firstName', 'Anna');
    fill('lastName', 'Test');
    fill('street', 'Storgatan 1');
    fill('postalCode', '145 57');
    fill('city', 'Norsborg');
    fill('hourlyRate', '216,34');
    // Required kommun / start date are pickers: switch tax to «none» and set the date by hand.
    fireEvent.click(screen.getByLabelText(/No tax deduction|Ej skatteavdrag/));
    const date = document.querySelector('#newEmployee_startDate');
    fireEvent.mouseDown(date);
    fireEvent.change(date, { target: { value: '2026-12-01' } });
    fireEvent.keyDown(date, { key: 'Enter', code: 'Enter' });
    fireEvent.click(save);
    await waitFor(() => expect(calls.find((c) => c[0] === 'post')).toBeTruthy(), { timeout: 3000 });
    const [, url, body] = calls.find((c) => c[0] === 'post');
    expect(url).toBe('/users');
    expect(body).toMatchObject({ name: 'Anna Test', inviteViaEmail: false, payrollEmployeeId: '4', hourlyRate: 216.34, homeAddress: 'Storgatan 1\n145 57 Norsborg' });
    expect(body.email).toBeUndefined();
    await waitFor(() => expect(calls.find((c) => c[0] === 'put')?.[1]).toBe('/users/u9/contract'));
    expect(onClose).toHaveBeenCalled();
  });
});
