const router = require('express').Router();
const ctrl = require('../controllers/authController');
const validate = require('../middlewares/validate');
const { auth } = require('../middlewares/auth');
const { authLimit } = require('../middlewares/rateLimit');
const schemas = require('../validators/auth');

router.post('/register', authLimit, validate(schemas.register), ctrl.register);
router.post('/login', authLimit, validate(schemas.login), ctrl.login);
router.get('/me', auth, ctrl.me);

module.exports = router;
