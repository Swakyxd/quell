import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemeToggle, { applyStoredTheme } from '../components/ThemeToggle';

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

describe('dark mode', () => {
  it('a stored choice wins over the system setting', () => {
    localStorage.setItem('quell:theme', 'dark');
    expect(applyStoredTheme()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('the toggle flips the page and remembers the choice', async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole('button', { name: 'Dark mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('quell:theme')).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Light mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
