const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Coupon = require('../src/modules/payments/coupon.model.js');
const Course = require('../src/modules/courses/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Progress = require('../src/modules/lectures/progress.model.js');
const User = require('../src/modules/users/model.js');
const coupons = require('../src/modules/payments/coupons.js');
const claims = require('../src/modules/payments/claims.js');
const payments = require('../src/modules/payments/service.js');
const preparation = require('../src/modules/payments/preparation.js');
const online = require('../src/modules/enrollments/online.controller.js');
const cart = require('../src/modules/payments/cart.controller.js');
const progress = require('../src/modules/lectures/progress.controller.js');
const profile = require('../src/modules/auth/profile.js');
const orders = require('../src/modules/payments/order.controller.js');
const slugs = require('../src/modules/courses/slugs.js');
const id = () => new mongoose.Types.ObjectId().toString();
const buyer = id(), courseId = id(), enrollmentId = id(), lessonId = id();
const next = error => { throw error; };
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; }, set() { return this; } });
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; },
    skip() { return this; }, limit() { return this; }, then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
const coupon = data => new Coupon({ code: 'GUITAR20', discountType: 'percentage', discountValue: 20, ...data });
beforeEach(() => { require('./helpers/payment-journal.cjs').install(mock); mock.method(preparation, 'prepare', async order => {
    order.ready = true;
    if (order.amount === 0) { order.status = 'paid'; order.paidAt = new Date(); }
    return order;
}); });
beforeEach(() => mock.method(User, 'updateOne', async () => ({})));
afterEach(() => mock.restoreAll());

test('percentage and fixed coupons respect caps, eligible courses and a zero price floor', async () => {
    let current = coupon({ discountValue: 50, maxDiscount: 15000, applicableCourses: [courseId] });
    mock.method(Coupon, 'findOne', async filter => { assert.equal(filter.code, 'GUITAR20'); return current; });
    const courses = [{ _id: courseId, price: 50000 }, { _id: id(), price: 100000 }];
    const result = await coupons.quote(' guitar20 ', buyer, courses);
    assert.equal(result.discount, 15000); assert.equal(result.finalAmount, 135000);
    current = coupon({ discountType: 'fixed', discountValue: 200000, applicableCourses: [courseId] });
    const fixed = await coupons.quote('GUITAR20', buyer, courses);
    assert.equal(fixed.discount, 50000); assert.equal(fixed.finalAmount, 100000);
});

for (const [label, data] of [
    ['disabled', { isActive: false }], ['expired', { endDate: new Date(0) }],
    ['not started', { startDate: new Date('2099-01-01') }], ['exhausted', { usageLimit: 1, usedCount: 1 }],
    ['already used by buyer', { usedBy: [{ user: buyer }] }], ['below minimum', { minOrderAmount: 200000 }],
    ['wrong course', { applicableCourses: [id()] }],
]) test(`coupon validation rejects ${label}`, async () => {
    mock.method(Coupon, 'findOne', async () => coupon(data));
    await assert.rejects(coupons.quote('GUITAR20', buyer, [{ _id: courseId, price: 100000 }]), error => error.status === 400);
});

test('coupon schema rejects invalid percentages, fixed amounts and reversed dates', async () => {
    for (const data of [{ discountValue: 101 }, { discountType: 'fixed', discountValue: 1.5 },
        { startDate: new Date('2026-12-02'), endDate: new Date('2026-12-01') }, { usageLimit: 1, usedCount: 2 }]) {
        await assert.rejects(coupon(data).validate());
    }
});

test('coupon reservation uses atomic limits and only one concurrent buyer can reserve the final use', async () => {
    let count = 0;
    mock.method(Coupon, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter.$and[2].$or[1].$expr.$lt[1], '$usageLimit');
        assert.ok(filter['usedBy.user'].$ne); assert.equal(update.$inc, undefined);
        assert.ok(update.$push.reservations.expiresAt > new Date());
        if (count) return null; count++; return coupon();
    });
    mock.method(Coupon, 'exists', async () => false);
    const results = await Promise.allSettled([coupons.reserve(coupon(), buyer, id()), coupons.reserve(coupon(), id(), id())]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(count, 1);
});

