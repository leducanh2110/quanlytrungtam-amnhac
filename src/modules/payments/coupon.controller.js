const Coupon = require('./coupon.model.js');
const Course = require('../courses/model.js');
const coupons = require('./coupons.js');
const endpoint = require('../../shared/utils/endpoint.js');
const fields = ['code', 'discountType', 'discountValue', 'minOrderAmount', 'maxDiscount', 'usageLimit', 'applicableCourses', 'startDate', 'endDate', 'isActive'];
const data = body => Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]));

exports.getAll = endpoint(async (req, res) => res.json(await Coupon.find().populate('applicableCourses', 'title').sort({ createdAt: -1 })));
const checkCourses = async (ids, res) => {
    if (ids?.length && await Course.countDocuments({ _id: { $in: [...new Set(ids)] } }) !== new Set(ids).size) {
        res.status(400).json({ message: 'Một số khóa học áp dụng không tồn tại.' }); return false;
    }
    return true;
};
exports.create = endpoint(async (req, res) => {
    if (!await checkCourses(req.body.applicableCourses, res)) return;
    const coupon = await Coupon.create(data(req.body)); res.status(201).json(coupon);
});
exports.update = endpoint(async (req, res) => {
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
    if (!await checkCourses(req.body.applicableCourses, res)) return;
    coupon.set(data(req.body)); await coupon.save(); res.json(coupon);
});
exports.delete = endpoint(async (req, res) => {
    const coupon = await Coupon.findByIdAndDelete(req.params.id);
    if (!coupon) return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
    res.json({ message: 'Đã xóa mã giảm giá.' });
});
exports.validate = endpoint(async (req, res) => {
    const ids = [...new Set(req.body.items ? req.body.items.map(item => item.courseId.toLowerCase()) : [req.body.courseId.toLowerCase()])];
    const courses = await Course.find({ _id: { $in: ids } }).select('price');
    if (courses.length !== ids.length || courses.some(course => !Number.isSafeInteger(course.price) || course.price < 0)) {
        return res.status(400).json({ message: 'Khóa học hoặc giá không hợp lệ.' });
    }
    const result = await coupons.quote(req.body.code, req.user.id, courses);
    res.json({ valid: true, couponId: result.coupon._id, code: result.coupon.code, discount: result.discount,
        finalAmount: result.finalAmount, originalAmount: result.originalAmount });
});
