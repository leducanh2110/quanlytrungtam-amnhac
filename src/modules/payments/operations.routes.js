const { storeFilter } = require('./order-kinds.js');
const router = require('express').Router();
const { timingSafeEqual } = require('node:crypto');
const { protect, adminOnly } = require('../auth/middleware.js');
const endpoint = require('../../shared/utils/endpoint.js');
const Transaction = require('./transaction.model.js');
const State = require('./reconciliation.model.js');
const reconciliation = require('./reconciliation.js');
const Checkout = require('./checkout.model.js');
const { param, query } = require('express-validator');
const { handleValidation } = require('../../middlewares/validator.js');

// An optional scheduler can wake Render Free and run the same bounded jobs.
// Separate key, constant-time comparison; no payment or email secrets reused.
router.post('/jobs', (req, res, next) => {
    const secret = process.env.JOBS_API_KEY?.trim();
    const actual = Buffer.from(req.get('X-Job-Key') || '');
    const expected = Buffer.from(secret || '');
    if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        return res.status(401).json({ message: 'Không được phép.' });
    }
    next();
}, endpoint(async (req, res) => res.json(await require('./service.js').runMaintenance())));
router.use(protect, adminOnly, (req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
router.get('/', query('state').optional({ values: 'falsy' }).isIn(['received', 'matched', 'review', 'ignored', 'failed']),
    query('page').optional().isInt({ min: 1, max: 100000 }),
    query('reference').optional({ values: 'falsy' }).matches(/^GC[A-F\d]{20}$/i), handleValidation,
    endpoint(async (req, res) => {
        const filter = { ...(req.query.state ? { state: req.query.state } : {}),
            ...(req.query.reference ? { references: req.query.reference.toUpperCase() } : {}) };
        const page = Number(req.query.page) || 1;
        const [items, total, sync, emailReview, paidDuplicates] = await Promise.all([
            Transaction.find(filter).select('_id amount references state reason checkout createdAt lastSeenAt deliveries conflictAt resolution')
                .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 30).limit(30).lean(),
            Transaction.countDocuments(filter), State.findById(reconciliation.stateId).select('lastAttemptAt lastSuccessAt errorCode').lean(),
            Checkout.find({ ...storeFilter, status: 'paid', $or: [{ emailDeliveryState: 'uncertain' }, { 'emailWarnings.0': { $exists: true } },
                { emailSentAt: null, emailAttempts: { $gte: 5 } }] })
                .select('_id reference kind emailDeliveryState emailWarnings emailSentAt emailAttempts').sort({ updatedAt: -1 }).limit(50).lean(),
            require('./health.js').paidDuplicates(),
        ]);
        res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / 30)),
            reconciliation: { enabled: reconciliation.enabled(), ...sync }, emailReview, paidDuplicates });
    }));
router.post('/:id/retry', param('id').matches(/^[1-9]\d{0,18}$/), handleValidation, endpoint(async (req, res) => {
    if (!await Transaction.exists({ _id: req.params.id })) return res.status(404).json({ message: 'Không tìm thấy giao dịch.' });
    await require('./transactions.js').processEvent(req.params.id);
    res.json({ message: 'Đã đối chiếu lại theo mã đơn, tài khoản và số tiền gốc.' });
}));
router.post('/sync', endpoint(async (req, res) => {
    if (!require('./reconciliation.js').enabled()) return res.status(503).json({ message: 'Chưa bật đối soát qua SePay API trên backend.' });
    res.json(await require('./reconciliation.js').sync());
}));
router.post('/emails/:id/resend', param('id').isMongoId(), handleValidation, endpoint(async (req, res) => {
    const order = await Checkout.findOne({ ...storeFilter, _id: req.params.id, status: 'paid' });
    if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn đã thanh toán.' });
    await require('./mail-delivery.js').queueResend(order);
    res.json({ message: 'Đã yêu cầu gửi lại một email tổng hợp.' });
}));
module.exports = router;
