const alertService = require('../services/alertService');

async function ingest(req, res) {
  const result = await alertService.ingest({ serviceId: req.serviceId, ...req.body });
  res.status(result.deduplicated ? 202 : 201).json({ data: result });
}

module.exports = { ingest };
