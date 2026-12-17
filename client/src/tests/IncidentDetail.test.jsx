import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import IncidentDetail from '../pages/IncidentDetail';

// Control the API hooks and the signed-in user directly, so the test is only about the page's logic.
// vi.mock runs before the rest of the file, so shared values must be created with vi.hoisted.
const { state, ackMutate, noop } = vi.hoisted(() => ({
  state: { user: null, incident: null, ackPending: false, error: null },
  ackMutate: vi.fn(),
  noop: () => ({ mutate: () => {}, isPending: false }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: state.user, isAdmin: state.user.role === 'admin' }),
}));
vi.mock('../api/hooks', () => ({
  useIncident: () => ({
    isLoading: false,
    error: state.error,
    data: { incident: state.incident, timeline: [], alerts: [] },
  }),
  useAcknowledge: () => ({ mutate: ackMutate, isPending: state.ackPending }),
  useResolve: noop,
  useAddNote: noop,
  useEscalate: noop,
  useReassign: noop,
  useUsers: () => ({ data: [] }),
}));

const alice = { _id: 'u-alice', name: 'Alice', role: 'responder' };
const bob = { _id: 'u-bob', name: 'Bob', role: 'responder' };
const admin = { _id: 'u-admin', name: 'Admin', role: 'admin' };

beforeEach(() => {
  state.ackPending = false;
  state.error = null;
  state.incident = {
    _id: 'inc1',
    title: 'Payment gateway timeouts',
    severity: 'critical',
    status: 'triggered',
    alertCount: 25,
    assignee: alice,
    service: { name: 'payments-api' },
    createdAt: new Date().toISOString(),
    lastAlertAt: new Date().toISOString(),
    nextEscalationAt: null,
  };
});
afterEach(() => {
  cleanup();
  ackMutate.mockReset();
});

const renderAs = (user) => {
  state.user = user;
  return render(
    <MemoryRouter initialEntries={['/incidents/inc1']}>
      <Routes>
        <Route path="/incidents/:id" element={<IncidentDetail />} />
      </Routes>
    </MemoryRouter>,
  );
};
const ackButton = () => screen.getByRole('button', { name: /Acknowl/ });

describe('Incident detail: Acknowledge button', () => {
  it('is enabled for the assignee and acknowledges this incident on click', async () => {
    renderAs(alice);
    expect(ackButton().disabled).toBe(false);
    await userEvent.click(ackButton());
    expect(ackMutate).toHaveBeenCalledWith('inc1', expect.any(Object));
  });

  it('is disabled for a responder who is not the assignee, enabled for an admin', () => {
    renderAs(bob);
    expect(ackButton().disabled).toBe(true);
    cleanup();
    renderAs(admin);
    expect(ackButton().disabled).toBe(false);
  });

  it('is disabled and relabelled while the request is in flight', () => {
    state.ackPending = true;
    renderAs(alice);
    expect(ackButton().disabled).toBe(true);
    expect(ackButton().textContent).toBe('Acknowledging…');
  });

  it('is not shown once the incident is acknowledged, and shows status badges', () => {
    state.incident.status = 'acknowledged';
    renderAs(alice);
    expect(screen.queryByRole('button', { name: /Acknowl/ })).toBeNull();
    expect(screen.getByText('acknowledged')).toBeTruthy();
    expect(screen.getByText('critical')).toBeTruthy();
  });
});

describe('Incident detail: background refresh failure (Code0 PR review #1)', () => {
  it('keeps showing the incident when a poll fails after data has loaded', () => {
    state.error = new Error('Cannot reach the server');
    renderAs(alice);
    expect(screen.getByText('Payment gateway timeouts')).toBeTruthy();
    expect(screen.queryByText('Cannot reach the server')).toBeNull();
  });
});
