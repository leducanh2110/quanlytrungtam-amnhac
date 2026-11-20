const router = require('express').Router();
const controller = require('./online.controller.js');
const { protect, adminOnly } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const { rateLimit } = require('express-rate-limit');
const { body } = require('express-validator');
const limit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

// SePay authenticates this endpoint with its own shared API key.
router.post('/webhook/sepay', controller.webhook);
router.use(protect);
router.get('/admin/orders', adminOnly, controller.adminOrders);
router.get('/admin/courses/:id', adminOnly, mongoIdParam(), handleValidation, controller.adminContent);
router.post('/enrollments', limit, controller.request);
router.get('/enrollments', controller.mine);
router.post('/activate', limit, controller.activate);
router.post('/enrollments/:id/checkout', limit, mongoIdParam(), body('couponCode').optional().isString().bail().trim().isLength({ max: 40 }), handleValidation, controller.checkout);
router.post('/enrollments/:id/resend', limit, mongoIdParam(), handleValidation, controller.resend);
router.get('/enrollments/:id/content', mongoIdParam(), handleValidation, controller.content);
router.get('/conversations', controller.conversations);
router.get('/conversations/:id', mongoIdParam(), handleValidation, controller.conversation);
router.post('/conversations/:id/messages', limit, mongoIdParam(), handleValidation, controller.message);
router.post('/conversations/:id/assign', adminOnly, mongoIdParam(), handleValidation, controller.assign);
module.exports = router;
