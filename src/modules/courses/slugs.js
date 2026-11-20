const Course = require('./model.js');
const slugify = require('../../shared/utils/slugify.js');

const uniqueSlug = async (title, id) => {
    let base = slugify(title) || 'khoa-hoc';
    if (/^[a-f0-9]{24}$/i.test(base)) base += '-khoa-hoc';
    let candidate = base, suffix = 2;
    while (await Course.exists({ slug: candidate, ...(id ? { _id: { $ne: id } } : {}) })) candidate = `${base}-${suffix++}`;
    return candidate;
};

const backfill = async () => {
    const missing = { $or: [{ slug: { $exists: false } }, { slug: null }, { slug: '' }] };
    for await (const course of Course.find(missing).select('_id title').cursor()) {
        for (let attempt = 0; attempt < 5; attempt++) {
            try {
                const slug = await uniqueSlug(course.title, course._id);
                await Course.updateOne({ _id: course._id, ...missing }, { $set: { slug } });
                break;
            } catch (error) { if (error.code !== 11000 || attempt === 4) throw error; }
        }
    }
};
module.exports = { uniqueSlug, backfill };
