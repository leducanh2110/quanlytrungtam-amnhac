const Category = require('./category.model.js');
const Course = require('./model.js');

const endpoint = fn => async (req, res, next) => {
    try { await fn(req, res); } catch (error) { next(error); }
};

exports.getAll = endpoint(async (req, res) => {
    const categories = await Category.find().sort({ order: 1, name: 1 });
    res.json(categories);
});

exports.create = endpoint(async (req, res) => {
    const { name, description, order } = req.body;
    const category = new Category({ name, description, order });
    await category.save();
    res.status(201).json(category);
});

exports.update = endpoint(async (req, res) => {
    const category = await Category.findById(req.params.id);
    if (!category) return res.status(404).json({ message: 'Không tìm thấy danh mục.' });
    for (const field of ['name', 'description', 'order']) {
        if (req.body[field] !== undefined) category[field] = req.body[field];
    }
    await category.save();
    res.json(category);
});

exports.delete = endpoint(async (req, res) => {
    const category = await Category.findById(req.params.id);
    if (!category) return res.status(404).json({ message: 'Không tìm thấy danh mục.' });
    const courseCount = await Course.countDocuments({ category: category._id });
    if (courseCount > 0) {
        return res.status(400).json({
            message: `Không thể xóa danh mục đang có ${courseCount} khóa học. Hãy chuyển các khóa học sang danh mục khác trước.`,
        });
    }
    await Category.findByIdAndDelete(category._id);
    res.json({ message: 'Xóa danh mục thành công.' });
});
