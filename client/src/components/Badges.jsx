const STATUS = {
  triggered: 'bg-red-50 text-red-700 ring-red-600/20',
  acknowledged: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
};

const SEVERITY = {
  critical: 'bg-red-600 text-white',
  high: 'bg-orange-500 text-white',
  medium: 'bg-yellow-400 text-yellow-950',
  low: 'bg-slate-200 text-slate-700',
};

export const StatusBadge = ({ status }) => (
  <span
    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STATUS[status]}`}
  >
    {status}
  </span>
);

export const SeverityBadge = ({ severity }) => (
  <span
    className={`inline-flex rounded px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${SEVERITY[severity]}`}
  >
    {severity}
  </span>
);
