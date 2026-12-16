// Fires a burst of 50 alerts at the API, the way a real outage floods a monitoring system.
// Expect 3 incidents (one per distinct problem), not 50.
// Usage: npm run simulate              (local API, keys from scripts/.demo-keys.json, written by seed)
//        API_URL=https://... npm run simulate
const fs = require('fs');
const path = require('path');

const API_URL = process.env.API_URL || 'http://localhost:4000';
const keys = JSON.parse(fs.readFileSync(path.join(__dirname, '.demo-keys.json'), 'utf8'));

const problems = [
  {
    service: 'payments-api',
    count: 25,
    alert: { title: 'Payment gateway timeout rate above 20%', severity: 'critical' },
  },
  {
    service: 'checkout-web',
    count: 15,
    alert: { title: 'p95 latency above 2s', severity: 'high' },
  },
  {
    service: 'auth-service',
    count: 10,
    alert: { title: 'Login error rate above 5%', severity: 'medium' },
  },
];

async function send(service, alert, i) {
  const res = await fetch(`${API_URL}/api/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': keys[service] },
    body: JSON.stringify({
      ...alert,
      source: 'simulator',
      details: { host: `${service}-${i % 3}`, attempt: i },
    }),
  });
  return res.status;
}

async function main() {
  const jobs = problems.flatMap(({ service, count, alert }) =>
    Array.from({ length: count }, (_, i) => send(service, alert, i)),
  );
  const statuses = await Promise.all(jobs);
  const tally = statuses.reduce((t, s) => ({ ...t, [s]: (t[s] || 0) + 1 }), {});
  console.log(`Sent ${statuses.length} alerts to ${API_URL}`);
  console.log(`  201 (new incident):     ${tally[201] || 0}`);
  console.log(`  202 (grouped):          ${tally[202] || 0}`);
  const errors = Object.entries(tally).filter(([s]) => s >= 400);
  if (errors.length) console.log(`  errors: ${JSON.stringify(Object.fromEntries(errors))}`);
}

main().catch((err) => {
  console.error('Simulation failed:', err.message);
  process.exit(1);
});
