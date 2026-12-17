// Resets the database to a demo state: 1 admin, 3 responders, 3 services, 1 policy,
// 12-hour rotating shifts for the next 30 days, and one API key per service.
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

// Never hardcode the demo password: this script seeds whatever database MONGODB_URI points at,
// which may be the live demo (Code0 security review, finding 1).
const DEMO_PASSWORD = process.env.SEED_PASSWORD;
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) {
  console.error('Set SEED_PASSWORD (8+ characters) in server/.env before seeding.');
  process.exit(1);
}
const KEYS_FILE = path.join(__dirname, '.demo-keys.json');
const HOUR = 60 * 60 * 1000;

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
  const [admin, alice, bob, carol] = await User.create(
    [
      ['Admin', 'admin@quell.dev', 'admin'],
      ['Alice Rao', 'alice@quell.dev', 'responder'],
      ['Bob Singh', 'bob@quell.dev', 'responder'],
      ['Carol Das', 'carol@quell.dev', 'responder'],
    ].map(([name, email, role]) => ({ name, email, role, passwordHash })),
    { ordered: true },
  );

  const policy = await EscalationPolicy.create({
    name: 'Default (Alice → Bob → Admin)',
    steps: [
      { user: alice.id, waitMinutes: 5 },
      { user: bob.id, waitMinutes: 10 },
      { user: admin.id, waitMinutes: 15 },
    ],
    repeatCount: 1,
  });

  const services = await Service.create(
    [
      { name: 'payments-api', description: 'Card and UPI payment processing' },
      { name: 'checkout-web', description: 'Customer checkout frontend' },
      { name: 'auth-service', description: 'Login and session tokens' },
    ].map((s) => ({ ...s, escalationPolicy: policy.id })),
    { ordered: true },
  );

  // 12-hour shifts from yesterday 00:00 UTC for 30 days, rotating through the responders.
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setTime(start.getTime() - 24 * HOUR);
  const rotation = [alice, bob, carol];
  const shifts = [];
  services.forEach((service, s) => {
    for (let i = 0; i < 62; i++) {
      const startsAt = new Date(start.getTime() + i * 12 * HOUR);
      shifts.push({
        service: service.id,
        user: rotation[(i + s) % rotation.length].id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 12 * HOUR),
      });
    }
  });
  await Shift.insertMany(shifts);

  const keys = {};
  for (const service of services) {
    keys[service.name] = (await serviceService.createApiKey(service.id, { name: 'simulator' })).key;
  }
  fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));

  console.log(`Seeded 4 users, ${services.length} services, 1 policy, ${shifts.length} shifts.`);
  console.log(
    `Logins (password ${DEMO_PASSWORD}): admin@quell.dev, alice@quell.dev, bob@quell.dev, carol@quell.dev`,
  );
  console.log(`API keys saved to ${path.relative(process.cwd(), KEYS_FILE)} (git-ignored).`);
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});
