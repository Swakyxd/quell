import { NavLink, Outlet } from 'react-router';
import Logo from './Logo';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { useOncall, useServices } from '../api/hooks';

const link = ({ isActive }) =>
  `rounded-sm px-3 py-2 text-sm font-medium ${isActive ? 'bg-slate-800 text-white' : 'text-slate-300 hover:text-white'}`;

function Holder({ service }) {
  const { data } = useOncall(service._id);
  return (
    <li className="py-2">
      <span className="block truncate text-xs text-slate-400">{service.name}</span>
      {data?.user ? (
        <span className="block truncate text-sm text-white">{data.user.name}</span>
      ) : data ? (
        <span className="block text-sm text-yellow-400">Nobody on call</span>
      ) : (
        <span className="block text-sm text-slate-500">…</span>
      )}
    </li>
  );
}

/**
 * The duty rail: in an on-call tool, who holds the pager is the one thing worth seeing from
 * every page, so it lives beside the work instead of on the dashboard alone.
 */
function DutyRoster() {
  const { data } = useServices();
  if (!data?.length) return null;
  return (
    <section className="hidden border-t border-slate-700 pt-4 lg:block" aria-label="On call now">
      <h2 className="text-sm font-semibold text-white">On call now</h2>
      <ul className="mt-1">
        {data.map((s) => (
          <Holder key={s._id} service={s} />
        ))}
      </ul>
    </section>
  );
}

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="keep-ink bg-slate-900 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3 lg:h-full lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-6 lg:px-5 lg:py-6">
          <span className="mr-4 lg:mr-0 lg:px-3">
            <Logo />
          </span>
          <nav className="flex flex-wrap gap-1 lg:flex-col">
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
          </nav>
          <DutyRoster />
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-300 lg:mt-auto lg:ml-0 lg:flex-col lg:items-stretch lg:border-t lg:border-slate-700 lg:pt-4">
            <span className="lg:px-1">
              <span className="text-white">{user.name}</span>
              <span className="block text-xs text-slate-400 capitalize">{user.role}</span>
            </span>
            <ThemeToggle />
            <button
              onClick={logout}
              className="rounded-md border border-slate-700 px-3 py-1.5 hover:bg-slate-800"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-8 lg:px-10">
        <Outlet />
      </main>
    </div>
  );
}
