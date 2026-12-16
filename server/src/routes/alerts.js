const router = require('express').Router();
const ctrl = require('../controllers/alertController');
const validate = require('../middlewares/validate');
const apiKeyAuth = require('../middlewares/apiKeyAuth');
const { alertRateLimit } = require('../middlewares/rateLimit');
const { alert } = require('../validators/alert');

router.post('/', alertRateLimit, apiKeyAuth, validate(alert), ctrl.ingest);

module.exports = router;
