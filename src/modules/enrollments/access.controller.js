const access = require('./access.js');
const endpoint = require('../../shared/utils/endpoint.js');

exports.get = endpoint(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.user.role !== 'student') return res.json({ role: req.user.role, hasEnrollment: false,
        canUseLearning: require('../users/roles.js').isStaff(req.user.role), hasSelfPaced: false });
    res.json({ ...await access.get(req.user.id), role: req.user.role });
});
