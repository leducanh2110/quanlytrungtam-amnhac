const Instructor = require('./instructor.model.js');
const teachers = require('../users/teacher-directory.js');

// The About page and course details expose the same editable public profile.
const publicProfile = item => Object.fromEntries(['_id', 'image', 'name', 'specialty', 'biography']
    .filter(key => item[key] !== undefined).map(key => [key, item[key]]));

async function forTeacher(teacherId) {
    if (!teacherId) return null;
    const profiles = await Instructor.find({ isVisible: true, $or: [{ teacherId }, { teacherId: null }] })
        .sort({ order: 1, createdAt: 1, _id: 1 });
    // Includes legacy text-only profiles only when their name resolves uniquely,
    // using the same rules as About us. Stored IDs resolve to their own account.
    const resolved = await teachers.resolve(profiles, 'name');
    const profile = resolved.find(item => !item.teacherNeedsSelection && item.isVisible !== false && item.teacherId === String(teacherId));
    return profile ? publicProfile(profile) : null;
}

module.exports = { publicProfile, forTeacher };
