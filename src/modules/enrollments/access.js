const Enrollment = require('./model.js');
const Class = require('../classes/model.js');
const liveTypes = ['offline_class', 'offline_1v1', 'online_1v1', 'online_group', 'online'];

async function get(student) {
    const [enrollments, membership] = await Promise.all([
        Enrollment.find({ student, status: 'confirmed' }).select('enrollmentType').lean(),
        Class.exists({ students: student }),
    ]);
    const hasSelfPaced = enrollments.some(item => item.enrollmentType === 'online_self_paced');
    const hasLiveLearning = !!membership || enrollments.some(item => liveTypes.includes(item.enrollmentType));
    const hasEnrollment = hasSelfPaced || hasLiveLearning;
    // Paying an own bill must not require access that only that payment unlocks.
    const canPayTuition = hasLiveLearning || !!await require('../tuition/model.js').exists({ student });
    return { hasEnrollment, canUseLearning: hasEnrollment, hasSelfPaced, hasLiveLearning, canPayTuition };
}
module.exports = { get, liveTypes };
