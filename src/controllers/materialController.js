const Material = require('../models/Material');
const path = require('path');
const fs = require('fs');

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
exports.uploadMaterial = async (req, res) => {
    try {
        // Kiểm tra có file không
        if (!req.file) {
            return res.status(400).json({ message: 'Vui lòng chọn file để upload!' });
        }

        const { title, description, category, course, tags } = req.body;

        if (!title) {
            return res.status(400).json({ message: 'Vui lòng nhập tên tài liệu!' });
        }

        // Parse tags nếu gửi dạng string "tag1,tag2,tag3"
        let parsedTags = [];
        if (tags) {
            parsedTags = typeof tags === 'string'
                ? tags.split(',').map((t) => t.trim()).filter(Boolean)
                : tags;
        }

        const newMaterial = new Material({
            title,
            description: description || '',
            fileUrl: `/uploads/${req.file.filename}`,
            originalName: req.file.originalname,
            fileType: getFileType(req.file.mimetype),
            fileSize: req.file.size,
            category: category || 'khac',
            course: course || null,
            uploadedBy: req.user.id,
            tags: parsedTags,
        });

        await newMaterial.save();

        const populated = await Material.findById(newMaterial._id)
            .populate('course', 'title')
            .populate('uploadedBy', 'name email');

        res.status(201).json({
            message: 'Upload tài liệu thành công!',
            material: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY TẤT CẢ TÀI LIỆU (có lọc & tìm kiếm)
// GET /api/materials
// Query: ?category=sheet_nhac&course=<id>&search=fingerstyle&fileType=pdf
// Quyền: tất cả (đã login)
// ================================================================
exports.getAllMaterials = async (req, res) => {
    try {
        const { category, course, fileType, search, tag, status } = req.query;

        let filter = {};

        // Mặc định chỉ hiện tài liệu active
        filter.status = status || 'active';

        if (category) filter.category = category;
        if (course) filter.course = course;
        if (fileType) filter.fileType = fileType;
        if (tag) filter.tags = tag;

        // Tìm kiếm theo title/description
        if (search) {
            filter.$or = [
                { title: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } },
            ];
        }

        const materials = await Material.find(filter)
            .populate('course', 'title')
            .populate('uploadedBy', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: materials.length,
            materials,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM CHI TIẾT TÀI LIỆU
// GET /api/materials/:id
// Quyền: tất cả (đã login)
// ================================================================
exports.getMaterialById = async (req, res) => {
    try {
        const material = await Material.findById(req.params.id)
            .populate('course', 'title price duration')
            .populate('uploadedBy', 'name email');

        if (!material) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        res.json(material);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY TÀI LIỆU THEO KHÓA HỌC
// GET /api/materials/course/:courseId
// Quyền: tất cả (đã login)
// ================================================================
exports.getMaterialsByCourse = async (req, res) => {
    try {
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
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT THÔNG TIN TÀI LIỆU (không đổi file)
// PUT /api/materials/:id
// Quyền: admin, teacher
// ================================================================
exports.updateMaterial = async (req, res) => {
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
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// THAY FILE TÀI LIỆU (upload file mới thế chỗ)
// PUT /api/materials/:id/replace-file
// Quyền: admin, teacher
// Form-data: file (bắt buộc)
// ================================================================
exports.replaceFile = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'Vui lòng chọn file mới!' });
        }

        const material = await Material.findById(req.params.id);
        if (!material) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        // Teacher chỉ thay file tài liệu mình upload
        if (req.user.role === 'teacher' && material.uploadedBy.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Bạn không có quyền thay file tài liệu này!' });
        }

        // Xóa file cũ trên disk
        const oldFilePath = path.join(__dirname, '../../', material.fileUrl);
        if (fs.existsSync(oldFilePath)) {
            fs.unlinkSync(oldFilePath);
        }

        // Cập nhật thông tin file mới
        material.fileUrl = `/uploads/${req.file.filename}`;
        material.originalName = req.file.originalname;
        material.fileType = getFileType(req.file.mimetype);
        material.fileSize = req.file.size;

        await material.save();

        const populated = await Material.findById(material._id)
            .populate('course', 'title')
            .populate('uploadedBy', 'name email');

        res.json({
            message: 'Thay file tài liệu thành công!',
            material: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA TÀI LIỆU (xóa cả file trên disk)
// DELETE /api/materials/:id
// Quyền: admin
// ================================================================
exports.deleteMaterial = async (req, res) => {
    try {
        const material = await Material.findById(req.params.id);
        if (!material) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        // Xóa file trên disk
        const filePath = path.join(__dirname, '../../', material.fileUrl);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        await Material.findByIdAndDelete(req.params.id);

        res.json({ message: 'Xóa tài liệu thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// TẢI FILE
// GET /api/materials/:id/download
// Quyền: tất cả (đã login)
// ================================================================
exports.downloadMaterial = async (req, res) => {
    try {
        const material = await Material.findById(req.params.id);
        if (!material) {
            return res.status(404).json({ message: 'Không tìm thấy tài liệu!' });
        }

        const filePath = path.join(__dirname, '../../', material.fileUrl);

        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ message: 'File không tồn tại trên server!' });
        }

        // Gửi file download với tên gốc
        res.download(filePath, material.originalName);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
