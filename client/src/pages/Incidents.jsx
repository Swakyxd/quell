import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useIncidents, useServices } from '../api/hooks';
import { SEVERITY_EDGE, SeverityBadge, StatusBadge } from '../components/Badges';
import { Empty, ErrorState, Loading } from '../components/States';
import { Button, selectClass } from '../components/ui';
import { timeAgo } from '../utils/format';

const FILTERS = ['status', 'severity', 'service', 'assignee', 'q'];

export default function Incidents() {
  // Filters live in the URL, so a filtered view can be bookmarked or shared.
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page') || 1);
  const { data, isLoading, error, refetch, isFetching, isPlaceholderData } = useIncidents({
    ...filters,
    page,
    limit: 20,
  });
  const services = useServices();
  const [search, setSearch] = useState(filters.q);
  const searchTimer = useRef();

  // Build on the live URL, not this render's copy: the search box updates 300 ms later, and React
  // Router's functional setParams still hands over the params from the render that set the timer.
  const update = (changes) =>
    setParams(() => {
      const next = new URLSearchParams(window.location.search);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes)) next.delete('page');
      return next;
    });

  const select = (key, options) => (
    <select
      className={selectClass}
      value={filters[key]}
      onChange={(e) => update({ [key]: e.target.value })}
    >
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Incidents</h1>
        {error && data ? (
          <span className="text-xs text-amber-600">Couldn't refresh, showing last data</span>
        ) : (
          isFetching && !isLoading && <span className="text-xs text-slate-400">Refreshing…</span>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search incidents"
          placeholder="Search titles"
          className={`${selectClass} w-full sm:w-56`}
          value={search}
          onChange={(e) => {
            const value = e.target.value;
            setSearch(value);
            // wait for a pause in typing before filtering (and updating the URL)
            clearTimeout(searchTimer.current);
            searchTimer.current = setTimeout(() => update({ q: value.trim() }), 300);
          }}
        />
        {select('status', [
          ['', 'All statuses'],
          ['open', 'Open'],
          ['triggered', 'Triggered'],
          ['acknowledged', 'Acknowledged'],
          ['resolved', 'Resolved'],
        ])}
        {select('severity', [
          ['', 'All severities'],
          ['critical', 'Critical'],
          ['high', 'High'],
          ['medium', 'Medium'],
          ['low', 'Low'],
        ])}
        {select('service', [
          ['', 'All services'],
          ...(services.data ?? []).map((s) => [s._id, s.name]),
        ])}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.assignee === 'me'}
            onChange={(e) => update({ assignee: e.target.checked ? 'me' : '' })}
          />
          Assigned to me
        </label>
      </div>

      {isLoading ? (
        <Loading />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : data.data.length === 0 ? (
        <Empty title="No incidents match">Try clearing a filter, or run the alert simulator.</Empty>
      ) : (
        <>
          {/* While a new filter loads, the previous results stay visible but dimmed, so they are never mistaken for the filtered list. */}
          <div
            className={`overflow-x-auto rounded-sm bg-white ring-1 ring-slate-300 transition-opacity ${isPlaceholderData ? 'opacity-40' : ''}`}
          >
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Incident</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3 text-right">Alerts</th>
                  <th className="px-4 py-3 text-right">Opened</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.data.map((i) => (
                  <tr key={i._id} className="hover:bg-slate-50">
                    <td className={`border-l-4 px-4 py-3 ${SEVERITY_EDGE[i.severity]}`}>
                      <SeverityBadge severity={i.severity} />
                    </td>
                    <td className="px-4 py-3 font-medium">
                      <Link to={`/incidents/${i._id}`} className="hover:text-indigo-600">
                        {i.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={i.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{i.service?.name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {i.assignee?.name ?? <span className="text-amber-600">Unassigned</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{i.alertCount}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{timeAgo(i.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>
              Page {data.meta.page} of {data.meta.pages} · {data.meta.total} incidents
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => update({ page: page - 1 })}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={page >= data.meta.pages}
                onClick={() => update({ page: page + 1 })}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