test('single checkout ignores a forged amount, snapshots the coupon and treats a fully discounted course as paid', async () => {
    mock.method(Enrollment, 'findOne', async () => ({ _id: enrollmentId, course: courseId, status: 'pending', enrollmentType: 'online_self_paced' }));
    mock.method(Checkout, 'findOne', async () => null);
    mock.method(Course, 'findById', async () => ({ price: 100000 }));
    mock.method(Coupon, 'findOne', async () => coupon({ discountType: 'fixed', discountValue: 150000 }));
    mock.method(Coupon, 'findOneAndUpdate', async () => coupon());
    mock.method(claims, 'claim', async () => true);
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Test', accountNumber: '123' }));
    let created;
    mock.method(Checkout, 'create', async data => { created = data; return { status: 'pending', ...data }; });
    const fulfilled = mock.method(payments, 'fulfill', async () => {});
    const res = response();
    await online.checkout({ user: { id: buyer, role: 'student' }, params: { id: enrollmentId }, body: { couponCode: 'GUITAR20', amount: 1 } }, res, next);
    assert.equal(created.originalAmount, 100000); assert.equal(created.discountAmount, 100000);
    assert.equal(res.data.amount, 0); assert.equal(res.data.status, 'paid'); assert.equal(res.data.qrUrl, null);
    assert.equal(fulfilled.mock.callCount(), 1);
});

test('failed checkout persistence cannot reserve a coupon or claim enrollments', async () => {
    mock.method(Enrollment, 'findOne', async () => ({ _id: enrollmentId, course: courseId, status: 'pending', enrollmentType: 'online_self_paced' }));
    mock.method(Checkout, 'findOne', async () => null);
    mock.method(Course, 'findById', async () => ({ price: 100000 }));
    mock.method(coupons, 'quote', async () => ({ coupon: coupon(), finalAmount: 80000, discount: 20000 }));
    mock.method(coupons, 'reserve', async () => {});
    const release = mock.method(coupons, 'release', async () => {});
    mock.method(claims, 'claim', async () => true);
    const unclaim = mock.method(claims, 'release', async () => {});
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Test', accountNumber: '123' }));
    mock.method(Checkout, 'create', async () => { throw new Error('write failed'); });
    await assert.rejects(online.checkout({ user: { id: buyer, role: 'student' }, params: { id: enrollmentId }, body: { couponCode: 'GUITAR20' } }, response(), next), /write failed/);
    assert.equal(release.mock.callCount(), 0); assert.equal(unclaim.mock.callCount(), 0);
});

test('cart checkout deduplicates courses, totals server prices, reuses its order and returns one QR', async t => {
    const previousVa = process.env.SEPAY_BIDV_VA;
    t.after(() => { if (previousVa === undefined) delete process.env.SEPAY_BIDV_VA; else process.env.SEPAY_BIDV_VA = previousVa; });
    process.env.SEPAY_BIDV_VA = '96247TESTONLY';
    const courses = [{ _id: courseId, title: 'Acoustic', price: 100000, onlineFormats: ['self_paced'] }, { _id: id(), title: 'Classic', price: 200000, onlineFormats: ['self_paced'] }];
    let stored;
    mock.method(Course, 'find', async () => courses);
    mock.method(Enrollment, 'findOneAndUpdate', async (filter, update) => ({ _id: filter._id, ...update.$setOnInsert }));
    mock.method(Checkout, 'findOne', async () => stored || null);
    const created = mock.method(Checkout, 'create', async data => {
        stored = new Checkout(data); stored.save = async () => stored; return stored;
    });
    mock.method(claims, 'claim', async ids => ids.length === 2);
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Test', accountNumber: '123' }));
    const req = { user: { id: buyer, role: 'student' }, body: { items: [{ courseId, format: 'self_paced' }, { courseId: courses[1]._id, format: 'self_paced' }, { courseId, format: 'self_paced' }], amount: 1 } };
    for (let repeat = 0; repeat < 2; repeat++) {
        const res = response(); await cart.checkout(req, res, next);
        assert.equal(res.data.amount, 300000); assert.equal(res.data.enrollments.length, 2);
        assert.equal(res.data.lineItems.length, 2); assert.match(res.data.qrUrl, /amount=300000/);
    }
    assert.equal(created.mock.callCount(), 1);
});

