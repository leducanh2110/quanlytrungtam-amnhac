const router = require('express').Router();
const endpoint = require('../../shared/utils/endpoint.js');
const Course = require('../courses/model.js');
router.get('/sitemap', endpoint(async (req, res) => {
    const courses = await Course.find().select('slug updatedAt').sort({ updatedAt: -1 });
    const base = process.env.APP_URL || 'http://localhost:5173';
    res.json(courses.map(course => ({ url: new URL(`/courses/${course.slug || course._id}`, base).href, updatedAt: course.updatedAt })));
}));
module.exports = router;
