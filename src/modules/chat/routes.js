const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const { protect, adminOnly } = require('../auth/middleware.js');
const { handleValidation, mongoIdParam } = require('../../middlewares/validator.js');
const controller = require('./controller.js');
const limit = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Bạn gửi tin nhắn quá nhanh. Vui lòng chờ một phút.' } });
router.use((req, res, next) => req.get('Authorization') ? protect(req, res, next) : next());
router.get('/inbox', (req, res, next) => req.user ? next() : protect(req, res, next), adminOnly, query('group').optional().isIn(['teachers', 'students', 'guests']), handleValidation, controller.inbox);
router.post('/session', limit,
    body('name').optional().isString().bail().trim().isLength({ min: 2, max: 100 }),
    body('email').optional({ checkFalsy: true }).isString().bail().trim().isEmail().isLength({ max: 254 }), handleValidation, controller.session);
router.get('/events', controller.stream);
router.get('/:id/messages', mongoIdParam(), query('before').optional().isMongoId(), handleValidation, controller.messages);
router.post('/:id/messages', limit, mongoIdParam(),
    body('text').isString().bail().trim().isLength({ min: 1, max: 4000 }),
    body('clientId').isString().bail().matches(/^[a-f0-9-]{36}$/i), handleValidation, controller.send);
router.post('/:id/read', mongoIdParam(), body('messageId').isMongoId(), handleValidation, controller.read);
router.patch('/:id/messages/:messageId', mongoIdParam(), param('messageId').isMongoId(),
    body('text').isString().bail().trim().isLength({ min: 1, max: 4000 }), handleValidation, controller.edit);
router.post('/:id/messages/:messageId/recall', mongoIdParam(), param('messageId').isMongoId(), handleValidation, controller.recall);
router.delete('/:id', mongoIdParam(), controller.deleteConversation);
module.exports = router;
