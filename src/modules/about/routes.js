const router = require('express').Router();
const { body } = require('express-validator');
const { protect, adminOnly } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const upload = require('./upload.js');
const controller = require('./controller.js');

const text = (key, max, required = false, partial = false) => {
    const rule = body(key);
    if (!required || partial) rule.optional();
    rule.isString().withMessage('Nội dung phải là văn bản.').bail().trim();
    if (required) rule.notEmpty().withMessage('Vui lòng điền thông tin bắt buộc.');
    return rule.isLength({ max }).withMessage(`Nội dung tối đa ${max} ký tự.`);
};
const shared = () => [
    body('order').optional().isInt({ min: 0, max: 100000 }).withMessage('Thứ tự phải là số nguyên từ 0 đến 100000.').toInt(),
    body('isVisible').optional().isBoolean().withMessage('Trạng thái hiển thị không hợp lệ.').toBoolean(),
];
const rules = (type, partial) => [...(type === 'photos' ? [text('caption', 200, true, partial)] : [
    (partial ? body('teacherId').optional() : body('teacherId')).isString().bail().isMongoId().withMessage('Vui lòng chọn giảng viên từ danh sách.'),
    text('specialty', 160), text('biography', 4000, true, partial),
]), ...shared()];

router.get('/', controller.publicPage);
router.use('/admin', protect, adminOnly);
router.get('/admin', controller.adminPage);
router.put('/admin', [text('headline', 160, true, true), text('introduction', 6000), text('teamTitle', 120, true, true), text('teamIntroduction', 3000)], handleValidation, controller.updateSettings);
for (const type of ['photos', 'instructors']) {
    router.post(`/admin/${type}`, upload, rules(type, false), handleValidation, controller[`create_${type}`]);
    router.put(`/admin/${type}/:id`, mongoIdParam(), handleValidation, upload, rules(type, true), handleValidation, controller[`update_${type}`]);
    router.delete(`/admin/${type}/:id`, mongoIdParam(), handleValidation, controller[`delete_${type}`]);
}
module.exports = router;
