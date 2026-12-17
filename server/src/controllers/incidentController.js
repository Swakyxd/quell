const incidents = require('../services/incidentService');
const postmortems = require('../services/postmortemService');

module.exports = {
  list: async (req, res) => {
    const { items, meta } = await incidents.list(req.query, req.user);
    res.json({ data: items, meta });
  },
  get: async (req, res) => res.json({ data: await incidents.get(req.params.id) }),
  acknowledge: async (req, res) =>
    res.json({ data: await incidents.acknowledge(req.params.id, req.user) }),
  resolve: async (req, res) => res.json({ data: await incidents.resolve(req.params.id, req.user) }),
  addNote: async (req, res) =>
    res
      .status(201)
      .json({ data: await incidents.addNote(req.params.id, req.user, req.body.message) }),
  escalate: async (req, res) =>
    res.json({ data: await incidents.escalateNow(req.params.id, req.user) }),
  reassign: async (req, res) =>
    res.json({ data: await incidents.reassign(req.params.id, req.user, req.body.userId) }),
  getPostmortem: async (req, res) => res.json({ data: await postmortems.get(req.params.id) }),
  updatePostmortem: async (req, res) =>
    res.json({ data: await postmortems.update(req.params.id, req.body) }),
};
