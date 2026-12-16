import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import Postmortem from '../pages/Postmortem';

const pm = (title, rootCause) => ({
  summary: { title, service: 'svc', severity: 'high', durationMinutes: 5, alertCount: 1 },
  timeline: [],
  rootCause,
  impact: '',
  actionItems: '',
});
const DATA = { A: pm('Incident A', 'A: disk full'), B: pm('Incident B', 'B: bad deploy') };

vi.mock('../api/hooks', () => ({
  usePostmortem: (id) => ({ isLoading: false, data: DATA[id] }),
  useSavePostmortem: () => ({ mutate: vi.fn(), isPending: false }),
}));

afterEach(cleanup);

describe('Post-mortem page', () => {
  // Code0 PR review: React reused the editor when only :id changed, so A's typed text stayed in
  // the form on B's page, and saving would have written it onto incident B.
  it("shows the new incident's text after navigating from one post-mortem to another", async () => {
    render(
      <MemoryRouter initialEntries={['/incidents/A/postmortem']}>
        <Link to="/incidents/B/postmortem">go to B</Link>
        <Routes>
          <Route path="/incidents/:id/postmortem" element={<Postmortem />} />
        </Routes>
      </MemoryRouter>,
    );
    const rootCause = () => screen.getByPlaceholderText('What actually went wrong?');
    await userEvent.type(rootCause(), ' (edited)');
    expect(rootCause().value).toBe('A: disk full (edited)');

    await userEvent.click(screen.getByText('go to B'));
    expect(screen.getByText(/Incident B/)).toBeTruthy();
    expect(rootCause().value).toBe('B: bad deploy');
  });
});
