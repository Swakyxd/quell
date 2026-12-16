const router = require('express').Router();
const ctrl = require('../controllers/policyController');
const validate = require('../middlewares/validate');
const { auth, requireRole } = require('../middlewares/auth');
const { policy } = require('../validators/policy');

router.use(auth, requireRole('admin'));
router.get('/', ctrl.list);
router.post('/', validate(policy), ctrl.create);
router.put('/:id', validate(policy), ctrl.replace);

module.exports = router;
