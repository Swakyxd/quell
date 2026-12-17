import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext';

const link = ({ isActive }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-slate-800 text-white' : 'text-slate-300 hover:text-white'}`;

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="bg-slate-900">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
          <span className="mr-4 flex items-center gap-2 text-lg font-bold text-white">
            <span aria-hidden className="h-3 w-3 rounded-full bg-red-500" /> Quell
          </span>
          <NavLink to="/" end className={link}>
            Dashboard
          </NavLink>
          <NavLink to="/incidents" className={link}>
            Incidents
          </NavLink>
          {isAdmin && (
            <NavLink to="/services" className={link}>
              Services
            </NavLink>
          )}
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-300">
            <span>
              {user.name} <span className="text-slate-500">· {user.role}</span>
            </span>
            <button
              onClick={logout}
              className="rounded-md border border-slate-700 px-3 py-1.5 hover:bg-slate-800"
            >
              Log out
            </button>
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
