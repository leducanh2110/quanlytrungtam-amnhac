const router = require('express').Router();
const { body } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const { protect, adminOnly } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const { upload } = require('./upload.js');
const controller = require('./controller.js');
const limit = rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });

router.get('/products', controller.list);
router.post('/orders', limit, (req, res, next) => req.headers.authorization ? protect(req, res, next) : next(), [
    body().custom(value => !!value.productId !== !!value.productIds).withMessage('Chọn một sản phẩm hoặc danh sách sản phẩm.'),
    body('productId').optional().isString().bail().isMongoId(),
    body('productIds').optional().isArray({ min: 1, max: 30 }),
    body('productIds.*').isString().bail().isMongoId(),
    body('email').isString().bail().trim().isEmail().isLength({ max: 254 }),
    body('name').optional().isString().bail().trim().isLength({ max: 100 }),
], handleValidation, controller.createOrder);
router.get('/orders/:id', mongoIdParam(), handleValidation, controller.status);
router.post('/orders/:id/resend', limit, mongoIdParam(), handleValidation, controller.resend);
router.get('/delivery/:id/:asset', mongoIdParam(), handleValidation, controller.download);
router.use(protect, adminOnly);
router.get('/admin/products', controller.adminList);
router.get('/admin/orders', controller.adminOrders);
router.post('/admin/products', upload, controller.save);
router.put('/admin/products/:id', mongoIdParam(), handleValidation, upload, controller.save);
module.exports = router;
