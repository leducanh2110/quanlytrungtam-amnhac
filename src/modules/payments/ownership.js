const crypto = require('node:crypto');

// An authenticated account must own the order. A browser capability is only
// valid for an anonymous digital purchase, never as a fallback for another user.
const checkoutOwner = req => {
    if (req.user) return req.user.id ? { student: req.user.id } : null;
    const token = req.get('X-Order-Token');
    return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
        ? { kind: 'digital', student: null, guestTokenHash: crypto.createHash('sha256').update(token).digest('hex') } : null;
};
const ownsCheckout = (order, req) => {
    const owner = String(order.student?._id || order.student || '');
    return req.user ? owner === String(req.user.id) : !owner;
};
module.exports = { checkoutOwner, ownsCheckout };
