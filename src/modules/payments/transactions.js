const { isStoreOrder } = require('./order-kinds.js');
const { createHash, randomUUID } = require('node:crypto');
const Transaction = require('./transaction.model.js');
const Checkout = require('./checkout.model.js');
const bank = require('./bank.js');

function normalize(body) {
    const { id, transferAmount, transferType, accountNumber } = body || {};
    if ((!Number.isSafeInteger(id) && !(typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id))) || Number(id) <= 0
        || !Number.isSafeInteger(transferAmount) || transferAmount <= 0 || !['in', 'out'].includes(transferType)
        || typeof accountNumber !== 'string' || !accountNumber || accountNumber.length > 64) {
        throw Object.assign(new Error('Dữ liệu giao dịch không hợp lệ.'), { status: 400 });
    }
    const content = typeof body.content === 'string' ? body.content.slice(0, 4096) : '';
    const code = typeof body.code === 'string' ? body.code.slice(0, 100) : '';
    const gateway = bank.field(body.gateway);
    const subAccount = bank.field(body.subAccount);
    const references = [...new Set(`${code} ${content}`.toUpperCase().match(/\bGC[A-F0-9]{20}\b/g) || [])].sort();
    const identity = [String(id), transferAmount, transferType, accountNumber, references];
    // Keep the original fingerprint for legacy transfers without a VA.
    if (gateway === 'BIDV' || subAccount) identity.push(gateway, subAccount);
    const fingerprint = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
    return { _id: String(id), amount: transferAmount, direction: transferType, accountNumber, gateway, subAccount, content, references, fingerprint };
}

async function record(body, source = 'webhook') {
    const data = normalize(body);
    let event;
    try {
        event = await Transaction.findOneAndUpdate({ _id: data._id }, {
            $setOnInsert: { ...data, source }, $set: { lastSeenAt: new Date() }, $inc: { deliveries: 1 },
        }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).select('+fingerprint');
    } catch (error) {
        if (error.code !== 11000) throw error;
        event = await Transaction.findById(data._id).select('+fingerprint');
        if (!event) throw error;
    }
    if (event.fingerprint !== data.fingerprint) {
        await Transaction.updateOne({ _id: event._id }, { $set: { conflictAt: new Date(), state: 'review', reason: 'TRANSACTION_CHANGED' } });
        return false;
    }
    return !event.conflictAt;
}

async function processEvent(id) {
    const token = randomUUID(), now = new Date();
    const event = await Transaction.findOneAndUpdate({ _id: id, conflictAt: null,
        $or: [{ lockUntil: null }, { lockUntil: { $lt: now } }] }, {
        $set: { lockToken: token, lockUntil: new Date(Date.now() + 120000) }, $inc: { attempts: 1 },
    }, { returnDocument: 'after' }).select('+gateway +subAccount');
    if (!event) return;
    const owned = { _id: event._id, lockToken: token, conflictAt: null };
    const finish = (state, reason, checkout) => Transaction.updateOne(owned, { $set: { state, reason,
        ...(checkout ? { checkout } : {}), nextAttemptAt: new Date(Date.now() + 300000) }, $unset: { lockToken: 1, lockUntil: 1 } });
    try {
        if (event.resolution?.status) return await finish(event.state, event.reason, event.checkout);
        if (event.state === 'matched') return await finish(event.state, event.reason, event.checkout);
        if (event.direction !== 'in') return await finish('ignored', 'OUTGOING');
        if (event.references.length !== 1) return await finish('review', event.references.length ? 'AMBIGUOUS_REFERENCE' : 'REFERENCE_MISSING');
        let order = await Checkout.findOne({ reference: event.references[0] });
        if (!order) return await finish('review', 'ORDER_NOT_FOUND');
        if (order.ready === false || order.preparationAbandonedAt) return await finish('review', 'CHECKOUT_NOT_READY', order._id);
        if (!isStoreOrder(order)) {
            if (order.status === 'paid' && order.transactionId === event._id) return await finish('matched', 'PAID', order._id);
            return await finish('review', 'RETIRED_ORDER', order._id);
        }
        order = await require('./expiry.js').expire(order);
        if (order.status === 'cancelled') return await finish('review', 'ORDER_CANCELLED', order._id);
        const target = bank.destination();
        if (!target) throw new Error('SEPAY_BIDV_VA is missing or invalid');
        if (!bank.matches(event, target)) return await finish('review', 'ACCOUNT_MISMATCH', order._id);
        if (order.amount !== event.amount) return await finish('review', 'AMOUNT_MISMATCH', order._id);
        let paid = order;
        if (order.status === 'paid' && order.transactionId !== event._id) return await finish('review', 'ALREADY_PAID', order._id);
        if (order.status === 'pending') {
            try {
                paid = await Checkout.findOneAndUpdate({ _id: order._id, status: 'pending', ready: { $ne: false }, ...require('./expiry.js').payable(new Date()) }, {
                    $set: { status: 'paid', paidAt: new Date(), transactionId: event._id, ...target },
                }, { returnDocument: 'after' });
            } catch (error) {
                if (error.code !== 11000) throw error;
                return await finish('review', 'TRANSACTION_REUSED', order._id);
            }
            if (!paid) {
                paid = await require('./expiry.js').expire(await Checkout.findById(order._id));
                if (paid?.status === 'cancelled') return await finish('review', 'ORDER_CANCELLED', order._id);
                if (paid?.status !== 'paid' || paid.transactionId !== event._id) return await finish('review', 'ALREADY_PAID', order._id);
            }
        }
        // Replay after a crash between recording payment and granting access.
        await require('./service.js').fulfill(paid);
        await finish('matched', 'PAID', order._id);
    } catch (error) {
        await Transaction.updateOne(owned, { $set: { state: 'failed', reason: 'PROCESSING_RETRY', nextAttemptAt: new Date(Date.now() + 30000) },
            $unset: { lockToken: 1, lockUntil: 1 } }).catch(() => {});
        throw error;
    }
}

async function receive(body, source) {
    if (await record(body, source)) await processEvent(String(body.id));
}
async function retryPending() {
    const events = await Transaction.find({ conflictAt: null, nextAttemptAt: { $lte: new Date() }, $or: [
        { state: { $in: ['received', 'failed'] } },
        { state: 'review', reason: { $in: ['ORDER_NOT_FOUND', 'CHECKOUT_NOT_READY'] } },
    ] }).sort({ nextAttemptAt: 1 }).limit(10).select('_id');
    for (const event of events) { try { await processEvent(event._id); } catch { /* Durable retry, no bank data in logs. */ } }
}
module.exports = { normalize, record, receive, processEvent, retryPending };
