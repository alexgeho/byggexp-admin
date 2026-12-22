// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import ProjectCreateForm from './ProjectCreateForm';
import { useAuthStore } from '@/src/store/authStore';

// Owner 22.12: she filled in a new order (address, name, workers), added a new
// client from the form, and everything she had typed was wiped. The client
// save hit an expired token; the silent refresh writes a fresh user object into
// the session, and the form reset itself on that. A new user object (same
// person) must never clear what is already typed.

vi.mock('@/src/api/apiClient', () => {
  const ok = () => Promise.resolve({ data: [] });
  const client = { get: ok, post: ok, put: ok, patch: ok, delete: ok, defaults: { baseURL: 'http://localhost' } };
  return { default: client, apiClient: client };
});

beforeAll(() => {
  useAuthStore.setState({
    user: { _id: 'admin1', role: 'companyAdmin', companyId: 'c1', name: 'Admin' },
  });
});

describe('new order form keeps what is typed', () => {
  it('survives a session refresh (new user object)', async () => {
    render(<ProjectCreateForm onClose={() => {}} />);
    await waitFor(() => expect(document.getElementById('project-create-form')).not.toBeNull());
    const name = document.querySelector('#project-create-form input#name');
    expect(name).not.toBeNull();
    fireEvent.change(name, { target: { value: 'Testobjekt 1' } });
    expect(name).toHaveValue('Testobjekt 1');

    // What /auth/refresh does after a 401 (apiClient.refreshSession).
    act(() => {
      useAuthStore.getState().updateUserInSession({ role: 'companyAdmin', companyId: 'c1' });
    });

    await waitFor(() => expect(screen.getByDisplayValue('Testobjekt 1')).toBeInTheDocument());
  });
});
