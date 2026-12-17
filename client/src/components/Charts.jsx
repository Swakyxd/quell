// Two small bar charts for the dashboard, drawn with plain elements (no chart library, CSP-safe).
const SEVERITY_ORDER = [
  ['critical', 'bg-red-600'],
  ['high', 'bg-orange-500'],
  ['medium', 'bg-yellow-400'],
  ['low', 'bg-slate-400'],
];

const dayLabel = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });

function Bars({ days, label, render }) {
  return (
    <div role="img" aria-label={label} className="flex h-44 items-end gap-2">
      {days.map((d) => (
        <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col justify-end">
          {render(d)}
          <span className="mt-2 truncate text-center text-xs text-slate-500">
            {dayLabel(d.date)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function IncidentsPerDay({ days }) {
  const max = Math.max(1, ...days.map((d) => d.incidents));
  return (
    <>
      <Bars
        days={days}
        label={`Incidents per day: ${days.map((d) => `${dayLabel(d.date)} ${d.incidents}`).join(', ')}`}
        render={(d) => (
          <>
            <span className="mb-1 text-center text-xs font-semibold">{d.incidents || ''}</span>
            <div
              className="flex flex-col-reverse"
              style={{ height: `${(d.incidents / max) * 80}%` }}
              title={`${d.incidents} incidents from ${d.alerts} alerts`}
            >
              {SEVERITY_ORDER.map(([sev, fill]) =>
                d[sev] ? <div key={sev} className={fill} style={{ flexGrow: d[sev] }} /> : null,
              )}
            </div>
          </>
        )}
      />
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {SEVERITY_ORDER.map(([sev, fill]) => (
          <span key={sev} className="inline-flex items-center gap-1.5 capitalize">
            <span aria-hidden className={`h-2.5 w-2.5 ${fill}`} />
            {sev}
          </span>
        ))}
      </p>
    </>
  );
}

export function AckTimePerDay({ days }) {
  const max = Math.max(1, ...days.map((d) => d.mttaMinutes ?? 0));
  return (
    <Bars
      days={days}
      label={`Mean time to acknowledge per day: ${days.map((d) => `${dayLabel(d.date)} ${d.mttaMinutes ?? 'none'} min`).join(', ')}`}
      render={(d) => (
        <>
          <span className="mb-1 text-center text-xs font-semibold">
            {d.mttaMinutes == null ? '—' : `${d.mttaMinutes}m`}
          </span>
          <div
            className="bg-slate-900"
            style={{ height: `${((d.mttaMinutes ?? 0) / max) * 80}%` }}
          />
        </>
      )}
    />
  );
}
