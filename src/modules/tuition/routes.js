const router = require('express').Router();
const { body, query } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const { protect, adminOnly, customerOnly } = require('../auth/middleware.js');
const { handleValidation, mongoIdParam } = require('../../middlewares/validator.js');
const controller = require('./controller.js');
const period = /^20\d{2}-(0[1-9]|1[0-2])$/;
const filters = [
    query('period').optional().isString().bail().matches(period),
    query('classId').optional().isString().bail().isMongoId(), query('enrollmentId').optional().isString().bail().isMongoId(),
    query('search').optional().isString().bail().trim().isLength({ max: 100 }),
    query('status').optional().isString().bail().isIn(['paid', 'pending', 'overdue']),
    query('page').optional().isString().bail().isInt({ min: 1, max: 100000 }), query('limit').optional().isString().bail().isInt({ min: 1, max: 100 }),
];
const limit = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: true, legacyHeaders: false });
router.use(protect);
router.get('/mine', customerOnly, filters, handleValidation, controller.list);
router.get('/', adminOnly, filters, handleValidation, controller.list);
router.post('/', adminOnly, limit,
    body('title').isString().bail().trim().isLength({ min: 2, max: 200 }),
    body('period').isString().bail().matches(period),
    body('amount').custom(value => typeof value === 'number' || typeof value === 'string').bail().isInt({ min: 1, max: Number.MAX_SAFE_INTEGER }).toInt(),
    body('classId').optional().isString().bail().isMongoId(), body('enrollmentId').optional().isString().bail().isMongoId(),
    body().custom(value => !!value.classId !== !!value.enrollmentId).withMessage('Chọn một lớp hoặc một đăng ký học.'),
    body('dueDate').isString().bail().matches(/^\d{4}-\d{2}-\d{2}$/).bail().custom(value => {
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }).withMessage('Ngày hết hạn không hợp lệ.'),
    handleValidation, controller.create);
router.post('/:id/checkout', customerOnly, limit, mongoIdParam(), handleValidation, controller.checkout);
router.get('/:id/checkout', customerOnly, mongoIdParam(), handleValidation, controller.getCheckout);
router.get('/:id', customerOnly, mongoIdParam(), handleValidation, controller.one);
module.exports = router;
