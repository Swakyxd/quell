import { useState } from 'react';

const KEY = 'quell:theme';
const prefersDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;

/** Stored choice wins; with none, follow the operating system. */
export function applyStoredTheme() {
  const stored = localStorage.getItem(KEY);
  const dark = stored ? stored === 'dark' : prefersDark();
  document.documentElement.classList.toggle('dark', dark);
  return dark;
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark;
    localStorage.setItem(KEY, next ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', next);
    setDark(next);
  };
  return (
    <button
      onClick={toggle}
      aria-pressed={dark}
      className="rounded-md border border-slate-700 px-3 py-1.5 hover:bg-slate-800"
    >
      {dark ? 'Light mode' : 'Dark mode'}
    </button>
  );
}
