const access = require('./access.js');
const endpoint = require('../../shared/utils/endpoint.js');

exports.get = endpoint(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.user.role !== 'student') return res.json({ hasEnrollment: false, canUseLearning: true, hasSelfPaced: false, hasLiveLearning: false, canPayTuition: false });
    res.json(await access.get(req.user.id));
});
