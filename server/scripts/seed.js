// Resets the database to a demo state: 1 admin, 7 responders in two teams, 5 services, 2 escalation
// policies, 12-hour rotating shifts, one API key per service, and a week of incident history.
// The history is replayed through the app's own services (ingest, escalation worker, acknowledge,
// resolve, post-mortem) with the clock set to the past, so timelines and metrics are real.
// Usage: npm run seed   (WIPES every collection in the database in MONGODB_URI)
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const env = require('../src/config/env');
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const EscalationPolicy = require('../src/models/EscalationPolicy');
const Shift = require('../src/models/Shift');
const serviceService = require('../src/services/serviceService');
const Incident = require('../src/models/Incident');
const clock = require('../src/utils/clock');
const alertService = require('../src/services/alertService');
const incidentService = require('../src/services/incidentService');
const escalationService = require('../src/services/escalationService');
const postmortemService = require('../src/services/postmortemService');

// Never hardcode the demo password: this script seeds whatever database MONGODB_URI points at,
// which may be the live demo (Code0 security review, finding 1).
const DEMO_PASSWORD = process.env.SEED_PASSWORD;
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) {
  console.error('Set SEED_PASSWORD (8+ characters) in server/.env before seeding.');
  process.exit(1);
}
const KEYS_FILE = path.join(__dirname, '.demo-keys.json');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

async function seed() {
  await mongoose.connect(env.MONGODB_URI);
  console.log(`Wiping database "${mongoose.connection.name}"...`);
  await mongoose.connection.dropDatabase();
  // dropDatabase also drops every index, including the unique partial index that makes alert
  // dedup race-safe (bug #12). Load every model so syncIndexes rebuilds all of them, not just
  // the ones this script uses.
  for (const f of require('fs').readdirSync(`${__dirname}/../src/models`))
    require(`../src/models/${f}`);
  await mongoose.connection.syncIndexes();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const people = await User.create(
    [
      ['Admin', 'admin@quell.dev', 'admin'],
      ['Alice Rao', 'alice@quell.dev', 'responder'],
      ['Bob Singh', 'bob@quell.dev', 'responder'],
      ['Carol Das', 'carol@quell.dev', 'responder'],
      ['Dev Patel', 'dev@quell.dev', 'responder'],
      ['Esha Iyer', 'esha@quell.dev', 'responder'],
      ['Farhan Ali', 'farhan@quell.dev', 'responder'],
      ['Grace Thomas', 'grace@quell.dev', 'responder'],
    ].map(([name, email, role]) => ({ name, email, role, passwordHash })),
    { ordered: true },
  );
  const [admin, alice, bob, carol, dev, esha, farhan, grace] = people;

  const [payments, platform] = await EscalationPolicy.create(
    [
      {
        name: 'Payments team (Alice → Bob → Admin)',
        steps: [
          { user: alice.id, waitMinutes: 5 },
          { user: bob.id, waitMinutes: 10 },
          { user: admin.id, waitMinutes: 15 },
        ],
        repeatCount: 1,
      },
      {
        name: 'Platform team (Dev → Esha → Admin)',
        steps: [
          { user: dev.id, waitMinutes: 5 },
          { user: esha.id, waitMinutes: 10 },
          { user: admin.id, waitMinutes: 15 },
        ],
        repeatCount: 0,
      },
    ],
    { ordered: true },
  );

  const services = await Service.create(
    [
      ['payments-api', 'Card and UPI payment processing', payments],
      ['checkout-web', 'Customer checkout frontend', payments],
      ['auth-service', 'Login and session tokens', payments],
      ['search-api', 'Product search and autocomplete', platform],
      ['notifications-worker', 'Order emails and SMS queue', platform],
    ].map(([name, description, policy]) => ({ name, description, escalationPolicy: policy.id })),
    { ordered: true },
  );

  // 12-hour shifts from 8 days ago (so the history has an on-call person) for 38 days.
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setTime(start.getTime() - 8 * 24 * HOUR);
  const teams = [
    [alice, bob, carol],
    [dev, esha, farhan, grace],
  ];
  const shifts = [];
  services.forEach((service, s) => {
    const team = s < 3 ? teams[0] : teams[1];
    for (let i = 0; i < 76; i++) {
      const startsAt = new Date(start.getTime() + i * 12 * HOUR);
      shifts.push({
        service: service.id,
        user: team[(i + s) % team.length].id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 12 * HOUR),
      });
    }
  });
  await Shift.insertMany(shifts);

  const history = await seedHistory(services, people);

  const keys = {};
  for (const service of services) {
    keys[service.name] = (await serviceService.createApiKey(service.id, { name: 'simulator' })).key;
  }
  fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));

  console.log(
    `Seeded ${people.length} users, ${services.length} services, 2 policies, ${shifts.length} shifts, ` +
      `${history.incidents} past incidents from ${history.alerts} alerts.`,
  );
  console.log(`Logins (password from SEED_PASSWORD): ${people.map((p) => p.email).join(', ')}`);
  console.log(`API keys saved to ${path.relative(process.cwd(), KEYS_FILE)} (git-ignored).`);
  await mongoose.disconnect();
}

