const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const TabProduct = require('./model.js');
const Checkout = require('../payments/checkout.model.js');
const payments = require('../payments/service.js');
const tabPurchases = require('./purchases.js');
const { checkoutOwner, ownsCheckout } = require('../payments/ownership.js');
const { directory } = require('./upload.js');
const endpoint = fn => async (req, res, next) => {
    try { await fn(req, res); } catch (error) {
        if (error.status) res.status(error.status);
        next(error);
    }
};
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const productPublic = product => ({ _id: product._id, title: product.title,
    description: product.description, image: product.image || '', category: product.category, price: product.price, active: product.active });
const guestOrder = order => ({ ...payments.serializeCheckout(order),
    productTitle: tabPurchases.itemsOf(order).map(item => item.title).join(', '),
    customerEmail: order.customerEmail || order.student?.email, customerName: order.customerName || order.student?.name });
const tokenHash = req => {
    const token = req.get('X-Order-Token');
    return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? hash(token) : null;
};
const authorizedOrder = req => {
    const owner = checkoutOwner(req);
    return owner ? Checkout.findOne({ _id: req.params.id, kind: 'digital', ...owner })
        .select('+digitalDelivery +digitalItems') : Promise.resolve(null);
};

exports.list = endpoint(async (req, res) => {
    res.json((await TabProduct.find({ active: true }).sort({ createdAt: -1 })).map(productPublic));
});
exports.adminList = endpoint(async (req, res) => {
    res.json(await TabProduct.find().select('+tabFilename +demoVideoUrl').sort({ createdAt: -1 }));
});
exports.save = endpoint(async (req, res) => {
    let image, previousImage, saved = false;
    try {
        const { title, description, category, price, demoVideoUrl, active } = req.body;
        const product = req.params.id ? await TabProduct.findById(req.params.id).select('+tabFilename +demoVideoUrl') : new TabProduct();
        if (!product) return res.status(404).json({ message: 'Không tìm thấy sản phẩm.' });
        if (!req.params.id && !req.imageFile) return res.status(400).json({ message: 'Vui lòng thêm ảnh đại diện cho tab / bản nhạc.' });
        product.title = title;
        product.description = description || '';
        product.category = category;
        product.price = price;
        product.demoVideoUrl = demoVideoUrl;
        product.active = active !== false && active !== 'false';
        if (req.file) product.tabFilename = req.file.filename;
        await product.validate();
        if (req.imageFile) {
            previousImage = product.image;
            image = await require('./images.js').save({ buffer: await fs.promises.readFile(req.imageFile.path), mimetype: req.imageFile.mimetype });
            product.image = image;
        }
        if (req.file) await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
        await product.save();
        saved = true;
        if (image && previousImage && previousImage !== image) await require('./images.js').remove(previousImage);
        // Older files stay private for previously purchased order snapshots.
        res.status(req.params.id ? 200 : 201).json(productPublic(product));
    } finally {
        if (!saved && image) await require('./images.js').remove(image);
        for (const file of [req.imageFile, ...(!saved && req.file ? [req.file] : [])].filter(Boolean)) await fs.promises.unlink(file.path).catch(() => {});
    }
});

