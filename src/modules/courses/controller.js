const Course = require('./model.js');
const Category = require('./category.model.js');
const Class = require('../classes/model.js');
const Enrollment = require('../enrollments/model.js');
const mongoose = require('mongoose');
const { uniqueSlug } = require('./slugs.js');
const courseImages = require('./images.js');
const courseTrials = require('./trials.js');
const teachers = require('../users/teacher-directory.js');
const aboutInstructors = require('../about/instructors.js');

const endpoint = fn => async (req, res, next) => {
    try { await fn(req, res); } catch (error) { next(error); }
};
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const courseFields = ['title', 'description', 'price', 'duration', 'onlineFormats', 'lessons', 'category'];
const courseData = body => Object.fromEntries(courseFields.filter(field => body[field] !== undefined)
    .map(field => [field, body[field]]));
const courseTeacher = async body => {
    if (body.teacherId !== undefined) {
        const teacher = await teachers.selection(body.teacherId, true);
        return { teacherId: teacher.teacherId, teacherName: teacher.name };
    }
    if (body.teacherName !== undefined) throw Object.assign(new Error('Vui lòng chọn giảng viên từ danh sách, không nhập tên trực tiếp.'), { status: 400 });
    return {};
};

exports.createCourse = endpoint(async (req, res) => {
    if (req.body.category && !await Category.exists({ _id: req.body.category })) {
        return res.status(400).json({ message: 'Danh mục không tồn tại.' });
    }
    if (!req.file) return res.status(400).json({ message: 'Vui lòng thêm ảnh đại diện cho khóa học.' });
    const teacher = await courseTeacher(req.body);
    const image = await courseImages.save(req.file);
    let course;
    try {
        course = new Course({ ...courseData(req.body), ...teacher, image });
        for (let attempt = 0; attempt < 5; attempt++) {
            course.slug = await uniqueSlug(course.title, course._id);
            try { await course.save(); break; }
            catch (error) { if (error.code !== 11000 || !error.keyValue?.slug || attempt === 4) throw error; }
        }
    } catch (error) { await courseImages.remove(image); throw error; }
    await course.populate('category', 'name slug');
    res.status(201).json(course);
});

exports.getAllCourses = endpoint(async (req, res) => {
    const pagination = require('../../shared/utils/pagination.js'), paging = pagination.parse(req.query);
    const { search, category, minPrice, maxPrice, sort } = req.query;
    const filter = {};
    if (search) {
        const pattern = { $regex: escapeRegex(search), $options: 'i' };
        filter.$or = [{ title: pattern }, { description: pattern }];
    }
    if (category) filter.category = category;
    if (minPrice !== undefined && minPrice !== '') filter.price = { $gte: Number(minPrice) };
    if (maxPrice !== undefined && maxPrice !== '') filter.price = { ...filter.price, $lte: Number(maxPrice) };
    const sortOptions = {
        price_asc: { price: 1, _id: 1 },
        price_desc: { price: -1, _id: -1 },
        newest: { createdAt: -1, _id: -1 },
    };
    const optionsOnly = req.query.view === 'options';
    const query = Course.find(filter).sort(sortOptions[sort] || sortOptions.newest);
    if (optionsOnly) query.select('title'); else query.populate('category', 'name slug');
    const [courses, total] = await Promise.all([pagination.apply(query, paging).lean(), paging ? Course.countDocuments(filter) : null]);
    const resolved = optionsOnly ? courses : await teachers.resolve(courses, 'teacherName');
    res.json(paging ? { courses: resolved, total, ...pagination.info(paging, total) } : resolved);
});

exports.getCourseById = endpoint(async (req, res) => {
    const query = mongoose.isObjectIdOrHexString(req.params.id) ? Course.findById(req.params.id) : Course.findOne({ slug: req.params.id });
    const course = await query.populate('category', 'name slug');
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học' });
    const resolved = (await teachers.resolve([course], 'teacherName'))[0];
    res.json({ ...resolved, instructorProfile: await aboutInstructors.forTeacher(resolved.teacherId) });
});

exports.updateCourse = endpoint(async (req, res) => {
    if (req.body.category && !await Category.exists({ _id: req.body.category })) {
        return res.status(400).json({ message: 'Danh mục không tồn tại.' });
    }
    const data = { ...courseData(req.body), ...await courseTeacher(req.body) };
    let previousImage, image;
    if (req.file) {
        const previous = await Course.findById(req.params.id).select('image');
        if (!previous) return res.status(404).json({ message: 'Không tìm thấy khóa học!' });
        previousImage = previous.image || '';
        image = await courseImages.save(req.file);
        data.image = image;
    }
    let course;
    try {
        for (let attempt = 0; attempt < 5; attempt++) {
            if (data.title !== undefined) data.slug = await uniqueSlug(data.title, req.params.id);
            try {
                course = image
                    ? await Course.findOneAndUpdate({ _id: req.params.id, image: previousImage || { $in: ['', null] } }, data, { new: true, runValidators: true })
                    : await Course.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true }).populate('category', 'name slug');
                break;
            } catch (error) { if (error.code !== 11000 || !error.keyValue?.slug || attempt === 4) throw error; }
        }
        if (!course && image) throw Object.assign(new Error('Ảnh khóa học vừa được thay đổi hoặc khóa học đã bị xóa. Vui lòng tải lại và thử lại.'), { status: 409 });
    } catch (error) { if (image) await courseImages.remove(image); throw error; }
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học!' });
    if (image) {
        await courseImages.remove(previousImage);
        await course.populate('category', 'name slug');
    }
    res.json(course);
});

exports.deleteCourse = endpoint(async (req, res) => {
    const courseId = req.params.id;
    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học!' });

    const classCount = await Class.countDocuments({ course: courseId });
    if (classCount > 0) {
        return res.status(400).json({
            message: `Không thể xóa! Khóa học này đang có ${classCount} lớp học liên quan. Vui lòng xóa các lớp trước.`,
        });
    }
    const enrollmentCount = await Enrollment.countDocuments({ course: courseId });
    if (enrollmentCount > 0) {
        return res.status(400).json({
            message: `Không thể xóa! Khóa học này có ${enrollmentCount} đăng ký liên quan. Vui lòng xử lý các đăng ký trước.`,
        });
    }
    if (await require('../materials/model.js').exists({ course: courseId }) || await require('./learning-path.model.js').exists({ course: courseId })) {
        return res.status(400).json({ message: 'Khóa học còn tài liệu hoặc lộ trình. Vui lòng xử lý các liên kết trước khi xóa.' });
    }
    const deleted = await Course.findByIdAndDelete(courseId).select('+trialVideo +lessons');
    for (const lesson of deleted?.lessons || []) await require('../lectures/storage.js').remove(lesson.videoFile?.filename);
    await courseTrials.remove(deleted?.trialVideo?.filename);
    await courseImages.remove(deleted?.image || course.image);
    res.json({ message: 'Xóa khóa học thành công!' });
});
