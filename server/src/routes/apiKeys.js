const router = require('express').Router();
const ctrl = require('../controllers/serviceController');
const { auth, requireRole } = require('../middlewares/auth');

router.delete('/:id', auth, requireRole('admin'), ctrl.revokeApiKey);

module.exports = router;
