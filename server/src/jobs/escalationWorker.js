const { runDue } = require('../services/escalationService');

const INTERVAL_MS = 30 * 1000;

/** Run escalation checks every 30 s. Skips a tick if the previous one is still running. */
function startEscalationWorker() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await runDue();
      if (n) console.log(`[worker] escalated ${n} incident(s)`);
    } catch (err) {
      console.error('[worker] escalation tick failed:', err);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, INTERVAL_MS);
  tick();
  console.log('[worker] escalation worker started (every 30 s)');
  return () => clearInterval(timer);
}

module.exports = { startEscalationWorker };
