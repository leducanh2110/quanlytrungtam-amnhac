const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const { protect } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const endpoint = require('../../shared/utils/endpoint.js');
const Checkout = require('./checkout.model.js');
const { checkoutOwner } = require('./ownership.js');
const { storeFilter } = require('./order-kinds.js');
router.post('/:id/renew', rateLimit({ windowMs: 60000, limit: 10, standardHeaders: true, legacyHeaders: false }),
    (req, res, next) => req.headers.authorization ? protect(req, res, next) : next(), mongoIdParam(), handleValidation,
    endpoint(async (req, res) => {
        const owner = checkoutOwner(req);
        const owners = owner ? [owner] : [];
        if (!owners.length) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        const filter = { ...storeFilter, _id: req.params.id, ready: { $ne: false }, $or: owners };
        const owned = await Checkout.findOne(filter);
        if (!owned) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        if (owned.status === 'paid') return res.json(require('./service.js').serializeCheckout(owned));
        const order = await require('./expiry.js').expire(owned);
        if (order.status === 'cancelled') return res.status(410).json({ code: 'CHECKOUT_CANCELLED', message: 'Đơn đã hủy sau 30 phút chưa thanh toán. Vui lòng tạo đơn mới.' });
        // Compatibility endpoint: refresh status without extending the deadline.
        res.set('Cache-Control', 'no-store'); res.json(require('./service.js').serializeCheckout(order));
    }));
module.exports = router;
