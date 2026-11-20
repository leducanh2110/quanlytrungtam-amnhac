const router = require('express').Router();
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const { protect } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const endpoint = require('../../shared/utils/endpoint.js');
const Checkout = require('./checkout.model.js');
router.post('/:id/renew', rateLimit({ windowMs: 60000, limit: 10, standardHeaders: true, legacyHeaders: false }),
    (req, res, next) => req.headers.authorization ? protect(req, res, next) : next(), mongoIdParam(), handleValidation,
    endpoint(async (req, res) => {
        const owners = [];
        if (req.user) owners.push({ student: req.user.id });
        const token = req.get('X-Order-Token');
        if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) owners.push({ kind: 'digital', guestTokenHash: crypto.createHash('sha256').update(token).digest('hex') });
        if (!owners.length) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        const filter = { _id: req.params.id, ready: { $ne: false }, $or: owners };
        const owned = await Checkout.findOne(filter);
        if (!owned) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        if (owned.status === 'paid') return res.json(require('./service.js').serializeCheckout(owned));
        // Same reference and immutable price: bank transfers to a saved QR remain valid.
        const order = await Checkout.findOneAndUpdate({ ...filter, status: 'pending' }, { $set: { expiresAt: new Date(Date.now() + 30 * 60000) } }, { new: true });
        if (!order) return res.status(409).json({ message: 'Đơn vừa cập nhật. Vui lòng tải lại trạng thái thanh toán.' });
        res.set('Cache-Control', 'no-store'); res.json(require('./service.js').serializeCheckout(order));
    }));
module.exports = router;
