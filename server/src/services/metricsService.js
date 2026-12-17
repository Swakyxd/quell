const Incident = require('../models/Incident');
const Alert = require('../models/Alert');

/**
 * MTTA, MTTR, counts and noise reduction for incidents created in [from, to).
 * MTTA = avg(acknowledgedAt - createdAt) over acknowledged incidents.
 * MTTR = avg(resolvedAt - createdAt) over resolved incidents.
 * $avg skips nulls, so an incident that was never acknowledged doesn't drag MTTA to zero.
 */
async function summary({ from, to }) {
  const [stats] = await Incident.aggregate([
    { $match: { createdAt: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: null,
        incidents: { $sum: 1 },
        open: { $sum: { $cond: ['$isOpen', 1, 0] } },
        avgAckMs: { $avg: { $subtract: ['$acknowledgedAt', '$createdAt'] } },
        avgResolveMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } },
      },
    },
  ]);
  const alerts = await Alert.countDocuments({ receivedAt: { $gte: from, $lt: to } });
  const incidents = stats?.incidents ?? 0;

  const minutes = (ms) => (ms == null ? null : Math.round((ms / 60000) * 10) / 10);
  return {
    from,
    to,
    incidents,
    openIncidents: stats?.open ?? 0,
    alerts,
    mttaMinutes: minutes(stats?.avgAckMs),
    mttrMinutes: minutes(stats?.avgResolveMs),
    // share of alerts that did NOT become their own incident
    noiseReduction: alerts ? Math.round((1 - incidents / alerts) * 1000) / 10 : null,
  };
}

/** YYYY-MM-DD of a date in a time zone (en-CA formats dates that way). */
const dayKey = (date, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);

/**
 * One row per calendar day in [from, to), in the caller's time zone, for the dashboard charts:
 * incidents by severity, alerts received, and that day's MTTA. Days with nothing are included
 * as zeros so the chart has no gaps.
 */
async function daily({ from, to, tz }) {
  const match = { $gte: from, $lt: to };
  const [incidents, alerts] = await Promise.all([
    Incident.aggregate([
      { $match: { createdAt: match } },
      {
        $group: {
          _id: {
            day: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: tz } },
            severity: '$severity',
          },
          n: { $sum: 1 },
          ackMs: { $sum: { $ifNull: [{ $subtract: ['$acknowledgedAt', '$createdAt'] }, 0] } },
          acked: { $sum: { $cond: [{ $ifNull: ['$acknowledgedAt', false] }, 1, 0] } },
        },
      },
    ]),
    Alert.aggregate([
      { $match: { receivedAt: match } },
      {
        $group: {
          _id: { $dateToString: { date: '$receivedAt', format: '%Y-%m-%d', timezone: tz } },
          n: { $sum: 1 },
        },
      },
    ]),
  ]);

  const days = new Map();
  for (let t = from.getTime(); t < to.getTime(); t += 60 * 60 * 1000) {
    const key = dayKey(new Date(t), tz);
    if (!days.has(key))
      days.set(key, {
        date: key,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        alerts: 0,
        ackMs: 0,
        acked: 0,
      });
  }
  for (const r of incidents) {
    const d = days.get(r._id.day);
    if (!d) continue;
    d[r._id.severity] += r.n;
    d.ackMs += r.ackMs;
    d.acked += r.acked;
  }
  for (const r of alerts) if (days.has(r._id)) days.get(r._id).alerts = r.n;

  return [...days.values()].map(({ ackMs, acked, ...d }) => ({
    ...d,
    incidents: d.critical + d.high + d.medium + d.low,
    mttaMinutes: acked ? Math.round((ackMs / acked / 60000) * 10) / 10 : null,
  }));
}

module.exports = { summary, daily };
