const Course = require('../models/Course');
exports.createCourse = async (req, res) => {
    try {
        const newCourse = new Course(req.body);
        await newCourse.save();
        res.status(201).json(newCourse);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
// Thêm hàm lấy danh sách khóa học
exports.getAllCourses = async (req, res) => {
    const courses = await Course.find();
    res.json(courses);
};

// Sửa khóa học
exports.updateCourse = async (req, res) => {
    try {
        const updatedCourse = await Course.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updatedCourse);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Xóa khóa học
exports.deleteCourse = async (req, res) => {
    try {
        await Course.findByIdAndDelete(req.params.id);
        res.json({ message: "Xóa khóa học thành công!" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};