import { useEffect, useState } from 'react';

/** Live "escalates in 3:42" countdown, ticking every second. */
export default function Countdown({ to }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(to) - now;
  if (ms <= 0) return <span className="font-medium text-orange-600">Escalating now…</span>;
  const s = Math.floor(ms / 1000);
  return (
    <span className="font-medium tabular-nums text-orange-600">
      Escalates in {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}
