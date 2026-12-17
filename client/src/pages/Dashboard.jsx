import { Link } from 'react-router';
import { useDailyMetrics, useIncidents, useMetrics, useOncall, useServices } from '../api/hooks';
import { AckTimePerDay, IncidentsPerDay } from '../components/Charts';
import { Card } from '../components/ui';
import { SEVERITY_EDGE, SeverityBadge } from '../components/Badges';
import Countdown from '../components/Countdown';
import { Empty, ErrorState, Loading } from '../components/States';
import { formatMinutes } from '../utils/format';

const MAX_TICKS = 240;

/**
 * The product in one picture: one thin tick per alert received, funnelling into one block per
 * incident. Drawn from the real counts, so a noisy week looks noisy.
 */
function NoiseStrip({ alerts, incidents }) {
  const ticks = Math.min(alerts, MAX_TICKS);
  return (
    <div
      role="img"
      aria-label={`${alerts} alerts grouped into ${incidents} incidents`}
      className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3"
    >
      <div className="flex max-w-full flex-wrap gap-[3px]">
        {Array.from({ length: ticks }, (_, i) => (
          <span key={i} className="h-7 w-[3px] bg-slate-300" />
        ))}
        {alerts > MAX_TICKS && (
          <span className="self-center pl-1 text-xs text-slate-500">+{alerts - MAX_TICKS}</span>
        )}
      </div>
      <span aria-hidden className="h-px w-10 bg-slate-900" />
      <div className="flex max-w-full flex-wrap gap-1.5">
        {Array.from({ length: Math.min(incidents, 40) }, (_, i) => (
          <span key={i} className="h-7 w-7 bg-slate-900" />
        ))}
      </div>
    </div>
  );
}

const Figure = ({ label, value, hint }) => (
  <div className="min-w-0 border-slate-300 py-1 sm:border-l sm:pl-5 sm:first:border-l-0 sm:first:pl-0">
    <dt className="text-sm text-slate-500">{label}</dt>
    <dd className="mt-0.5 text-2xl font-bold">{value}</dd>
    <dd className="text-xs text-slate-500">{hint}</dd>
  </div>
);

function OncallRow({ service }) {
  const { data, isLoading, error } = useOncall(service._id);
  return (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm">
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
  const daily = useDailyMetrics();

  if (metrics.isLoading) return <Loading />;
  if (metrics.error && !metrics.data)
    return <ErrorState error={metrics.error} onRetry={metrics.refetch} />;
  const m = metrics.data;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm text-slate-500">Last 7 days</p>
        <h1 className="mt-1 max-w-3xl text-3xl font-bold leading-tight text-slate-900 sm:text-4xl">
          {m.alerts === 0
            ? 'No alerts in the last 7 days.'
            : `${plural(m.alerts, 'alert')} became ${plural(m.incidents, 'incident')}.`}
        </h1>
        {m.alerts > 0 && <NoiseStrip alerts={m.alerts} incidents={m.incidents} />}

        <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure
            label="Open incidents"
            value={m.openIncidents}
            hint={`of ${plural(m.incidents, 'incident')}`}
          />
          <Figure
            label="MTTA"
            value={formatMinutes(m.mttaMinutes)}
            hint="Mean time to acknowledge"
          />
          <Figure label="MTTR" value={formatMinutes(m.mttrMinutes)} hint="Mean time to resolve" />
          <Figure
            label="Alerts collapsed"
            value={m.noiseReduction == null ? '—' : `${m.noiseReduction}%`}
            hint="Duplicates grouped, not paged"
          />
        </dl>
      </section>

      {daily.data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Incidents per day">
            <IncidentsPerDay days={daily.data} />
          </Card>
          <Card title="Time to acknowledge per day">
            <AckTimePerDay days={daily.data} />
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          title="Open incidents"
          className="lg:col-span-2"
          action={
            <Link to="/incidents?status=open" className="text-sm font-semibold underline">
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
            <ul className="divide-y divide-slate-200">
              {open.data.data.map((i) => (
                <li key={i._id}>
                  <Link
                    to={`/incidents/${i._id}`}
                    className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-l-4 py-3 pl-3 hover:bg-slate-50 ${SEVERITY_EDGE[i.severity]}`}
                  >
                    <span className="min-w-0 truncate font-semibold">{i.title}</span>
                    <span className="text-right text-sm">
                      {i.status === 'acknowledged' ? (
                        <span className="font-medium text-emerald-700">Acknowledged</span>
                      ) : i.nextEscalationAt ? (
                        <Countdown to={i.nextEscalationAt} />
                      ) : (
                        <span className="text-slate-500">No escalation</span>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-3 text-sm text-slate-500">
                      <SeverityBadge severity={i.severity} />
                      <span className="truncate">{i.service?.name}</span>
                    </span>
                    <span className="text-right text-sm text-slate-600">
                      {i.assignee?.name ?? <span className="text-amber-600">Unassigned</span>}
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
            <ul className="divide-y divide-slate-200">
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
