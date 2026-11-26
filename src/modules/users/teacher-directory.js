const mongoose = require('mongoose');
const User = require('./model.js');
const fail = message => Object.assign(new Error(message), { status: 400 });
const plain = doc => typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
const normalized = name => typeof name === 'string' ? name.trim().normalize('NFC').toLocaleLowerCase('vi') : '';

async function selection(id, allowEmpty = false) {
    if (allowEmpty && (id === '' || id === null)) return { teacherId: null, name: '' };
    if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) throw fail('Vui lòng chọn giảng viên từ danh sách.');
    const teacher = await User.findOne({ _id: id, role: 'teacher' }).select('_id name');
    if (!teacher) throw fail('Giảng viên không tồn tại hoặc tài khoản không còn là giảng viên. Vui lòng chọn lại.');
    return { teacherId: teacher._id, name: teacher.name };
}

// Resolve names at read time so account renames are reflected everywhere. Old
// text-only records can match a unique, exact name, never an ambiguous person.
async function resolve(records, nameField, keepLegacy = false) {
    const rows = records.map(plain);
    if (!rows.some(row => row.teacherId || row[nameField])) return rows;
    const legacy = rows.some(row => !row.teacherId && row[nameField]);
    const ids = [...new Set(rows.filter(row => row.teacherId).map(row => String(row.teacherId)))];
    const teachers = await User.find({ role: 'teacher', ...(!legacy ? { _id: { $in: ids } } : {}) }).select('_id name');
    const byId = new Map(teachers.map(item => [String(item._id), item]));
    const byName = new Map();
    for (const item of teachers) {
        const name = normalized(item.name);
        byName.set(name, byName.has(name) ? null : item);
    }
    return rows.map(row => {
        const teacher = row.teacherId ? byId.get(String(row.teacherId)) : byName.get(normalized(row[nameField]));
        return { ...row, teacherId: teacher ? String(teacher._id) : null,
            [nameField]: teacher?.name || (keepLegacy ? row[nameField] : '') || '', teacherNeedsSelection: !teacher };
    });
}
module.exports = { selection, resolve };
