const Enrollment = require('../enrollments/model.js');
const claim = async (enrollmentIds, orderId) => {
    await Enrollment.updateMany({ _id: { $in: enrollmentIds }, status: { $ne: 'cancelled' },
        $or: [{ paymentOrder: null }, { paymentOrder: orderId }, { paymentLockUntil: { $lt: new Date() } }],
    }, { $set: { paymentOrder: orderId, paymentLockUntil: new Date(Date.now() + 60000) } });
    return await Enrollment.countDocuments({ _id: { $in: enrollmentIds }, paymentOrder: orderId }) === enrollmentIds.length;
};
const release = (enrollmentIds, orderId) => Enrollment.updateMany({ _id: { $in: enrollmentIds }, paymentOrder: orderId },
    { $unset: { paymentOrder: 1, paymentLockUntil: 1 } });
module.exports = { claim, release };
