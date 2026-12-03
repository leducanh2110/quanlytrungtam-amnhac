const express = require('express');
const router = express.Router();
const materialController = require('./controller.js');
const { protect, adminOnly, teacherOrAdmin } = require('../auth/middleware.js');
const upload = require('./upload.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');

// Shared read/write routes include staff; guests must not enter this library.
router.use(protect, (req, res, next) => req.user.role === 'guest'
    ? require('../enrollments/access.js').unpaid(res) : next());

// ================================================================
// KHO TÀI LIỆU ROUTES
// ================================================================

// Lấy tài liệu theo khóa học (đặt TRƯỚC /:id)
// GET /api/materials/course/:courseId
router.get('/course/:courseId', materialController.getMaterialsByCourse);

// Lấy tất cả tài liệu (hỗ trợ lọc & tìm kiếm)
// GET /api/materials
// GET /api/materials?category=sheet_nhac
// GET /api/materials?fileType=pdf
// GET /api/materials?search=fingerstyle
// GET /api/materials?tag=co_ban
// GET /api/materials?course=<courseId>
router.get('/', materialController.getAllMaterials);

// Upload tài liệu mới
// POST /api/materials (form-data: file, title, description, category, course, tags)
router.post('/', teacherOrAdmin, upload.single('file'), materialController.uploadMaterial);

// Xem chi tiết tài liệu
// GET /api/materials/:id
router.get('/:id', materialController.getMaterialById);

// Tải file tài liệu
// GET /api/materials/:id/download
router.get('/:id/download', materialController.downloadMaterial);

router.get('/:id/preview', mongoIdParam(), handleValidation, materialController.previewMaterial);

// Cập nhật thông tin tài liệu (không đổi file)
// PUT /api/materials/:id
router.put('/:id', teacherOrAdmin, materialController.updateMaterial);

// Thay file tài liệu (upload file mới)
// PUT /api/materials/:id/replace-file (form-data: file)
router.put('/:id/replace-file', teacherOrAdmin, mongoIdParam(), handleValidation, materialController.prepareFile, upload.single('file'), materialController.replaceFile);

// Xóa tài liệu (xóa cả file)
// DELETE /api/materials/:id
router.delete('/:id', adminOnly, materialController.deleteMaterial);

module.exports = router;
