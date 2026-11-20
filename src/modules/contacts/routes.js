const router = require('express').Router();
const { body, query } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const Contact = require('./model.js');
const { protect, adminOnly } = require('../auth/middleware.js');
const { handleValidation, mongoIdParam } = require('../../middlewares/validator.js');
const endpoint = require('../../shared/utils/endpoint.js');

router.post('/', rateLimit({ windowMs: 15 * 60000, limit: 10, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' } }),
body('name').optional().isString().bail().trim().isLength({ max: 100 }),
body('email').isString().bail().trim().isEmail().isLength({ max: 254 }),
body('subject').isString().bail().trim().isLength({ min: 3, max: 200 }),
body('message').isString().bail().trim().isLength({ min: 10, max: 4000 }), handleValidation,
endpoint(async (req, res) => {
    const { name, email, subject, message } = req.body;
    await Contact.create({ name, email, subject, message });
    res.status(201).json({ message: 'Đã gửi yêu cầu liên hệ. Admin sẽ xem và phản hồi qua email bạn cung cấp.' });
}));
router.use(protect, adminOnly);
router.get('/', query('status').optional().isIn(['new', 'processing', 'closed']), handleValidation,
endpoint(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await Contact.find(req.query.status ? { status: req.query.status } : {}).sort({ createdAt: -1 }).limit(100));
}));
router.patch('/:id', mongoIdParam(), body('status').isIn(['new', 'processing', 'closed']), handleValidation,
endpoint(async (req, res) => {
    const contact = await Contact.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status } }, { new: true, runValidators: true });
    if (!contact) return res.status(404).json({ message: 'Không tìm thấy yêu cầu liên hệ.' });
    res.json(contact);
}));
module.exports = router;
