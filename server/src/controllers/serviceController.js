const services = require('../services/serviceService');
const oncall = require('../services/oncallService');

module.exports = {
  list: async (_req, res) => res.json({ data: await services.list() }),
  get: async (req, res) => res.json({ data: await services.get(req.params.id) }),
  create: async (req, res) => res.status(201).json({ data: await services.create(req.body) }),
  update: async (req, res) => res.json({ data: await services.update(req.params.id, req.body) }),
  remove: async (req, res) => {
    await services.remove(req.params.id);
    res.status(204).end();
  },

  listApiKeys: async (req, res) => res.json({ data: await services.listApiKeys(req.params.id) }),
  createApiKey: async (req, res) =>
    res.status(201).json({ data: await services.createApiKey(req.params.id, req.body) }),
  revokeApiKey: async (req, res) => {
    await services.revokeApiKey(req.params.id);
    res.status(204).end();
  },

  listShifts: async (req, res) => res.json({ data: await oncall.listShifts(req.params.id) }),
  createShift: async (req, res) =>
    res.status(201).json({ data: await oncall.createShift(req.params.id, req.body) }),
  deleteShift: async (req, res) => {
    await oncall.deleteShift(req.params.id, req.params.shiftId);
    res.status(204).end();
  },
  currentOncall: async (req, res) => res.json({ data: await oncall.currentFor(req.query.service) }),
};
