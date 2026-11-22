const router = require('express').Router();

router.use('/auth', require('./modules/auth/routes.js'));
router.use('/contacts', require('./modules/contacts/routes.js'));
router.use('/about', require('./modules/about/routes.js'));
router.use('/chat', require('./modules/chat/routes.js'));
router.use('/dashboard', require('./modules/dashboard/routes.js'));
router.use('/monthly-fees', require('./modules/tuition/routes.js'));
router.use('/courses', require('./modules/courses/routes.js'));
router.use('/categories', require('./modules/courses/category.routes.js'));
router.use('/coupons', require('./modules/payments/coupon.routes.js'));
router.use('/progress', require('./modules/lectures/progress.routes.js'));
router.use('/cart', require('./modules/payments/cart.routes.js'));
router.use('/checkouts', require('./modules/payments/checkout.routes.js'));
router.use('/orders', require('./modules/payments/order.routes.js'));
router.use('/payment-operations', require('./modules/payments/operations.routes.js'));
router.use('/seo', require('./modules/seo/routes.js'));
router.use('/enrollments', require('./modules/enrollments/routes.js'));
router.use('/users', require('./modules/users/routes.js'));
router.use('/classes', require('./modules/classes/routes.js'));
router.use('/learning-paths', require('./modules/courses/learning-path.routes.js'));
router.use('/assignments', require('./modules/assignments/routes.js'));
router.use('/submissions', require('./modules/assignments/submission.routes.js'));
router.use('/materials', require('./modules/materials/routes.js'));
router.use('/lectures', require('./modules/lectures/routes.js'));
router.use('/online', require('./modules/enrollments/online.routes.js'));
router.use('/tabs', require('./modules/tabs/routes.js'));

router.use('/attendance', require('./modules/classes/attendance.routes.js'));
router.use(['/payments', '/tuitions'], (req, res) => res.status(410).json({
    message: 'Thanh toán cũ đã ngừng sử dụng. Vui lòng thanh toán QR tại khóa học online.',
}));

module.exports = router;
