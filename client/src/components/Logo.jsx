// Quell's mark: three thin bars (a burst of alerts) beside one solid block (the incident they
// become), the same idea as the dashboard's alert-to-incident strip. Also public/favicon.svg.
export function LogoMark({ className = 'h-7 w-7' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#1c2733" />
      <rect x="6.5" y="9" width="2" height="14" rx="1" fill="#8c99a8" />
      <rect x="10.5" y="9" width="2" height="14" rx="1" fill="#8c99a8" />
      <rect x="14.5" y="9" width="2" height="14" rx="1" fill="#8c99a8" />
      <rect x="19" y="11" width="9" height="10" rx="1.5" fill="#d62a45" />
    </svg>
  );
}

/** Mark + wordmark. `className` sets the text colour and size. */
export default function Logo({ className = 'text-lg text-white' }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <LogoMark />
      Quell
    </span>
  );
}
