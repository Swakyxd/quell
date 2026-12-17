// End-to-end check of the whole workflow in a real Chrome (playwright-core drives the Chrome you
// already have installed; no browser download). Prerequisites: `npm run seed` in server/, then the
// API (`npm run dev` in server/) and the client (`npm run dev` in client/) running.
// Usage: E2E_PASSWORD=<SEED_PASSWORD> npm run e2e        Writes screenshots to client/e2e/shots/. NOTE: changes data (acks, resolves,
// creates a key and a user), so re-seed afterwards for a clean demo.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const BASE = process.env.E2E_URL || 'http://localhost:5173';
// The seeded admin's password (= SEED_PASSWORD). Usage: E2E_PASSWORD=... npm run e2e
const ADMIN_PASSWORD = process.env.E2E_PASSWORD;
if (!ADMIN_PASSWORD) throw new Error('Set E2E_PASSWORD to the seeded admin password');
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const results = [];
const KEY_NAME = `e2e-key-${Date.now()}`;
const problems = [];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
// Only unexpected failures count. The script provokes 4xx responses on purpose (wrong password,
// short password, revoked key), and the browser logs each as "Failed to load resource".
page.on(
  'console',
  (m) =>
    m.type() === 'error' &&
    !m.text().startsWith('Failed to load resource') &&
    problems.push(`console: ${m.text()}`),
);
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on(
  'response',
  (r) =>
    r.status() >= 500 &&
    problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`),
);
page.on('dialog', (d) => d.accept());

async function step(name, fn) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`);
    await page
      .screenshot({ path: `${SHOTS}FAIL-${name.replace(/\W+/g, '-')}.png` })
      .catch(() => {});
  }
}
const shot = (n) => page.screenshot({ path: `${SHOTS}${n}.png`, fullPage: true });
const expectText = (t, timeout = 8000) =>
  page.getByText(t, { exact: false }).first().waitFor({ timeout });

// Send a burst of alerts so a freshly seeded database has open incidents to work with.
const simulate = () =>
  execSync('npm run simulate', {
    cwd: new URL('../../server/', import.meta.url).pathname,
    stdio: 'ignore',
  });
simulate();

