const Enrollment = require('../enrollments/model.js');
require('../courses/model.js'); // Register the model used by both course populations.
const id = value => String(value?._id || value || '');
const courseInfo = value => value?._id ? { _id: value._id, title: value.title || 'Khóa học đã ngừng cung cấp' } : { _id: null, title: 'Khóa học đã ngừng cung cấp' };

// Load associations in bulk. Each student's maps are separate, including when
// multiple students buy the same course or the user list is search-filtered.
module.exports = async studentIds => {
    if (!studentIds.length) return new Map();
    const summaries = new Map(studentIds.map(student => [id(student), { hasEnrollment: false, courses: new Map() }]));
    const enrollments = await Enrollment.find({ student: { $in: studentIds }, enrollmentType: 'online_self_paced', status: { $in: ['pending', 'confirmed'] } })
        .select('student course enrollmentType status activatedAt').populate('course', 'title').lean();
    const addCourse = (summary, course, fallback) => {
        const info = courseInfo(course), key = id(course) || fallback;
        if (!summary.courses.has(key)) summary.courses.set(key, { ...info, registrations: [] });
        return summary.courses.get(key);
    };
    for (const enrollment of enrollments) {
        const summary = summaries.get(id(enrollment.student));
        if (!summary) continue;
        summary.hasEnrollment = true;
        addCourse(summary, enrollment.course, `enrollment:${id(enrollment)}`).registrations.push({
            _id: enrollment._id, enrollmentType: enrollment.enrollmentType, status: enrollment.status,
            activated: !!enrollment.activatedAt,
        });
    }
    return new Map([...summaries].map(([student, summary]) => [student, {
        hasEnrollment: summary.hasEnrollment,
        learning: { courses: [...summary.courses.values()] },
    }]));
};
