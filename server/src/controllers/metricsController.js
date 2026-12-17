const metrics = require('../services/metricsService');

const summary = async (req, res) => res.json({ data: await metrics.summary(req.query) });

const daily = async (req, res) => res.json({ data: await metrics.daily(req.query) });

module.exports = { summary, daily };
