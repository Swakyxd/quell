import { Link } from 'react-router';
import { useIncidents, useMetrics, useOncall, useServices } from '../api/hooks';
import { Card } from '../components/ui';
import { SEVERITY_EDGE, SeverityBadge, StatusBadge } from '../components/Badges';
import { Empty, ErrorState, Loading } from '../components/States';
import { formatMinutes, timeAgo } from '../utils/format';

const Stat = ({ label, value, hint }) => (
  <div className="rounded-sm bg-white p-5 ring-1 ring-slate-300">
    <p className="text-sm text-slate-500">{label}</p>
    <p className="mt-1 text-3xl font-semibold tracking-tight">{value}</p>
    {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
  </div>
);

function OncallRow({ service }) {
  const { data, isLoading, error } = useOncall(service._id);
  return (
    <li className="flex items-center justify-between py-2 text-sm">
      <span className="font-medium">{service.name}</span>
      {isLoading ? (
        <span className="text-slate-400">…</span>
      ) : error && !data ? (
        <span className="text-slate-400">Couldn't load</span>
      ) : data?.user ? (
        <span>
          {data.user.name} <span className="text-xs text-slate-400">({data.source})</span>
        </span>
      ) : (
        <span className="font-medium text-amber-600">⚠ Nobody on call</span>
      )}
    </li>
  );
}

export default function Dashboard() {
  const metrics = useMetrics();
  const services = useServices();
  const open = useIncidents({ status: 'open', limit: 5 });

  if (metrics.isLoading) return <Loading />;
  if (metrics.error && !metrics.data)
    return <ErrorState error={metrics.error} onRetry={metrics.refetch} />;
  const m = metrics.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-slate-500">Last 7 days</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Open incidents"
          value={m.openIncidents}
          hint={`${m.incidents} incidents in total`}
        />
        <Stat label="MTTA" value={formatMinutes(m.mttaMinutes)} hint="Mean time to acknowledge" />
        <Stat label="MTTR" value={formatMinutes(m.mttrMinutes)} hint="Mean time to resolve" />
        <Stat
          label="Alerts collapsed"
          value={m.noiseReduction == null ? '—' : `${m.noiseReduction}%`}
          hint={`${m.alerts} alerts → ${m.incidents} incidents`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          title="Open incidents"
          className="lg:col-span-2"
          action={
            <Link to="/incidents?status=open" className="text-sm font-medium text-indigo-600">
              View all
            </Link>
          }
        >
          {open.isLoading ? (
            <Loading />
          ) : open.error && !open.data ? (
            <ErrorState error={open.error} />
          ) : open.data.data.length === 0 ? (
            <Empty title="All quiet">No open incidents right now.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {open.data.data.map((i) => (
                <li key={i._id}>
                  <Link
                    to={`/incidents/${i._id}`}
                    className={`flex items-center gap-3 border-l-4 py-3 pl-3 hover:bg-slate-50 ${SEVERITY_EDGE[i.severity]}`}
                  >
                    <SeverityBadge severity={i.severity} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.title}</span>
                    <StatusBadge status={i.status} />
                    <span className="hidden w-24 text-right text-xs text-slate-400 sm:block">
                      {timeAgo(i.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="On call now">
          {services.isLoading ? (
            <Loading />
          ) : services.error && !services.data ? (
            <ErrorState error={services.error} />
          ) : services.data.length === 0 ? (
            <Empty title="No services yet" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {services.data.map((s) => (
                <OncallRow key={s._id} service={s} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
