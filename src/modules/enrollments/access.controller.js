const access = require('./access.js');
const endpoint = require('../../shared/utils/endpoint.js');

exports.get = endpoint(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.user.role !== 'student') return res.json({ role: req.user.role, hasEnrollment: false,
        canUseLearning: require('../users/roles.js').isStaff(req.user.role), hasSelfPaced: false, hasLiveLearning: false,
        canPayTuition: req.user.role === 'guest' && !!await require('../tuition/model.js').exists({ student: req.user.id }) });
    res.json({ ...await access.get(req.user.id), role: req.user.role });
});
