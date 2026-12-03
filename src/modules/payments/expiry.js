const { isStoreOrder, storeFilter } = require('./order-kinds.js');
const Checkout = require('./checkout.model.js');
const WINDOW_MS = 30 * 60000;
const deadline = order => order.expiresAt ? new Date(order.expiresAt)
    : order.createdAt ? new Date(new Date(order.createdAt).getTime() + WINDOW_MS) : null;
const expired = (order, now = new Date()) => isStoreOrder(order) && order.status === 'pending' && order.amount > 0
    && order.ready !== false && !!deadline(order) && deadline(order) <= now;
// Include legacy pending checkouts which predate expiresAt. No record is deleted.
const due = now => ({ $or: [{ expiresAt: { $lte: now } },
    { expiresAt: null, createdAt: { $lte: new Date(now.getTime() - WINDOW_MS) } }] });
const payable = now => ({ $or: [{ expiresAt: { $gt: now } },
    { expiresAt: null, createdAt: { $gt: new Date(now.getTime() - WINDOW_MS) } },
    { expiresAt: null, createdAt: null }] });

async function clean(order) {
    if (order.cancellationCleanedAt) return;
    const ids = order.kind === 'cart' ? order.enrollments : order.cancelledEnrollment ? [order.cancelledEnrollment] : [];
    if (ids?.length) await require('./claims.js').release(ids, order._id);
    if (order.coupon) await require('./coupons.js').release(order.coupon, order._id);
    await Checkout.updateOne({ _id: order._id, status: 'cancelled' }, { $set: { cancellationCleanedAt: new Date() } });
}

async function expire(input) {
    if (!input || !isStoreOrder(input)) return input;
    if (input.status === 'cancelled') { await clean(input); return input; }
    const now = new Date();
    if (!expired(input, now)) return input;
    // Archive active unique identities before releasing them. Keeping the same
    // reference and snapshots preserves history, while a new attempt gets its
    // own reference. This works with the existing indexes; no DDL is required.
    const cancelled = await Checkout.findOneAndUpdate({ _id: input._id, status: 'pending', amount: { $gt: 0 },
        ready: { $ne: false }, ...due(now) }, { $set: { status: 'cancelled', cancelledAt: now,
        cancellationReason: 'PAYMENT_TIMEOUT', expiresAt: deadline(input),
        ...(input.enrollment ? { cancelledEnrollment: input.enrollment } : {}),
    }, $unset: { enrollment: 1, cartKey: 1 } }, { returnDocument: 'after' }).select('+digitalDelivery +digitalItems');
    if (!cancelled) return Checkout.findById(input._id);
    await clean(cancelled);
    return cancelled;
}

async function expireDue(scope = {}) {
    const orders = await Checkout.find({ $and: [scope, { ...storeFilter, status: 'pending', ready: { $ne: false }, amount: { $gt: 0 }, ...due(new Date()) }] })
        .sort({ createdAt: 1 }).limit(50);
    for (const order of orders) await expire(order);
}
async function maintain() {
    await expireDue();
    const unfinished = await Checkout.find({ ...storeFilter, status: 'cancelled', cancellationCleanedAt: null }).limit(50);
    for (const order of unfinished) await clean(order);
}
module.exports = { WINDOW_MS, deadline, expired, due, payable, expire, expireDue, maintain };
