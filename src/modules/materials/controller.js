const Material = require('./model.js');
const storage = require('./storage.js');
const endpoint = require('../../shared/utils/endpoint.js');

// ================================================================
// Helper: Xác định fileType từ mimetype
// ================================================================
function getFileType(mimetype) {
    if (mimetype === 'application/pdf') return 'pdf';
    if (mimetype.startsWith('image/')) return 'image';
    if (mimetype.startsWith('audio/')) return 'audio';
    if (mimetype.startsWith('video/')) return 'video';
    return 'other';
}

// ================================================================
// UPLOAD TÀI LIỆU MỚI
// POST /api/materials
// Quyền: admin, teacher
// Form-data: file (bắt buộc), title, description, category, course, tags
// ================================================================
const populated = id => Material.findById(id).populate('course', 'title').populate('uploadedBy', 'name email');
const fileData = file => ({ fileUrl: storage.url(file), originalName: file.originalname, fileType: getFileType(file.mimetype), fileSize: file.size });
const tagsOf = tags => typeof tags === 'string' ? tags.split(',').map(t => t.trim()).filter(Boolean) : tags || [];
const mutateFile = fn => endpoint(async (req, res, next) => {
    try { await fn(req, res); }
    catch (error) { if (req.file) await storage.remove(storage.url(req.file)); throw error; }
});
exports.prepareFile = async (req, res, next) => {
    try {
        const doc = await Material.findById(req.params.id);
        if (!doc) return res.status(404).json({ message: 'Không tìm thấy tài liệu.' });
        if (req.user.role === 'teacher' && String(doc.uploadedBy) !== req.user.id) return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này.' });
        req.material = doc; next();
    } catch (error) { next(error); }
};
exports.uploadMaterial = mutateFile(async (req, res, next) => {
    if (!req.file) throw Object.assign(new Error('Vui lòng chọn file tài liệu.'), { status: 400 });
    if (typeof req.body.title !== 'string' || !req.body.title.trim()) throw Object.assign(new Error('Vui lòng nhập tên tài liệu.'), { status: 400 });
    await storage.validate(req.file);
    const { title, description, category, course, tags } = req.body;
    if (course && !await require('../courses/model.js').exists({ _id: course })) throw Object.assign(new Error('Không tìm thấy khóa học.'), { status: 400 });
    await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
    const doc = new Material({ title, description, category: category || 'khac', course: course || null, tags: tagsOf(tags), uploadedBy: req.user.id, ...fileData(req.file) });
    await doc.save(); req.file = null;
    res.status(201).json({ message: 'Đã tải tài liệu lên.', material: await populated(doc._id) });
});