test('cart preparation conflicts never publish a QR or delete the preparation record in the controller', async () => {
    const order = { _id: id(), ready: false, enrollments: [enrollmentId], status: 'pending', lineItems: [] };
    mock.method(Checkout, 'findOne', async () => order);
    mock.method(preparation, 'prepare', async () => { throw Object.assign(new Error('Already reserved'), { status: 409 }); });
    const removed = mock.method(Checkout, 'deleteOne', async () => { throw new Error('Never delete'); });
    const release = mock.method(claims, 'release', async () => {});
    await assert.rejects(cart.checkout({ user: { id: buyer, role: 'student' }, body: { items: [{ courseId, format: 'self_paced' }] } }, response(), next), error => error.status === 409);
    assert.equal(release.mock.callCount(), 0); assert.equal(removed.mock.callCount(), 0);
});

test('paid cart fulfillment grants each enrollment without marking it activated', async () => {
    const ids = [enrollmentId, id()];
    const updates = [];
    mock.method(Enrollment, 'updateOne', async (filter, update) => { updates.push({ filter, update }); });
    await payments.fulfill({ kind: 'cart', status: 'paid', enrollments: ids });
    assert.equal(updates.length, 4);
    assert.equal(new Set(updates.map(item => item.filter._id)).size, 2);
    assert.ok(updates.every(item => item.update.$set.activatedAt === undefined));
    assert.notEqual(updates[1].update.$set.accessCode, updates[3].update.$set.accessCode);
});

test('progress rejects another buyers enrollment and an unactivated course', async () => {
    const lookup = mock.method(Enrollment, 'findOne', async filter => { assert.equal(filter.student, buyer); return null; });
    const req = { user: { id: buyer, role: 'student' }, params: { enrollmentId }, body: { lessonId } };
    let res = response(); await progress.markComplete(req, res, next); assert.equal(res.code, 404);
    lookup.mock.restore();
    mock.method(Enrollment, 'findOne', async () => ({ _id: enrollmentId, status: 'confirmed' }));
    res = response(); await progress.markComplete(req, res, next); assert.equal(res.code, 403);
});

test('progress completion is idempotent, can be undone and rejects foreign lessons', async () => {
    const doc = { completedLessons: [], completions: [] };
    mock.method(Enrollment, 'findOne', async () => ({ _id: enrollmentId, course: courseId, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date() }));
    mock.method(Course, 'findById', () => query({ _id: courseId, title: 'Guitar', lessons: [{ _id: lessonId }] }));
    const writes = mock.method(Progress, 'updateOne', async (filter, update) => {
        if (update.$addToSet && !doc.completedLessons.includes(lessonId)) { doc.completedLessons.push(lessonId); doc.completions.push(update.$push.completions); }
        if (update.$pull) { doc.completedLessons = []; doc.completions = []; }
    });
    mock.method(Progress, 'findOneAndUpdate', async (filter, update) => Object.assign(doc, update.$set));
    const req = { user: { id: buyer, role: 'student' }, params: { enrollmentId }, body: { lessonId } };
    for (let repeat = 0; repeat < 2; repeat++) {
        const res = response(); await progress.markComplete(req, res, next);
        assert.equal(res.data.percentage, 100); assert.equal(res.data.completedCount, 1);
    }
    assert.equal(doc.completions.length, 1);
    const res = response(); await progress.markIncomplete(req, res, next); assert.equal(res.data.percentage, 0);
    const before = writes.mock.callCount();
    const invalid = response(); await progress.markComplete({ ...req, body: { lessonId: id() } }, invalid, next);
    assert.equal(invalid.code, 400); assert.equal(writes.mock.callCount(), before);
});

test('progress excludes removed lessons and weekly counts start Monday in Vietnam', async () => {
    mock.method(Date, 'now', () => Date.parse('2026-11-15T18:00:00Z'));
    const second = id();
    mock.method(Enrollment, 'findOne', async () => ({ _id: enrollmentId, course: courseId, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date() }));
    mock.method(Course, 'findById', () => query({ _id: courseId, title: 'Guitar', lessons: [{ _id: lessonId }, { _id: second }] }));
    mock.method(Progress, 'findOneAndUpdate', async () => ({ completedLessons: [lessonId, second, 'deleted'], completions: [
        { lessonId, completedAt: new Date('2026-11-15T16:59:59Z') }, { lessonId: second, completedAt: new Date('2026-11-15T17:00:00Z') },
    ] }));
    const res = response(); await progress.getProgress({ user: { id: buyer, role: 'student' }, params: { enrollmentId } }, res, next);
    assert.equal(res.data.percentage, 100); assert.equal(res.data.completedCount, 2); assert.equal(res.data.completedThisWeek, 1);
});

