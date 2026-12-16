const router = require('express').Router();
const ctrl = require('../controllers/serviceController');
const validate = require('../middlewares/validate');
const { auth, requireRole } = require('../middlewares/auth');
const schemas = require('../validators/service');
const shiftSchemas = require('../validators/shift');

const admin = requireRole('admin');
router.use(auth);

router.get('/', ctrl.list);
router.post('/', admin, validate(schemas.create), ctrl.create);
router.get('/:id', ctrl.get);
router.patch('/:id', admin, validate(schemas.update), ctrl.update);
router.delete('/:id', admin, ctrl.remove);

router.get('/:id/api-keys', admin, ctrl.listApiKeys);
router.post('/:id/api-keys', admin, validate(schemas.apiKey), ctrl.createApiKey);

router.get('/:id/shifts', ctrl.listShifts);
router.post('/:id/shifts', admin, validate(shiftSchemas.create), ctrl.createShift);
router.delete('/:id/shifts/:shiftId', admin, ctrl.deleteShift);

module.exports = router;
