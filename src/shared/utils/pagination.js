const fail = () => { throw Object.assign(new Error('Phân trang không hợp lệ: page từ 1 đến 100000, limit từ 1 đến 100.'), { status: 400 }); };
const parse = query => {
    if (query.page === undefined && query.limit === undefined) return null;
    const value = (raw, fallback, maximum) => {
        if (raw === undefined) return fallback;
        if (!['string', 'number'].includes(typeof raw) || !/^[1-9]\d*$/.test(String(raw))) fail();
        const number = Number(raw); if (!Number.isSafeInteger(number) || number > maximum) fail();
        return number;
    };
    return { page: value(query.page, 1, 100000), limit: value(query.limit, 20, 100) };
};
const apply = (query, paging) => paging ? query.skip((paging.page - 1) * paging.limit).limit(paging.limit) : query;
const info = (paging, total) => paging ? { ...paging, totalPages: Math.ceil(total / paging.limit) } : {};
module.exports = { parse, apply, info };