test('profile updates whitelist personal fields and never expose a password', async () => {
    mock.method(User, 'findByIdAndUpdate', async (userId, update) => {
        assert.equal(userId, buyer); assert.deepEqual(update, { $set: { name: 'Student', phoneNumber: '0901234567' } });
        return { _id: buyer, name: 'Student', email: 'student@example.com', role: 'student', studentSince: new Date(0), password: 'secret', phoneNumber: '0901234567' };
    });
    const res = response();
    await profile.update({ user: { id: buyer, role: 'student' }, body: { name: 'Student', phoneNumber: '0901234567', email: 'forged@example.com', role: 'admin', password: 'forged' } }, res, next);
    assert.equal(res.data.role, 'student'); assert.equal(res.data.password, undefined); assert.equal(res.data.id, buyer);
});

test('order history filters only the authenticated buyer, uses inclusive Vietnamese dates and hides delivery secrets', async () => {
    const order = { _id: id(), reference: 'GC123', kind: 'digital', amount: 70000, status: 'paid', product: { title: 'Edited title' },
        digitalDelivery: { title: 'Purchased title', token: 'secret', tabFilename: 'private.pdf' }, guestTokenHash: 'secret' };
    mock.method(Checkout, 'countDocuments', async filter => {
        assert.equal(filter.student, buyer); assert.equal(filter.status, 'paid');
        assert.equal(filter.createdAt.$gte.toISOString(), '2026-11-14T17:00:00.000Z');
        assert.equal(filter.createdAt.$lte.toISOString(), '2026-11-15T16:59:59.999Z'); return 21;
    });
    const rows = query([order]); rows.skip = value => { assert.equal(value, 20); return rows; };
    mock.method(Checkout, 'find', () => rows);
    const res = response(); await orders.my({ user: { id: buyer, role: 'student' }, query: { page: '2', limit: '20', status: 'paid', from: '2026-11-15', to: '2026-11-15' } }, res, next);
    assert.equal(res.data.totalPages, 2); assert.equal(res.data.orders[0].items[0].title, 'Purchased title');
    assert.equal(res.data.orders[0].digitalDelivery, undefined); assert.equal(res.data.orders[0].guestTokenHash, undefined);
});

test('course slugs remove Vietnamese accents, suffix collisions and exclude the edited course', async () => {
    const seen = [];
    mock.method(Course, 'exists', async filter => { seen.push(filter); return ['guitar-dem-hat', 'guitar-dem-hat-2'].includes(filter.slug); });
    assert.equal(await slugs.uniqueSlug('Guitar Đệm Hát!', courseId), 'guitar-dem-hat-3');
    assert.ok(seen.every(filter => filter._id.$ne === courseId));
});

test('public course details resolve slugs without changing ObjectId based APIs', async () => {
    const controller = require('../src/modules/courses/controller.js');
    const bySlug = mock.method(Course, 'findOne', filter => { assert.deepEqual(filter, { slug: 'guitar-co-ban' }); return query({ title: 'Guitar', slug: 'guitar-co-ban' }); });
    const byId = mock.method(Course, 'findById', value => { assert.equal(value, courseId); return query({ _id: courseId, title: 'Guitar' }); });
    for (const value of ['guitar-co-ban', courseId]) { const res = response(); await controller.getCourseById({ params: { id: value } }, res, next); assert.equal(res.data.title, 'Guitar'); }
    assert.equal(bySlug.mock.callCount(), 1); assert.equal(byId.mock.callCount(), 1);
});

test('resuming a prepared cart delegates publication and preserves its discounted total', async () => {
    const secondCourse = id(), secondEnrollment = id();
    const discount = coupon();
    const order = new Checkout({ kind: 'cart', ready: false, student: buyer, reference: payments.code(), bank: 'Test', accountNumber: '123',
        enrollments: [enrollmentId, secondEnrollment], amount: 240000, originalAmount: 300000, discountAmount: 60000,
        coupon: discount._id, couponCode: discount.code,
        lineItems: [{ course: courseId, enrollment: enrollmentId, title: 'Acoustic', price: 100000 }, { course: secondCourse, enrollment: secondEnrollment, title: 'Classic', price: 200000 }],
    });
    order.save = async () => order;
    mock.method(Checkout, 'findOne', async () => order);
    mock.method(Coupon, 'findById', async () => discount);
    mock.method(Coupon, 'findOne', async () => discount);
    const reserved = mock.method(Coupon, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(String(update.$push.usedBy.checkout), String(order._id)); return discount;
    });
    mock.method(claims, 'claim', async () => true);
    const req = { user: { id: buyer, role: 'student' }, body: { items: [{ courseId, format: 'self_paced' }, { courseId: secondCourse, format: 'self_paced' }], couponCode: discount.code } };
    for (let repeat = 0; repeat < 2; repeat++) {
        const res = response(); await cart.checkout(req, res, next); assert.equal(res.data.amount, 240000); assert.equal(res.data.discountAmount, 60000);
    }
    assert.equal(reserved.mock.callCount(), 0, 'Reservation is handled by preparation, covered with isolated MongoDB');
});

