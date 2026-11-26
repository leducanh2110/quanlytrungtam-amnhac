const router = require('express').Router();
const { body } = require('express-validator');
const { protect, customerOnly } = require('../auth/middleware.js');
const { handleValidation, mongoIdParam } = require('../../middlewares/validator.js');
const { rateLimit } = require('express-rate-limit');
router.get('/orders/:id', protect, customerOnly, mongoIdParam(), handleValidation, require('./cart.controller.js').getOrder);
router.post('/checkout', protect, customerOnly, rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }),
    body('items').isArray({ min: 1, max: 30 }),
    body('items.*').custom(item => item && typeof item === 'object'
        && (item.courseId ? !item.productId && item.format === 'self_paced' : !!item.productId))
        .withMessage('Chọn tab hợp lệ hoặc hình thức video và tài liệu cho khóa học.'),
    body('items.*.courseId').optional().isString().bail().isMongoId(),
    body('items.*.productId').optional().isString().bail().isMongoId(),
    body('items.*.format').custom((value, { req, path }) => {
        const index = path.match(/^items\[(\d+)\]/)?.[1];
        return !!req.body.items?.[index]?.productId || value === 'self_paced';
    }).withMessage('Vui lòng chọn hình thức video và tài liệu trước khi thanh toán giỏ hàng.'),
    body('couponCode').optional().isString().bail().trim().isLength({ max: 40 }), handleValidation, require('./cart.controller.js').checkout);
module.exports = router;
