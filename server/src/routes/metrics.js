const router = require('express').Router();
const ctrl = require('../controllers/metricsController');
const validate = require('../middlewares/validate');
const { auth } = require('../middlewares/auth');
const { summaryQuery } = require('../validators/metrics');

router.get('/summary', auth, validate(summaryQuery, 'query'), ctrl.summary);

module.exports = router;
