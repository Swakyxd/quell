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

module.exports = { summary };
