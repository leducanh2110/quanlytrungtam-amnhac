// Match the Vietnamese client-side search without interpreting input as regex.
// Both composed (NFC) and decomposed Unicode input are supported.
const groups = {
    a: 'aàáảãạăằắẳẵặâầấẩẫậ', e: 'eèéẻẽẹêềếểễệ', i: 'iìíỉĩị',
    o: 'oòóỏõọôồốổỗộơờớởỡợ', u: 'uùúủũụưừứửữự', y: 'yỳýỷỹỵ', d: 'dđ',
};
module.exports = text => {
    if (typeof text !== 'string' || text.length > 200) throw Object.assign(new Error('Từ khóa tìm kiếm tối đa 200 ký tự.'), { status: 400 });
    return Array.from(text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('vi').replace(/đ/g, 'd').trim())
        .map(char => groups[char] ? `[${groups[char]}][\u0300-\u036f]*` : char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
};
