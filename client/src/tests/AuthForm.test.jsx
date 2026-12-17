import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import AuthForm from '../pages/AuthForm';

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, login, register: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  login.mockReset();
});

const renderLogin = () =>
  render(
    <MemoryRouter>
      <AuthForm mode="login" />
    </MemoryRouter>,
  );

describe('Login form', () => {
  it('shows field errors and does not call the API when the form is invalid', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email')).toBeTruthy();
    expect(screen.getByText('Password is required')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('submits valid credentials', async () => {
    login.mockResolvedValue();
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'admin@quell.dev');
    await userEvent.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(login).toHaveBeenCalledWith({
      email: 'admin@quell.dev',
      password: 'correct-horse-battery',
    });
  });

  it("shows the API's message when login fails", async () => {
    login.mockRejectedValue(new Error('Email or password is incorrect'));
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'admin@quell.dev');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email or password is incorrect')).toBeTruthy();
  });

  it('a demo account fills in only the email and moves focus to the password', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /Alice Rao/ }));
    expect(screen.getByLabelText('Email').value).toBe('alice@quell.dev');
    expect(screen.getByLabelText('Password').value).toBe('');
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(login).not.toHaveBeenCalled();
  });
});