// ================================================================
// LẤY TẤT CẢ TÀI LIỆU (có lọc & tìm kiếm)
// GET /api/materials
// Query: ?category=sheet_nhac&course=<id>&search=fingerstyle&fileType=pdf
// Quyền: tất cả (đã login)
// ================================================================
exports.getAllMaterials = async (req, res, next) => {
    try {
        if (req.user.role === 'guest') return require('../enrollments/access.js').unpaid(res);
        const pagination = require('../../shared/utils/pagination.js'), paging = pagination.parse(req.query);
        const { category, course, fileType, search, tag, status } = req.query;

        let filter = {};

        // Mặc định chỉ hiện tài liệu active
        filter.status = require('../users/roles.js').isCustomer(req.user.role) ? 'active' : status || 'active';

        if (category) filter.category = category;
        if (course) filter.course = course;
        if (require('../users/roles.js').isCustomer(req.user.role)) {
            const allowed = await require('../enrollments/access.js').accessible(req.user.id);
            filter.$and = [{ $or: [{ course: null }, { course: { $in: allowed.courses } }] }];
        }
        if (fileType) filter.fileType = fileType;
        if (tag) filter.tags = tag;

        // Tìm kiếm theo title/description
        if (search !== undefined && (typeof search !== 'string' || search.length > 200)) return res.status(400).json({ message: 'Invalid search text.' });
        if (search) {
            const literal = paging ? require('../../shared/utils/search.js')(search) : search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.$or = [{ title: { $regex: literal, $options: 'i' } }, { description: { $regex: literal, $options: 'i' } }];
            if (paging) {
                const pattern = { $regex: literal, $options: 'i' };
                const [courses, uploaders] = await Promise.all([
                    require('../courses/model.js').find({ title: pattern }).select('_id').lean(),
                    require('../users/model.js').find({ name: pattern }).select('_id').lean(),
                ]);
                filter.$or.push({ originalName: pattern }, { tags: pattern },
                    { course: { $in: courses.map(item => item._id) } }, { uploadedBy: { $in: uploaders.map(item => item._id) } });
            }
        }
        const query = Material.find(filter)
            .populate('course', 'title')
            .populate('uploadedBy', 'name email')
            .sort({ createdAt: -1, _id: -1 });
        const [materials, total] = await Promise.all([pagination.apply(query, paging).lean(), paging ? Material.countDocuments(filter) : null]);

        res.json({
            total: total ?? materials.length,
            materials, ...pagination.info(paging, total),
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// XEM CHI TIẾT TÀI LIỆU
// GET /api/materials/:id
// Quyền: tất cả (đã login)
// ================================================================
exports.getMaterialById = async (req, res, next) => {
    try {
        const material = await Material.findById(req.params.id)
            .populate('course', 'title price duration')
            .populate('uploadedBy', 'name email');

        if (!material || (material.status === 'archived' && require('../users/roles.js').isCustomer(req.user.role))) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        if (material.course && !await require('../enrollments/access.js').courseAccess(req, res, material.course)) return;
        res.set('Cache-Control', 'no-store');
        res.json(material);
    } catch (error) {
        next(error);
    }
};

// ================================================================
// LẤY TÀI LIỆU THEO KHÓA HỌC
// GET /api/materials/course/:courseId
// Quyền: tất cả (đã login)
// ================================================================
exports.getMaterialsByCourse = async (req, res, next) => {
    try {
        if (!await require('../enrollments/access.js').courseAccess(req, res, req.params.courseId)) return;
        const materials = await Material.find({
            course: req.params.courseId,
            status: 'active',
        })
            .populate('course', 'title')
            .populate('uploadedBy', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: materials.length,
            materials,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// CẬP NHẬT THÔNG TIN TÀI LIỆU (không đổi file)
// PUT /api/materials/:id
// Quyền: admin, teacher
// ================================================================
exports.updateMaterial = async (req, res, next) => {
    try {
        const { title, description, category, course, tags, status } = req.body;

        const material = await Material.findById(req.params.id);
        if (!material) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        // Teacher chỉ sửa tài liệu mình upload
        if (req.user.role === 'teacher' && material.uploadedBy.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Bạn không có quyền sửa tài liệu này!' });
        }

        // Parse tags
        let parsedTags;
        if (tags) {
            parsedTags = typeof tags === 'string'
                ? tags.split(',').map((t) => t.trim()).filter(Boolean)
                : tags;
        }

        const updateData = {};
        if (title !== undefined) updateData.title = title;
        if (description !== undefined) updateData.description = description;
        if (category !== undefined) updateData.category = category;
        if (course !== undefined) updateData.course = course || null;
        if (parsedTags !== undefined) updateData.tags = parsedTags;
        if (status !== undefined) updateData.status = status;

        const updatedMaterial = await Material.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true, runValidators: true }
        )
            .populate('course', 'title')
            .populate('uploadedBy', 'name email');

        res.json({
            message: 'Cập nhật tài liệu thành công!',
            material: updatedMaterial,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// THAY FILE TÀI LIỆU (upload file mới thế chỗ)
// PUT /api/materials/:id/replace-file
// Quyền: admin, teacher
// Form-data: file (bắt buộc)
// ================================================================
exports.replaceFile = mutateFile(async (req, res, next) => {
    if (!req.file) throw Object.assign(new Error('Vui lòng chọn file thay thế.'), { status: 400 });
    const doc = req.material || await Material.findById(req.params.id);
    if (!doc) throw Object.assign(new Error('Không tìm thấy tài liệu.'), { status: 404 });
    if (req.user.role === 'teacher' && String(doc.uploadedBy) !== req.user.id) throw Object.assign(new Error('Bạn không có quyền thực hiện thao tác này.'), { status: 403 });
    await storage.validate(req.file);
    const previous = doc.fileUrl;
    await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
    const updated = await Material.findOneAndUpdate({ _id: req.params.id, fileUrl: previous }, { $set: fileData(req.file) }, { new: true, runValidators: true });
    if (!updated) throw Object.assign(new Error('Tài liệu vừa thay đổi. Vui lòng tải lại và thử lại.'), { status: 409 });
    req.file = null;
    await storage.remove(previous);
    res.json({ message: 'Đã thay file tài liệu.', material: await populated(updated._id) });
});

// ================================================================
// XÓA TÀI LIỆU (xóa cả file trên disk)
// DELETE /api/materials/:id
// Quyền: admin
// ================================================================
exports.deleteMaterial = endpoint(async (req, res, next) => {
    const doc = await Material.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Không tìm thấy tài liệu.' });
    await storage.remove(doc.fileUrl);
    res.json({ message: 'Đã xóa tài liệu.' });
});

// ================================================================
// TẢI FILE
// GET /api/materials/:id/download
// Quyền: tất cả (đã login)
// ================================================================
exports.downloadMaterial = require('./files.js').download;
exports.previewMaterial = require('./files.js').preview;
