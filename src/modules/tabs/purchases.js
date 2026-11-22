const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const TabProduct = require('./model.js');
const { directory } = require('./upload.js');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

// Old single-product orders keep their original snapshot and delivery URL.
const itemsOf = order => order.digitalItems?.length ? order.digitalItems : order.digitalDelivery ? [{
    product: order.product, price: order.originalAmount ?? order.amount,
    title: order.digitalDelivery.title, tabFilename: order.digitalDelivery.tabFilename,
    demoVideoUrl: order.digitalDelivery.demoVideoUrl, token: order.digitalDelivery.token,
}] : [];
const publicItems = order => itemsOf(order).map(item => ({ product: item.product?._id || item.product, title: item.title, price: item.price }));

const normalizeIds = ids => {
    if (!Array.isArray(ids) || !ids.length || ids.length > 30 || ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))) {
        fail(400, 'Vui lòng chọn từ 1 đến 30 tab / bản nhạc hợp lệ.');
    }
    return [...new Set(ids.map(id => id.toLowerCase()))].sort();
};
const snapshot = async ids => {
    const unique = normalizeIds(ids);
    const products = unique.length === 1
        ? [await TabProduct.findOne({ _id: unique[0], active: true }).select('+tabFilename +demoVideoUrl')].filter(Boolean)
        : await TabProduct.find({ _id: { $in: unique }, active: true }).select('+tabFilename +demoVideoUrl');
    const byId = new Map(products.map(product => [String(product._id), product]));
    if (unique.some(id => !byId.has(id))) fail(404, 'Một số tab / bản nhạc đã ngừng bán hoặc không tồn tại. Vui lòng cập nhật giỏ hàng.');
    return Promise.all(unique.map(async id => {
        const product = byId.get(id);
        if (!Number.isSafeInteger(product.price) || product.price < 0) fail(400, 'Giá tab / bản nhạc không hợp lệ.');
        if (!product.tabFilename || !product.demoVideoUrl || !await require('../../shared/storage/objects.js').exists(path.join(directory, path.basename(product.tabFilename)))) {
            fail(503, 'Tài liệu đang được cập nhật. Vui lòng liên hệ admin.');
        }
        return { product: product._id, title: product.title, price: product.price,
            tabFilename: product.tabFilename, demoVideoUrl: product.demoVideoUrl, token: crypto.randomBytes(32).toString('hex') };
    }));
};

const filenameFor = (order, item, index) => `Guitar-${order.reference}${order.digitalItems?.length ? `-${index + 1}` : ''}${path.extname(path.basename(item.tabFilename))}`;
const emailBundle = async order => {
    const items = itemsOf(order);
    if (!items.length || items.some(item => !item.token || !item.tabFilename || !item.demoVideoUrl)) throw new Error('Delivery unavailable');
    const delivery = `${process.env.APP_URL?.replace(/\/$/, '')}/api/tabs/delivery/${order._id}`;
    const attachments = [], warnings = []; let attachmentBytes = 0;
    // One SMTP message, with a combined attachment limit. Every item always has
    // private download + video links, including files too large to attach.
    const sections = [];
    for (const [index, item] of items.entries()) {
        const location = path.join(directory, path.basename(item.tabFilename));
        try {
        const stat = require('../../shared/storage/objects.js').enabled() ? null : fs.statSync(location);
        if (!stat) {
            const result = await require('../../shared/storage/objects.js').attachment(location, filenameFor(order, item, index), 10 * 1024 * 1024 - attachmentBytes);
            if (result.attachment) { attachments.push(result.attachment); attachmentBytes += result.size; }
        } else if (attachmentBytes + stat.size <= 10 * 1024 * 1024) {
            const content = fs.readFileSync(location);
            if (attachmentBytes + content.length <= 10 * 1024 * 1024) {
                attachments.push({ filename: filenameFor(order, item, index), content }); attachmentBytes += content.length;
            }
        }
        } catch {
            // A failed attachment must not withhold activation codes or the
            // other purchased files. Links still enforce the paid-order token.
            warnings.push({ product: item.product, code: 'ATTACHMENT_UNAVAILABLE' });
        }
        const query = `token=${item.token}${order.digitalItems?.length ? `&item=${item.product}` : ''}`;
        sections.push(`${index + 1}. ${item.title}\nTải tab / bản nhạc:\n${delivery}/tab?${query}\nVideo đánh mẫu:\n${delivery}/video?${query}`);
    }
    return { text: `${sections.join('\n\n')}\n\nMỗi sản phẩm đều có liên kết tải tài liệu và xem video ở trên. File nhỏ được đính kèm trong giới hạn tổng 10 MB; dùng liên kết để tải đầy đủ các file còn lại. Bạn không cần đăng nhập để mở các liên kết. Hãy giữ riêng email này.${warnings.length ? '\nMột số file đính kèm tạm thời chưa sẵn sàng. Nếu liên kết tải cũng gặp lỗi, hãy liên hệ admin kèm mã đơn để được hỗ trợ.' : ''}`, attachments, warnings };
};

module.exports = { itemsOf, publicItems, normalizeIds, snapshot, filenameFor, emailBundle };
