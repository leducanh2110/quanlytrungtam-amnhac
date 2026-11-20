const Enrollment = require('../enrollments/model.js');
const Class = require('../classes/model.js');
require('../courses/model.js'); // Register the model used by both course populations.
const id = value => String(value?._id || value || '');
const courseInfo = value => value?._id ? { _id: value._id, title: value.title || 'Khóa học đã ngừng cung cấp' } : { _id: null, title: 'Khóa học đã ngừng cung cấp' };

// Load associations in bulk. Each student's maps are separate, including when
// multiple students attend the same course or the user list is search-filtered.
module.exports = async studentIds => {
    if (!studentIds.length) return new Map();
    const summaries = new Map(studentIds.map(student => [id(student), { hasEnrollment: false, courses: new Map(), classes: new Map() }]));
    const [enrollments, classes] = await Promise.all([
        Enrollment.find({ student: { $in: studentIds }, status: { $in: ['pending', 'confirmed'] } })
            .select('student course classId enrollmentType status activatedAt')
            .populate('course', 'title').populate('classId', 'name').lean(),
        Class.find({ students: { $in: studentIds } }).select('name course students mode status maxStudents')
            .populate('course', 'title').lean(),
    ]);
    const addCourse = (summary, course, fallback) => {
        const info = courseInfo(course), key = id(course) || fallback;
        if (!summary.courses.has(key)) summary.courses.set(key, { ...info, registrations: [], throughClass: false });
        return summary.courses.get(key);
    };
    for (const enrollment of enrollments) {
        const summary = summaries.get(id(enrollment.student));
        if (!summary) continue;
        summary.hasEnrollment = true;
        addCourse(summary, enrollment.course, `enrollment:${id(enrollment)}`).registrations.push({
            _id: enrollment._id, enrollmentType: enrollment.enrollmentType, status: enrollment.status,
            activated: !!enrollment.activatedAt,
            class: enrollment.classId?._id ? { _id: enrollment.classId._id, name: enrollment.classId.name } : null,
        });
    }
    for (const cls of classes) {
        for (const student of cls.students || []) {
            const summary = summaries.get(id(student));
            if (!summary) continue;
            summary.hasEnrollment = true;
            summary.classes.set(id(cls), { _id: cls._id, name: cls.name, course: courseInfo(cls.course),
                mode: cls.mode || 'offline', status: cls.status, oneToOne: cls.maxStudents === 1 });
            addCourse(summary, cls.course, `class:${id(cls)}`).throughClass = true;
        }
    }
    return new Map([...summaries].map(([student, summary]) => [student, {
        hasEnrollment: summary.hasEnrollment,
        learning: { courses: [...summary.courses.values()], classes: [...summary.classes.values()] },
    }]));
};
