const Material = require('./model.js');
const { protect } = require('../auth/middleware.js');
const { courseAccess } = require('../enrollments/access.js');
const path = require('path');

// Old /uploads links must not bypass the protected material download endpoint.
module.exports = async (req, res, next) => {
    try {
        const normalized = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, '/'));
        const literal = `/uploads${normalized}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const material = await Material.findOne({ fileUrl: { $regex: `^${literal}$`, $options: 'i' } }).select('course status');
        if (!material) {
            // Only generated image directories are public; unknown legacy files fail closed.
            if (/^\/(about|course-images|tab-images|avatars)\/[a-f0-9-]{36}\.(jpg|jpeg|png|webp)$/i.test(normalized)) return next();
            return res.status(404).json({ message: 'Không tìm thấy tài liệu.' });
        }
        return protect(req, res, () => {
            (res.locals ||= {}).privateMaterial = true;
            if (req.user.role === 'guest') return require('../enrollments/access.js').unpaid(res);
            if (material.status === 'archived' && require('../users/roles.js').isCustomer(req.user.role)) return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
            Promise.resolve(material.course ? courseAccess(req, res, material.course) : true).then(allowed => {
                if (allowed) {
                    // Legacy links download safely; inline previews use the typed API.
                    res.set('Cache-Control', 'private, no-store'); res.vary('Authorization');
                    res.attachment(path.basename(normalized)); res.type('application/octet-stream');
                    next();
                }
            }).catch(next);
        });
    } catch (error) { next(error); }
};