// What each service tends to break with: [title, severity, rootCause].
const CATALOG = {
  'payments-api': [
    [
      'Payment gateway timeout rate above 20%',
      'critical',
      'Gateway connection pool exhausted during a traffic spike',
    ],
    ['UPI callback queue backing up', 'high', 'A slow consumer after a deploy; rolled back'],
    ['Refund job failing for 5% of orders', 'medium', 'Expired credentials for the refunds API'],
  ],
  'checkout-web': [
    ['p95 latency above 2s', 'high', 'An unindexed coupon lookup added in the last release'],
    ['JavaScript error rate above 3%', 'medium', 'A third-party script changed its API'],
  ],
  'auth-service': [
    ['Login error rate above 5%', 'medium', 'Token signing key rotated without a grace period'],
    ['OTP SMS delivery below 90%', 'high', 'SMS provider outage in one region'],
  ],
  'search-api': [
    ['Search p99 above 1.5s', 'high', 'Index rebuild running during peak hours'],
    ['Zero-result rate above 15%', 'low', 'Synonym file missing after a config change'],
  ],
  'notifications-worker': [
    ['Email queue older than 10 minutes', 'medium', 'Worker crash loop on a malformed template'],
    [
      'SMS sends failing for 8% of orders',
      'high',
      'Provider rate limit hit by a marketing campaign',
    ],
  ],
};

/**
 * Replays 7 days of incidents through the real services by moving the app clock. Deterministic,
 * so the demo looks the same every time it is seeded.
 */
async function seedHistory(services, people) {
  const realNow = clock.now;
  let seed = 7;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed >>> 16) % n; // high bits: an LCG's low bits cycle
  };
  const byId = new Map(people.map((p) => [p.id, p]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  let incidents = 0;
  let alerts = 0;

  try {
    for (let day = 7; day >= 1; day--) {
      const perDay = 2 + rand(3);
      for (let k = 0; k < perDay; k++) {
        const service = services[rand(services.length)];
        const [title, severity, rootCause] =
          CATALOG[service.name][rand(CATALOG[service.name].length)];
        const t0 = today.getTime() - day * 24 * HOUR + (1 + rand(22)) * HOUR + rand(60) * MIN;
        const burst = 3 + rand(35);
        const at = (ms) => (clock.now = () => new Date(ms));

        let incidentId;
        for (let a = 0; a < burst; a++) {
          at(t0 + a * 20 * 1000);
          const { incident } = await alertService.ingest({
            serviceId: service.id,
            title,
            severity,
            source: rand(2) ? 'datadog' : 'grafana',
            details: { host: `${service.name}-${rand(4)}` },
          });
          incidentId = incident.id;
        }
        // createdAt comes from Mongoose timestamps (real time); back-date it to match the history.
        await Incident.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(incidentId) },
          { $set: { createdAt: new Date(t0), updatedAt: new Date(t0) } },
        );
        alerts += burst;
        incidents += 1;

        // About a third are missed at first and escalate once before anyone responds.
        let ackAt = t0 + (1 + rand(4)) * MIN;
        if (rand(3) === 0) {
          const due = (await Incident.findById(incidentId)).nextEscalationAt;
          if (due) {
            at(due.getTime());
            await escalationService.runDue(clock.now());
            ackAt = due.getTime() + (1 + rand(6)) * MIN;
          }
        }
        const holder =
          byId.get(String((await Incident.findById(incidentId)).assignee)) ?? people[0];
        at(ackAt);
        await incidentService.acknowledge(incidentId, holder);
        at(ackAt + (3 + rand(10)) * MIN);
        await incidentService.addNote(
          incidentId,
          holder,
          `Investigating: ${rootCause.toLowerCase()}.`,
        );
        at(ackAt + (20 + rand(150)) * MIN);
        await incidentService.resolve(incidentId, holder);
        if (rand(2))
          await postmortemService.update(incidentId, {
            rootCause,
            actionItems: '- Add an alert on the leading indicator\n- Add a regression test',
          });
      }
    }
  } finally {
    clock.now = realNow;
  }
  return { incidents, alerts };
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});
