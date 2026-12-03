const router = require('express').Router();
const { protect, adminOnly, customerOnly } = require('../auth/middleware.js');
const endpoint = require('../../shared/utils/endpoint.js');
const Enrollment = require('./model.js');

router.get('/my', protect, customerOnly, endpoint(async (req, res) => {
    res.json(await Enrollment.find({ student: req.user.id, enrollmentType: 'online_self_paced' })
        .populate('course', 'title price duration').sort({ createdAt: -1 }));
}));
router.get('/admin/list', protect, adminOnly, endpoint(async (req, res) => {
    res.json(await Enrollment.find({ enrollmentType: 'online_self_paced' })
        .populate('course', 'title').populate('student', 'name email').sort({ createdAt: -1 }).limit(500));
}));
router.post('/subscribe', protect, (req, res) => res.status(410).json({ message: 'Vui lòng mua khóa tự học qua giỏ hàng.' }));

module.exports = router;
