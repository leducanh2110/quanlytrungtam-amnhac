const Settings = require('./settings.model.js');
const Photo = require('./photo.model.js');
const Instructor = require('./instructor.model.js');
const images = require('./images.js');
const endpoint = require('../../shared/utils/endpoint.js');
const teachers = require('../users/teacher-directory.js');

const settingsFields = ['headline', 'introduction', 'teamTitle', 'teamIntroduction'];
const pick = (object, fields) => Object.fromEntries(fields.filter(key => object[key] !== undefined).map(key => [key, object[key]]));
const publicPhoto = item => pick(item, ['_id', 'image', 'caption']);
const { publicProfile: publicInstructor } = require('./instructors.js');
const entities = {
    photos: { Model: Photo, fields: ['caption', 'order', 'isVisible'] },
    instructors: { Model: Instructor, fields: ['specialty', 'biography', 'order', 'isVisible'] },
};

const read = admin => endpoint(async (req, res) => {
    const [settings, photos, instructors] = await Promise.all([
        Settings.findById('main'),
        Photo.find(admin ? {} : { isVisible: true }).sort({ order: 1, createdAt: 1, _id: 1 }),
        Instructor.find(admin ? {} : { isVisible: true }).sort({ order: 1, createdAt: 1, _id: 1 }),
    ]);
    res.set('Cache-Control', 'no-store');
    const resolved = await teachers.resolve(instructors, 'name', admin);
    res.json({ settings: pick(settings || new Settings(), settingsFields),
        photos: admin ? photos : photos.map(publicPhoto), instructors: admin ? resolved : resolved.filter(item => !item.teacherNeedsSelection).map(publicInstructor) });
});
exports.publicPage = read(false);
exports.adminPage = read(true);
exports.updateSettings = endpoint(async (req, res) => {
    const data = pick(req.body, settingsFields);
    if (!Object.keys(data).length) return res.status(400).json({ message: 'Vui lòng nhập nội dung cần cập nhật.' });
    const settings = await Settings.findByIdAndUpdate('main', { $set: data }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
    res.json(pick(settings, settingsFields));
});

for (const [key, { Model, fields }] of Object.entries(entities)) {
    exports[`create_${key}`] = endpoint(async (req, res) => {
        if (!req.file) return res.status(400).json({ message: 'Vui lòng chọn ảnh trước khi lưu.' });
        const teacher = key === 'instructors' ? await teachers.selection(req.body.teacherId) : null;
        const image = await images.save(req.file);
        let item;
        try { item = await Model.create({ ...pick(req.body, fields), ...(teacher ? { teacherId: teacher.teacherId, name: teacher.name } : {}), image }); }
        catch (error) { await images.remove(image); throw error; }
        res.status(201).json(item);
    });
    exports[`update_${key}`] = endpoint(async (req, res) => {
        const data = pick(req.body, fields);
        if (key === 'instructors') {
            if (req.body.teacherId !== undefined) {
                const teacher = await teachers.selection(req.body.teacherId);
                data.teacherId = teacher.teacherId; data.name = teacher.name;
            } else if (req.body.name !== undefined) return res.status(400).json({ message: 'Vui lòng chọn giảng viên từ danh sách, không nhập tên trực tiếp.' });
        }
        if (!Object.keys(data).length && !req.file) return res.status(400).json({ message: 'Vui lòng nhập thông tin cần cập nhật.' });
        let image, previousImage;
        if (req.file) {
            const previous = await Model.findById(req.params.id).select('image');
            if (!previous) return res.status(404).json({ message: 'Không tìm thấy nội dung.' });
            previousImage = previous.image;
            image = await images.save(req.file); data.image = image;
        }
        let item;
        try {
            item = image ? await Model.findOneAndUpdate({ _id: req.params.id, image: previousImage }, { $set: data }, { new: true, runValidators: true })
                : await Model.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
            if (!item && image) throw Object.assign(new Error('Nội dung vừa thay đổi hoặc đã bị xóa. Vui lòng tải lại và thử lại.'), { status: 409 });
        } catch (error) { if (image) await images.remove(image); throw error; }
        if (!item) return res.status(404).json({ message: 'Không tìm thấy nội dung.' });
        if (image) await images.remove(previousImage);
        res.json(item);
    });
    exports[`delete_${key}`] = endpoint(async (req, res) => {
        const item = await Model.findByIdAndDelete(req.params.id);
        if (!item) return res.status(404).json({ message: 'Không tìm thấy nội dung.' });
        await images.remove(item.image);
        res.json({ message: 'Đã xóa nội dung giới thiệu.' });
    });
}
