const router = require('express').Router();
const ctrl = require('../controllers/serviceController');
const validate = require('../middlewares/validate');
const { auth } = require('../middlewares/auth');
const { currentQuery } = require('../validators/shift');

router.get('/current', auth, validate(currentQuery, 'query'), ctrl.currentOncall);

module.exports = router;
