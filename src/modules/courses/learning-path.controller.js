const LearningPath = require('./learning-path.model.js');

// ================================================================
// TẠO LỘ TRÌNH HỌC TẬP
// POST /api/learning-paths
// Quyền: admin, teacher
// ================================================================
exports.createLearningPath = async (req, res) => {
    try {
        const { course, title, description, topics } = req.body;

        if (!course || !title) {
            return res.status(400).json({ message: 'Vui lòng nhập khóa học và tên lộ trình!' });
        }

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
            .populate('createdBy', 'name email');

        res.status(201).json({
            message: 'Tạo lộ trình học tập thành công!',
            learningPath: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY LỘ TRÌNH THEO KHÓA HỌC
// GET /api/learning-paths/course/:courseId
// Quyền: tất cả (đã login)
// ================================================================
exports.getLearningPathByCourse = async (req, res) => {
    try {
        const full = req.user && (req.user.role !== 'student'
            || (await require('../tuition/access.js').accessible(req.user.id)).courses.includes(String(req.params.courseId)));
        const paths = await LearningPath.find({ course: req.params.courseId })
            .populate('course', 'title price duration')
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: paths.length,
            learningPaths: paths.map(path => {
                const value = path.toObject();
                return full ? value : { ...value, topics: value.topics?.map(topic => ({ ...topic, resources: [] })) };
            }),
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY TẤT CẢ LỘ TRÌNH
// GET /api/learning-paths
// Quyền: tất cả (đã login)
// ================================================================
exports.getAllLearningPaths = async (req, res) => {
    try {
        const filter = req.user.role === 'student'
            ? { course: { $in: (await require('../tuition/access.js').accessible(req.user.id)).courses } } : {};
        const paths = await LearningPath.find(filter)
            .populate('course', 'title price duration')
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: paths.length,
            learningPaths: paths,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM CHI TIẾT LỘ TRÌNH
// GET /api/learning-paths/:id
// Quyền: tất cả (đã login)
// ================================================================
exports.getLearningPathById = async (req, res) => {
    try {
        const path = await LearningPath.findById(req.params.id)
            .populate('course', 'title price duration description')
            .populate('createdBy', 'name email');

        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        if (!await require('../tuition/access.js').courseAccess(req, res, path.course)) return;

        res.json(path);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT LỘ TRÌNH
// PUT /api/learning-paths/:id
// Quyền: admin, teacher
// ================================================================
exports.updateLearningPath = async (req, res) => {
    try {
        const { title, description, topics } = req.body;

        const updatedPath = await LearningPath.findByIdAndUpdate(
            req.params.id,
            { title, description, topics },
            { new: true, runValidators: true }
        )
            .populate('course', 'title price duration')
            .populate('createdBy', 'name email');

        if (!updatedPath) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        res.json({
            message: 'Cập nhật lộ trình thành công!',
            learningPath: updatedPath,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA LỘ TRÌNH
// DELETE /api/learning-paths/:id
// Quyền: admin
// ================================================================
exports.deleteLearningPath = async (req, res) => {
    try {
        const path = await LearningPath.findByIdAndDelete(req.params.id);

        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        res.json({ message: 'Xóa lộ trình thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// THÊM CHỦ ĐỀ VÀO LỘ TRÌNH
// POST /api/learning-paths/:id/topics
// Quyền: admin, teacher
// ================================================================
exports.addTopic = async (req, res) => {
    try {
        const { weekNumber, title, description, objectives, resources } = req.body;

        if (!weekNumber || !title) {
            return res.status(400).json({ message: 'Vui lòng nhập số tuần và tên chủ đề!' });
        }

        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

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
            .populate('createdBy', 'name email');

        res.status(201).json({
            message: 'Thêm chủ đề thành công!',
            learningPath: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// SỬA CHỦ ĐỀ TRONG LỘ TRÌNH
// PUT /api/learning-paths/:id/topics/:topicId
// Quyền: admin, teacher
// ================================================================
exports.updateTopic = async (req, res) => {
    try {
        const { weekNumber, title, description, objectives, resources } = req.body;

        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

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
            .populate('createdBy', 'name email');

        res.json({
            message: 'Cập nhật chủ đề thành công!',
            learningPath: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA CHỦ ĐỀ KHỎI LỘ TRÌNH
// DELETE /api/learning-paths/:id/topics/:topicId
// Quyền: admin, teacher
// ================================================================
exports.removeTopic = async (req, res) => {
    try {
        const path = await LearningPath.findById(req.params.id);
        if (!path) {
            return res.status(404).json({ message: 'Không tìm thấy lộ trình!' });
        }

        const topic = path.topics.id(req.params.topicId);
        if (!topic) {
            return res.status(404).json({ message: 'Không tìm thấy chủ đề!' });
        }

        // Xóa chủ đề bằng pull
        path.topics.pull(req.params.topicId);
        await path.save();

        res.json({ message: 'Xóa chủ đề thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