await step('1a login: empty submit shows field errors', async () => {
  await page.goto(`${BASE}/login`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expectText('Enter a valid email');
  await expectText('Password is required');
  await shot('01-login-validation');
});
await step('1b login: wrong password shows API error', async () => {
  await page.getByLabel('Email').fill('admin@quell.dev');
  await page.getByLabel('Password').fill('wrongpass');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expectText('Email or password is incorrect');
});
await step('1c login: admin signs in, lands on dashboard', async () => {
  await page.getByLabel('Password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`${BASE}/`);
  await expectText('MTTA');
});
await step('2 dashboard: stat cards, open incidents, on-call per service', async () => {
  for (const t of ['Open incidents', 'MTTR', 'Alerts collapsed', 'On call now', 'payments-api'])
    await expectText(t);
  await page.waitForTimeout(1500);
  await shot('02-dashboard');
});
await step('3a incidents: status filter updates URL and table', async () => {
  await page.getByRole('link', { name: 'Incidents', exact: true }).click();
  await page.locator('table').waitFor();
  await page.locator('select').first().selectOption('open');
  await page.waitForURL(/status=open/);
  await page.locator('tbody tr').first().waitFor();
  await page.waitForFunction(() => !document.querySelector('.opacity-40'));
  const statuses = await page.locator('tbody tr td:nth-child(3)').allTextContents();
  if (statuses.some((t) => /resolved/i.test(t))) throw new Error(`open filter shows: ${statuses}`);
  await shot('03-incidents');
});
await step('3b incidents: "Assigned to me" filter', async () => {
  await page.getByLabel('Assigned to me').click();
  await page.waitForURL(/assignee=me/);
  await page.waitForFunction(() => document.querySelector('input[type=checkbox]').checked, null, {
    timeout: 3000,
  });
  await page.getByLabel('Assigned to me').click();
  await page.waitForURL((u) => !u.search.includes('assignee'));
});
await step('3c incidents: search filters by title, kept in the URL', async () => {
  await page.getByLabel('Search incidents').fill('latency');
  await page.waitForURL(/q=latency/);
  await page.waitForFunction(() => {
    const titles = [...document.querySelectorAll('tbody tr td:nth-child(2)')].map(
      (td) => td.textContent,
    );
    return titles.length > 0 && titles.every((t) => /latency/i.test(t));
  });
  await page.getByLabel('Search incidents').fill('');
  await page.waitForURL((u) => !u.search.includes('q='));
});
await step('4a detail: open incident shows timeline, alerts, countdown', async () => {
  await page.locator('tbody tr a').first().click();
  await page.waitForURL(/\/incidents\/[a-f0-9]{24}$/);
  await expectText('Timeline');
  await expectText('Grouped alerts');
  await expectText('Incident triggered');
  await page
    .getByText(/Escalates in|Escalating now|Not scheduled/)
    .first()
    .waitFor();
  await shot('04-incident-detail');
});
await step('4b detail: add a note appears on the timeline', async () => {
  await page.getByPlaceholder(/Add a note/).fill('E2E: restarted the payment worker');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expectText('E2E: restarted the payment worker');
});
await step('4c escalate now: hands it to the next person, logged on the timeline', async () => {
  await page.getByRole('button', { name: 'Escalate now' }).click();
  await expectText('Escalated to the next person');
  await expectText('Escalated by hand to');
});
await step('4d reassign: hand the incident to someone else', async () => {
  await page.getByLabel('Hand to').selectOption({ label: 'Grace Thomas' });
  await page.getByRole('button', { name: 'Reassign', exact: true }).click();
  await expectText('Reassigned to Grace Thomas');
  await expectText('Reassigned to Grace Thomas by Admin');
});
await step('5a acknowledge: toast, status changes, button gone', async () => {
  await page.getByRole('button', { name: 'Acknowledge' }).click();
  await expectText('Incident acknowledged');
  await page.getByRole('button', { name: 'Acknowledge' }).waitFor({ state: 'detached' });
});
await step('5b resolve: toast and Post-mortem button', async () => {
  await page.getByRole('button', { name: 'Resolve' }).click();
  await expectText('post-mortem drafted');
  await page.getByRole('button', { name: 'Post-mortem' }).waitFor();
  await shot('05-incident-resolved');
});
await step('6 post-mortem: edit root cause, save, survives reload', async () => {
  await page.getByRole('button', { name: 'Post-mortem' }).click();
  await page.waitForURL(/postmortem$/);
  await expectText('Summary');
  await page
    .getByPlaceholder('What actually went wrong?')
    .fill('E2E root cause: connection pool exhausted');
  await page.getByRole('button', { name: 'Save post-mortem' }).click();
  await expectText('Post-mortem saved');
  await page.reload();
  await page.getByPlaceholder('What actually went wrong?').waitFor();
  const v = await page.getByPlaceholder('What actually went wrong?').inputValue();
  if (!v.includes('connection pool')) throw new Error(`after reload root cause was "${v}"`);
  await shot('06-postmortem');
});
let newKey;
await step('7a services: create API key shows it once', async () => {
  await page.getByRole('link', { name: 'Services' }).click();
  await expectText('Services & API keys');
  await page.getByPlaceholder(/Key name/).fill(KEY_NAME);
  await page.getByRole('button', { name: 'Create key' }).click();
  await expectText('Copy your API key now');
  newKey = (await page.locator('[role=dialog] code').textContent()).trim();
  if (!newKey.startsWith('qk_')) throw new Error(`unexpected key "${newKey}"`);
  await shot('07-api-key-once');
  await page.getByRole('button', { name: "I've saved it" }).click();
});
await step('7b the new key really works for alert ingestion', async () => {
  const r = await fetch(`${BASE}/api/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': newKey },
    body: JSON.stringify({ title: 'E2E key check', severity: 'low' }),
  });
  if (![201, 202].includes(r.status)) throw new Error(`status ${r.status}`);
});
await step('7c revoke: key marked revoked and rejected with 401', async () => {
  const row = page.locator('li', { hasText: KEY_NAME });
  await row.getByRole('button', { name: 'Revoke' }).click();
  await expectText('Key revoked');
  await row.getByText('Revoked').waitFor();
  const r = await fetch(`${BASE}/api/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': newKey },
    body: JSON.stringify({ title: 'E2E key check', severity: 'low' }),
  });
  if (r.status !== 401) throw new Error(`revoked key got ${r.status}`);
});
await step('8a logout then register a new responder', async () => {
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.waitForURL(/\/login/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('E2E Responder');
  await page.getByLabel('Email').fill(`e2e-${Date.now()}@quell.dev`);
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expectText('At least 8 characters');
  await page.getByLabel('Password').fill('responder-pass-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(`${BASE}/`);
});
await step('8b responder: no Services link, /services redirects home', async () => {
  await expectText('responder');
  if (await page.getByRole('link', { name: 'Services' }).count())
    throw new Error('Services link visible to responder');
  await page.goto(`${BASE}/services`);
  await page.waitForURL(`${BASE}/`);
});
await step('8c responder cannot acknowledge an incident assigned to someone else', async () => {
  await page.goto(`${BASE}/incidents?status=triggered`);
  const first = page.locator('tbody tr a').first();
  if (!(await first.count())) return; // none triggered right now
  await first.click();
  const ack = page.getByRole('button', { name: 'Acknowledge' });
  await ack.waitFor();
  if (!(await ack.isDisabled()))
    throw new Error('Acknowledge enabled for a non-assignee responder');
});
await step('9 simulator burst appears on the incidents page via polling', async () => {
  await page.goto(`${BASE}/incidents`);
  await page.locator('tbody tr').first().waitFor();
  const before = await page.getByText(/, \d+ incidents/).textContent();
  simulate();
  await page.waitForFunction(
    (b) =>
      [...document.querySelectorAll('span')].some(
        (s) => /, \d+ incidents/.test(s.textContent) && s.textContent !== b,
      ),
    before,
    { timeout: 15000 },
  );
  await shot('09-after-simulator');
});
await step('10 unknown route shows 404 page', async () => {
  await page.goto(`${BASE}/nope`);
  await expectText("This page doesn't exist");
});
await step('11 mobile width: no horizontal scroll on incidents', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/`);
  await expectText('MTTA');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  await shot('11-mobile-dashboard');
  if (overflow) throw new Error('page scrolls horizontally at 390px');
});

await browser.close();
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed || problems.length ? 1 : 0;
console.log(
  problems.length
    ? `\nPROBLEMS:\n${[...new Set(problems)].join('\n')}`
    : '\nNo console errors, page errors or 5xx responses.',
);
