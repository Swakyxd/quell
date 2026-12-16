const router = require('express').Router();
const ctrl = require('../controllers/alertController');
const validate = require('../middlewares/validate');
const apiKeyAuth = require('../middlewares/apiKeyAuth');
const { alertIpLimit, alertServiceLimit } = require('../middlewares/rateLimit');
const { alert } = require('../validators/alert');

router.post('/', alertIpLimit, apiKeyAuth, alertServiceLimit, validate(alert), ctrl.ingest);

module.exports = router;
