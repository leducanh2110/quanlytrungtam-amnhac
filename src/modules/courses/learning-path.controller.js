const LearningPath = require('./learning-path.model.js');
const teachingAccess = require('./teaching-access.js');
const authorFields = user => ['admin', 'teacher'].includes(user?.role) ? 'name email' : 'name';
const publicPath = (path, full) => {
    const value = path.toObject();
    if (full) return value;
    return { _id: value._id, course: value.course, title: value.title, description: value.description,
        createdBy: value.createdBy ? { _id: value.createdBy._id, name: value.createdBy.name } : null,
        topics: value.topics?.map(topic => ({ _id: topic._id, weekNumber: topic.weekNumber, title: topic.title,
            description: topic.description, objectives: topic.objectives, resources: [] })) };
};

// ================================================================
// TẠO LỘ TRÌNH HỌC TẬP
// POST /api/learning-paths
// Quyền: admin, teacher
// ================================================================
exports.createLearningPath = async (req, res, next) => {
    try {
        const { course, title, description, topics } = req.body;

        if (!course || !title) {
            return res.status(400).json({ message: 'Vui lòng nhập khóa học và tên lộ trình!' });
        }

        await teachingAccess(req.user, course);

        const newPath = new LearningPath({
            course,
            title,
            description: description || '',
            createdBy: req.user.id,
            topics: topics || [],
        });

        await newPath.save();

        const populated = await LearningPath.findById(newPath._id)
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user));

        res.status(201).json({
            message: 'Tạo lộ trình học tập thành công!',
            learningPath: populated,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// LẤY LỘ TRÌNH THEO KHÓA HỌC
// GET /api/learning-paths/course/:courseId
// Quyền: tất cả (đã login)
// ================================================================
exports.getLearningPathByCourse = async (req, res, next) => {
    try {
        const full = req.user && (require('../users/roles.js').isStaff(req.user.role)
            || (req.user.role === 'student' && (await require('../enrollments/access.js').accessible(req.user.id)).courses.includes(String(req.params.courseId))));
        const paths = await LearningPath.find({ course: req.params.courseId })
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user))
            .sort({ createdAt: -1 });

        res.json({
            total: paths.length,
            learningPaths: paths.map(path => publicPath(path, full)),
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// LẤY TẤT CẢ LỘ TRÌNH
// GET /api/learning-paths
// Quyền: tất cả (đã login)
// ================================================================
exports.getAllLearningPaths = async (req, res, next) => {
    try {
        const filter = require('../users/roles.js').isStaff(req.user.role) ? {}
            : { course: { $in: req.user.role === 'student' ? (await require('../enrollments/access.js').accessible(req.user.id)).courses : [] } };
        const paths = await LearningPath.find(filter)
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user))
            .sort({ createdAt: -1 });

        res.json({
            total: paths.length,
            learningPaths: paths,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// XEM CHI TIẾT LỘ TRÌNH
// GET /api/learning-paths/:id
// Quyền: tất cả (đã login)
// ================================================================
exports.getLearningPathById = async (req, res, next) => {
    try {
        const path = await LearningPath.findById(req.params.id)
            .populate('course', 'title price duration description')
            .populate('createdBy', authorFields(req.user));

        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        if (!await require('../enrollments/access.js').courseAccess(req, res, path.course)) return;

        res.json(path);
    } catch (error) {
        next(error);
    }
};

// ================================================================
// CẬP NHẬT LỘ TRÌNH
// PUT /api/learning-paths/:id
// Quyền: admin, teacher
// ================================================================
exports.updateLearningPath = async (req, res, next) => {
    try {
        const { title, description, topics } = req.body;

        const path = await LearningPath.findById(req.params.id);
        if (!path) return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        await teachingAccess(req.user, path.course);

        const updatedPath = await LearningPath.findByIdAndUpdate(
            req.params.id,
            { title, description, topics },
            { new: true, runValidators: true }
        )
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user));

        if (!updatedPath) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        res.json({
            message: 'Cập nhật lộ trình thành công!',
            learningPath: updatedPath,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// XÓA LỘ TRÌNH
// DELETE /api/learning-paths/:id
// Quyền: admin
// ================================================================
exports.deleteLearningPath = async (req, res, next) => {
    try {
        const path = await LearningPath.findByIdAndDelete(req.params.id);

        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        res.json({ message: 'Xóa lộ trình thành công!' });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// THÊM CHỦ ĐỀ VÀO LỘ TRÌNH
// POST /api/learning-paths/:id/topics
// Quyền: admin, teacher
// ================================================================
exports.addTopic = async (req, res, next) => {
    try {
        const { weekNumber, title, description, objectives, resources } = req.body;

        if (!weekNumber || !title) {
            return res.status(400).json({ message: 'Vui lòng nhập số tuần và tên chủ đề!' });
        }

        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        await teachingAccess(req.user, path.course);

        // Thêm chủ đề mới
        path.topics.push({
            weekNumber,
            title,
            description: description || '',
            objectives: objectives || [],
            resources: resources || [],
        });

        // Sắp xếp lại theo weekNumber
        path.topics.sort((a, b) => a.weekNumber - b.weekNumber);

        await path.save();

        const populated = await LearningPath.findById(path._id)
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user));

        res.status(201).json({
            message: 'Thêm chủ đề thành công!',
            learningPath: populated,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// SỬA CHỦ ĐỀ TRONG LỘ TRÌNH
// PUT /api/learning-paths/:id/topics/:topicId
// Quyền: admin, teacher
// ================================================================
exports.updateTopic = async (req, res, next) => {
    try {
        const { weekNumber, title, description, objectives, resources } = req.body;

        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        await teachingAccess(req.user, path.course);

        // Tìm chủ đề cần sửa
        const topic = path.topics.id(req.params.topicId);
        if (!topic) {
            return res.status(404).json({ message: 'Không tìm thấy chủ đề!' });
        }

        // Cập nhật các trường
        if (weekNumber !== undefined) topic.weekNumber = weekNumber;
        if (title !== undefined) topic.title = title;
        if (description !== undefined) topic.description = description;
        if (objectives !== undefined) topic.objectives = objectives;
        if (resources !== undefined) topic.resources = resources;

        // Sắp xếp lại theo weekNumber
        path.topics.sort((a, b) => a.weekNumber - b.weekNumber);

        await path.save();

        const populated = await LearningPath.findById(path._id)
            .populate('course', 'title price duration')
            .populate('createdBy', authorFields(req.user));

        res.json({
            message: 'Cập nhật chủ đề thành công!',
            learningPath: populated,
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// XÓA CHỦ ĐỀ KHỎI LỘ TRÌNH
// DELETE /api/learning-paths/:id/topics/:topicId
// Quyền: admin, teacher
// ================================================================
exports.removeTopic = async (req, res, next) => {
    try {
        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        await teachingAccess(req.user, path.course);

        const topic = path.topics.id(req.params.topicId);
        if (!topic) {
            return res.status(404).json({ message: 'Không tìm thấy chủ đề!' });
        }

        // Xóa chủ đề bằng pull
        path.topics.pull(req.params.topicId);
        await path.save();

        res.json({ message: 'Xóa chủ đề thành công!' });
    } catch (error) {
        next(error);
    }
};
