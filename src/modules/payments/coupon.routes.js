const router = require('express').Router();
const { body } = require('express-validator');
const controller = require('./coupon.controller.js');
const { protect, adminOnly, customerOnly } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const rules = partial => [
    body('code').if(value => !partial || value !== undefined).isString().bail().trim().toUpperCase().matches(/^[A-Z0-9_-]{2,40}$/).withMessage('Mã gồm 2-40 chữ, số, dấu gạch ngang hoặc gạch dưới.'),
    body('discountType').if(value => !partial || value !== undefined).isIn(['percentage', 'fixed']),
    body('discountValue').if(value => !partial || value !== undefined).isFloat({ min: 0 }),
    ...['minOrderAmount', 'maxDiscount', 'usageLimit'].map(key => body(key).optional({ values: 'null' }).isInt({ min: key === 'usageLimit' ? 1 : 0, max: Number.MAX_SAFE_INTEGER })),
    body('applicableCourses').optional().isArray({ max: 200 }),
    body('applicableCourses.*').isString().bail().isMongoId(),
    ...['startDate', 'endDate'].map(key => body(key).optional({ values: 'null' }).isISO8601()),
    body('isActive').optional().isBoolean({ strict: true }),
];
router.use(protect);
router.post('/validate', customerOnly,
    body('code').isString().bail().trim().isLength({ min: 2, max: 40 }),
    body('courseId').if((value, { req }) => !req.body.items).isString().bail().isMongoId(),
    body('items').optional().isArray({ min: 1, max: 30 }),
    body('items.*.courseId').isString().bail().isMongoId(), handleValidation, controller.validate);
router.get('/', adminOnly, controller.getAll);
router.post('/', adminOnly, rules(false), handleValidation, controller.create);
router.put('/:id', adminOnly, mongoIdParam(), rules(true), handleValidation, controller.update);
router.delete('/:id', adminOnly, mongoIdParam(), handleValidation, controller.delete);
module.exports = router;