exports.createOrder = endpoint(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const guestTokenHash = tokenHash(req);
    if (!guestTokenHash) return res.status(400).json({ message: 'Phiên mua hàng không hợp lệ. Vui lòng tải lại trang.' });
    const { productId, productIds, email, name } = req.body;
    const ids = tabPurchases.normalizeIds(productIds || [productId]);
    const sameOrder = order => order.kind === 'digital' && order.customerEmail === email.trim()
        && tabPurchases.itemsOf(order).map(item => String(item.product?._id || item.product)).sort().join(',') === ids.join(',');
    let order = await Checkout.findOne({ guestTokenHash }).select('+digitalDelivery +digitalItems');
    if (order) {
        if (!ownsCheckout(order, req)) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        order = await require('../payments/expiry.js').expire(order);
        if (!sameOrder(order)) {
            return res.status(409).json({ message: 'Thông tin đã được chốt cho đơn này. Vui lòng tạo đơn mới nếu cần thay đổi.' });
        }
        return res.json(guestOrder(order));
    }
    const digitalItems = await tabPurchases.snapshot(ids);
    const amount = digitalItems.reduce((sum, item) => sum + item.price, 0);
    if (!Number.isSafeInteger(amount)) throw Object.assign(new Error('Tổng tiền vượt giới hạn.'), { status: 400 });
    const config = payments.paymentConfig();
    try {
        const single = digitalItems[0];
        order = await Checkout.create({ kind: 'digital', ...(ids.length === 1 ? { product: single.product } : {}),
            ...(req.user ? { student: req.user.id } : {}),
            customerEmail: email.trim(), customerName: name?.trim() || '', guestTokenHash,
            reference: payments.code(), amount, originalAmount: amount, ...config,
            lineItems: tabPurchases.publicItems({ digitalItems }),
            ...(productId ? { digitalDelivery: { title: single.title, tabFilename: single.tabFilename,
                demoVideoUrl: single.demoVideoUrl, token: single.token } } : { digitalItems }),
            ...(amount === 0 ? { status: 'paid', paidAt: new Date() } : {}),
        });
    } catch (error) {
        if (error.code !== 11000) throw error;
        order = await Checkout.findOne({ guestTokenHash }).select('+digitalDelivery +digitalItems');
        if (!order) throw error;
        if (!ownsCheckout(order, req)) return res.status(404).json({ message: 'Không tìm thấy đơn của bạn.' });
        if (!sameOrder(order)) {
            return res.status(409).json({ message: 'Phiên mua hàng đã được dùng cho đơn khác.' });
        }
    }
    res.status(201).json(guestOrder(order));
});
exports.status = endpoint(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    let order = await authorizedOrder(req);
    if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn hoặc thiếu mã truy cập của trình duyệt này.' });
    order = await require('../payments/expiry.js').expire(order);
    res.set('Cache-Control', 'no-store');
    res.json(guestOrder(order));
});
exports.resend = endpoint(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const order = await authorizedOrder(req);
    if (!order || order.status !== 'paid') return res.status(404).json({ message: 'Không tìm thấy đơn đã thanh toán.' });
    if (order.emailSentAt && Date.now() - order.emailSentAt.getTime() < 60000) {
        return res.status(429).json({ message: 'Vui lòng đợi một phút trước khi gửi lại.' });
    }
    await require('../payments/mail-delivery.js').queueResend(order);
    res.json({ message: 'Hệ thống sẽ gửi lại tab/bản nhạc và video tới email đã mua.' });
});
exports.download = endpoint(async (req, res) => {
    const token = req.query.token;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return res.status(404).json({ message: 'Liên kết không hợp lệ.' });
    const product = req.query.item;
    if (product !== undefined && (typeof product !== 'string' || !/^[a-f0-9]{24}$/i.test(product))) return res.status(404).json({ message: 'Liên kết không hợp lệ.' });
    const order = await Checkout.findOne({ _id: req.params.id, status: 'paid',
        ...(product ? { kind: { $in: ['digital', 'cart'] }, digitalItems: { $elemMatch: { product, token } } }
            : { kind: 'digital', 'digitalDelivery.token': token }),
    }).select('+digitalDelivery +digitalItems');
    if (!order) return res.status(404).json({ message: 'Liên kết không hợp lệ hoặc đơn chưa thanh toán.' });
    const items = tabPurchases.itemsOf(order);
    const index = product ? items.findIndex(item => String(item.product) === product && item.token === token) : 0;
    const item = items[index];
    if (!item) return res.status(404).json({ message: 'Liên kết không hợp lệ.' });
    res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    if (req.params.asset === 'video') return res.redirect(item.demoVideoUrl);
    if (req.params.asset !== 'tab') return res.status(404).json({ message: 'Không tìm thấy tài liệu.' });
    const filename = path.basename(item.tabFilename);
    const location = path.join(directory, filename);
    const objects = require('../../shared/storage/objects.js');
    if (objects.enabled()) {
        res.attachment(tabPurchases.filenameFor(order, item, index));
        if (await objects.redirect(req, res, location)) return;
    }
    if (!fs.existsSync(location)) return res.status(404).json({ message: 'Tài liệu tạm thời không khả dụng. Vui lòng liên hệ admin.' });
    res.download(location, tabPurchases.filenameFor(order, item, index));
});
exports.adminOrders = endpoint(async (req, res) => {
    const orders = await Checkout.find({ ready: { $ne: false }, $or: [{ kind: 'digital' }, { kind: 'cart', 'digitalItems.0': { $exists: true } }] })
        .select('+digitalDelivery +digitalItems').populate('student', 'name email').sort({ createdAt: -1 }).limit(500);
    res.json(orders.map(order => ({ ...guestOrder(order), emailAttempts: order.emailAttempts })));
});
module.exports.productPublic = productPublic;
