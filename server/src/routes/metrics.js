const router = require('express').Router();
const ctrl = require('../controllers/metricsController');
const validate = require('../middlewares/validate');
const { auth } = require('../middlewares/auth');
const { summaryQuery, dailyQuery } = require('../validators/metrics');

router.get('/summary', auth, validate(summaryQuery, 'query'), ctrl.summary);
router.get('/daily', auth, validate(dailyQuery, 'query'), ctrl.daily);

module.exports = router;
