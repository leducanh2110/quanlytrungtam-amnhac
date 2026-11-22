const Enrollment = require('../enrollments/model.js');
const claim = async (enrollmentIds, orderId, student) => {
    const scope = { _id: { $in: enrollmentIds }, status: 'pending', activatedAt: null, ...(student ? { student } : {}) };
    // An invoice owns its enrollments until preparation is explicitly retired.
    // A slow request must never make an already-issued QR lose its reservation.
    await Enrollment.updateMany({ ...scope,
        $or: [{ paymentOrder: null }, { paymentOrder: orderId }],
    }, { $set: { paymentOrder: orderId, paymentLockUntil: new Date(Date.now() + 60000) } });
    return await Enrollment.countDocuments({ ...scope, paymentOrder: orderId }) === enrollmentIds.length;
};
const release = (enrollmentIds, orderId) => Enrollment.updateMany({ _id: { $in: enrollmentIds }, paymentOrder: orderId },
    { $unset: { paymentOrder: 1, paymentLockUntil: 1 } });
module.exports = { claim, release };
