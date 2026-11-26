const mongoose = require('mongoose');
const Course = require('./model.js');
const Class = require('../classes/model.js');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

// Creating a path does not confer authority over its course. Authority follows
// the current course assignment or a class the teacher actually teaches.
module.exports = async (user, courseId) => {
    const id = String(courseId?._id || courseId || '');
    if (!mongoose.isObjectIdOrHexString(id)) fail(400, 'ID khóa học không hợp lệ.');
    const course = await Course.findById(id).select('teacherId');
    if (!course) fail(404, 'Không tìm thấy khóa học.');
    if (user.role === 'admin') return;
    if (user.role === 'teacher' && (String(course.teacherId) === String(user.id)
        || await Class.exists({ course: id, teacher: user.id }))) return;
    fail(403, 'Bạn chỉ được quản lý lộ trình của khóa học mình phụ trách.');
};
