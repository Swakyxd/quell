// Every page shows one of these instead of a blank screen while loading, on error, or when empty.
export const Loading = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
    {label}
  </div>
);

export const ErrorState = ({ error, onRetry }) => (
  <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
    <p className="text-sm font-medium text-red-800">{error?.message || 'Something went wrong'}</p>
    {onRetry && (
      <button onClick={onRetry} className="mt-3 text-sm font-medium text-red-700 underline">
        Try again
      </button>
    )}
  </div>
);

export const Empty = ({ title, children }) => (
  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
    <p className="font-medium text-slate-700">{title}</p>
    {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
  </div>
);
