const router = require('express').Router();
const { query } = require('express-validator');
const { protect, customerOnly } = require('../auth/middleware.js');
const { handleValidation } = require('../../middlewares/validator.js');
router.get('/my', protect, customerOnly,
    query('status').optional({ values: 'falsy' }).isString().bail().isIn(['paid', 'pending', 'cancelled']),
    ...['from', 'to'].map(key => query(key).optional({ values: 'falsy' }).isString().bail().isLength({ min: 10, max: 10 }).isISO8601({ strict: true })),
    query('to').optional({ values: 'falsy' }).custom((value, { req }) => !req.query.from || req.query.from <= value).withMessage('Ngày kết thúc phải sau ngày bắt đầu.'),
    query('page').optional().isString().bail().isInt({ min: 1, max: 100000 }),
    query('limit').optional().isString().bail().isInt({ min: 1, max: 100 }),
    handleValidation, require('./order.controller.js').my);
module.exports = router;
