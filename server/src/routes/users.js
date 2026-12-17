const router = require('express').Router();
const { auth } = require('../middlewares/auth');
const User = require('../models/User');

// The people an incident can be handed to. Names and roles only; any signed-in user.
router.get('/', auth, async (req, res) =>
  res.json({ data: await User.find({}, 'name email role').sort({ name: 1 }) }),
);

module.exports = router;