test('paid cart email contains all activation codes and stays in the durable delivery flow', async () => {
    const second = id();
    const order = { _id: id(), student: buyer, kind: 'cart', status: 'paid', reference: payments.code(),
        enrollments: [enrollmentId, second], lineItems: [{ enrollment: enrollmentId, title: 'Acoustic' }, { enrollment: second, title: 'Classic' }] };
    mock.method(Checkout, 'findOneAndUpdate', () => query(order));
    mock.method(Enrollment, 'updateOne', async () => {});
    mock.method(Enrollment, 'find', () => query([
        { _id: enrollmentId, status: 'confirmed', accessCode: 'GC11111111111111111111' },
        { _id: second, status: 'confirmed', accessCode: 'GC22222222222222222222' },
    ]));
    mock.method(User, 'findById', async () => ({ name: 'Student', email: 'student@example.com' }));
    let mail, update;
    mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async value => { mail = value; } }));
    mock.method(Checkout, 'updateOne', async (filter, value) => { update = value; return { matchedCount: 1 }; });
    const previous = { APP_URL: process.env.APP_URL, SMTP_HOST: process.env.SMTP_HOST, SMTP_FROM: process.env.SMTP_FROM };
    process.env.APP_URL = 'https://guitar.example'; process.env.SMTP_HOST = 'smtp.example'; process.env.SMTP_FROM = 'center@example.com';
    try { await payments.deliverEmail(order._id); }
    finally { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
    assert.equal(mail.to, 'student@example.com'); assert.match(mail.text, /Acoustic: GC11111111111111111111/); assert.match(mail.text, /Classic: GC22222222222222222222/);
    assert.ok(mail.text.includes('https://guitar.example/activate')); assert.equal(mail.text.includes('/student/online'), false);
    assert.ok(update.$set.emailSentAt instanceof Date);
});

test('SePay ignores an unfinished cart even if the amount and reference match', async t => {
    const previous = process.env.SEPAY_WEBHOOK_API_KEY; process.env.SEPAY_WEBHOOK_API_KEY = 'test-secret';
    t.after(() => { if (previous === undefined) delete process.env.SEPAY_WEBHOOK_API_KEY; else process.env.SEPAY_WEBHOOK_API_KEY = previous; });
    const reference = payments.code();
    mock.method(Checkout, 'findOne', async () => ({ _id: id(), kind: 'cart', ready: false, amount: 100000, accountNumber: '123', reference }));
    const paid = mock.method(Checkout, 'findOneAndUpdate', () => { throw new Error('Must not pay unfinished orders'); });
    const res = response();
    await online.webhook({ get: () => 'Apikey test-secret', body: { id: 1, transferType: 'in', transferAmount: 100000, accountNumber: '123', content: reference } }, res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(paid.mock.callCount(), 0);
});

test('course slug backfill preserves existing ids and disambiguates old duplicate titles', async () => {
    const rows = [{ _id: courseId, title: 'Guitar Cơ Bản' }, { _id: id(), title: 'Guitar Cơ Bản' }];
    const used = new Set(), changed = [];
    mock.method(Course, 'find', () => ({ select() { return this; }, async *cursor() { yield* rows; } }));
    mock.method(Course, 'exists', async filter => used.has(filter.slug));
    mock.method(Course, 'updateOne', async (filter, update) => { used.add(update.$set.slug); changed.push({ id: filter._id, slug: update.$set.slug }); });
    await slugs.backfill();
    assert.deepEqual(changed, [{ id: rows[0]._id, slug: 'guitar-co-ban' }, { id: rows[1]._id, slug: 'guitar-co-ban-2' }]);
});
