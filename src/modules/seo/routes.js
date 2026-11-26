const router = require('express').Router();
const endpoint = require('../../shared/utils/endpoint.js');
const Course = require('../courses/model.js');
const { publicOrigin, createSitemapHandler } = require('./sitemap.js');
router.get('/sitemap.xml', createSitemapHandler());
router.get('/sitemap', endpoint(async (req, res) => {
    const courses = await Course.find().select('slug updatedAt').sort({ updatedAt: -1 });
    const base = publicOrigin();
    res.json(courses.map(course => ({ url: new URL(`/courses/${course.slug || course._id}`, base).href, updatedAt: course.updatedAt })));
}));
module.exports = router;
