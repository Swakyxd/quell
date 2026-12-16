const authService = require('../services/authService');

const register = async (req, res) =>
  res.status(201).json({ data: await authService.register(req.body) });
const login = async (req, res) => res.json({ data: await authService.login(req.body) });
const me = (req, res) => res.json({ data: req.user });

module.exports = { register, login, me };
