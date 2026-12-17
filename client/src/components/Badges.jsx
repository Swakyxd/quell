// Severity is shown as colour (an edge bar on rows, a filled square here) plus the word, so it
// never relies on colour alone. Status is a quiet outlined tag.
const STATUS = {
  triggered: 'text-red-700 ring-red-600/40',
  acknowledged: 'text-amber-800 ring-amber-600/40',
  resolved: 'text-emerald-700 ring-emerald-600/40',
};

const SEVERITY_FILL = {
  critical: 'bg-red-600',
  high: 'bg-orange-500',
  medium: 'bg-yellow-400',
  low: 'bg-slate-400',
};

/** Left edge colour for a row or header that belongs to an incident of this severity. */
export const SEVERITY_EDGE = {
  critical: 'border-l-red-600',
  high: 'border-l-orange-500',
  medium: 'border-l-yellow-400',
  low: 'border-l-slate-300',
};

export const StatusBadge = ({ status }) => (
  <span
    className={`inline-flex rounded-sm bg-white px-1.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${STATUS[status]}`}
  >
    {status}
  </span>
);

export const SeverityBadge = ({ severity }) => (
  <span className="inline-flex items-center gap-1.5 text-xs font-bold capitalize text-slate-800">
    <span aria-hidden className={`h-2.5 w-2.5 ${SEVERITY_FILL[severity]}`} />
    {severity}
  </span>
);
