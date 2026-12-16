const policies = require('../services/policyService');

module.exports = {
  list: async (_req, res) => res.json({ data: await policies.list() }),
  create: async (req, res) => res.status(201).json({ data: await policies.create(req.body) }),
  replace: async (req, res) => res.json({ data: await policies.replace(req.params.id, req.body) }),
};
