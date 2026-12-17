const router = require('express').Router();
const ctrl = require('../controllers/incidentController');
const validate = require('../middlewares/validate');
const { auth } = require('../middlewares/auth');
const schemas = require('../validators/incident');

router.use(auth);
router.get('/', validate(schemas.listQuery, 'query'), ctrl.list);
router.get('/:id', ctrl.get);
router.post('/:id/acknowledge', ctrl.acknowledge);
router.post('/:id/resolve', ctrl.resolve);
router.post('/:id/notes', validate(schemas.note), ctrl.addNote);
router.post('/:id/escalate', ctrl.escalate);
router.post('/:id/reassign', validate(schemas.reassign), ctrl.reassign);
router.get('/:id/postmortem', ctrl.getPostmortem);
router.put('/:id/postmortem', validate(schemas.postmortem), ctrl.updatePostmortem);

module.exports = router;
