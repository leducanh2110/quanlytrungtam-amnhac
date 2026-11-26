const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Class = require('../src/modules/classes/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Fee = require('../src/modules/tuition/model.js');
const roles = require('../src/modules/users/roles.js');
const enabled = !!process.env.TEST_MONGODB_URI;
const originalEnv = { ...process.env };
let server, base, admin, course, transaction = 900000;
const headers = user => ({ Authorization: `Bearer ${jwt.sign({ id: String(user._id), role: 'admin' }, process.env.JWT_SECRET)}` });
const account = (role = 'guest') => User.create({ name: role, email: `${new mongoose.Types.ObjectId()}@example.test`, password: 'Fixture123!', role });
const request = (url, user, body, extra = {}) => fetch(base + url, {
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    headers: { 'Content-Type': 'application/json', ...(user ? headers(user) : {}), ...extra },
});
const pay = (order, amount = order.amount) => request('/api/online/webhook/sepay', null, {
    id: ++transaction, transferType: 'in', transferAmount: amount, accountNumber: order.accountNumber, content: order.reference,
}, { Authorization: `Apikey ${process.env.SEPAY_WEBHOOK_API_KEY}` });

before(async () => {
    if (!enabled) return;
    assert.match(process.env.TEST_MONGODB_URI, /^mongodb:\/\/127\.0\.0\.1:\d+\/dat_commerce_test_[a-f0-9]{32}$/);
    Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'isolated-role-fixture-only',
        SEPAY_ACCOUNT_NUMBER: '1000000000', SEPAY_BANK: 'Fixture', SEPAY_WEBHOOK_API_KEY: 'isolated-role-webhook',
        EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'center@example.test', APP_URL: 'https://frontend.example.test', FILE_STORAGE: 'local' });
    await mongoose.connect(process.env.TEST_MONGODB_URI + '_roles', { autoIndex: false, autoCreate: false, maxPoolSize: 5 });
    for (const model of [User, Course, Enrollment, Class, Checkout, Fee,
        require('../src/modules/payments/transaction.model.js'), require('../src/modules/payments/coupon.model.js')]) await model.createIndexes();
    admin = await account('admin');
    course = await Course.create({ title: 'Isolated self study', price: 1000, onlineFormats: ['self_paced', 'group', 'one_to_one'] });
    const app = require('../src/app.js').createApp();
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (enabled) await mongoose.disconnect();
    process.env = { ...originalEnv };
});

test('roles DB: an unpaid buyer remains a guest through login, QR creation and insufficient transfer', { skip: !enabled }, async () => {
    const buyer = await account();
    let response = await request('/api/auth/login', null, { email: buyer.email, password: 'Fixture123!' });
    assert.equal(response.status, 200); assert.equal((await response.json()).user.role, 'guest');
    response = await request('/api/cart/checkout', buyer, { items: [{ courseId: String(course._id), format: 'self_paced' }] });
    assert.equal(response.status, 200); const order = await response.json(); assert.equal(order.status, 'pending');
    assert.equal((await User.findById(buyer._id)).role, 'guest');
    assert.equal((await pay(order, 999)).status, 200);
    assert.equal(await roles.resolve(buyer), 'guest');
    for (const url of ['/api/lectures/mine', '/api/materials', '/api/assignments/my', '/api/classes/my']) {
        assert.equal((await request(url, buyer)).status, 403, url);
    }
    response = await request('/api/orders/my', buyer); assert.equal(response.status, 200);
    assert.equal((await pay(order)).status, 200);
    const promoted = await User.findById(buyer._id);
    assert.equal(promoted.role, 'student'); assert.ok(promoted.studentSince instanceof Date);
    assert.equal((await (await request('/api/auth/profile', buyer)).json()).role, 'student', 'old JWT claims do not decide current role');
    assert.equal((await request('/api/lectures/mine', buyer)).status, 200);
    const enrollment = await Enrollment.findById(order.enrollments[0]);
    assert.equal(enrollment.status, 'confirmed'); assert.ok(!enrollment.activatedAt, 'payment does not bypass activation');
    assert.equal((await request(`/api/lectures/courses/${course._id}`, buyer)).status, 403);
});

test('roles DB: legacy unpaid students and class placements are guests in admin filtering and profiles', { skip: !enabled }, async () => {
    const legacy = await account('student');
    await Enrollment.create({ student: legacy._id, course: course._id, status: 'pending', enrollmentType: 'offline_class' });
    await Class.create({ name: 'Reserved unpaid place', course: course._id, teacher: admin._id, students: [legacy._id], mode: 'offline' });
    const profile = await (await request('/api/auth/profile', legacy)).json(); assert.equal(profile.role, 'guest');
    assert.equal((await User.findById(legacy._id)).role, 'student', 'no bulk rewrite of existing records');
    const guests = await (await request(`/api/users?role=guest&search=${encodeURIComponent(legacy.email)}`, admin)).json();
    assert.equal(guests.users.length, 1); assert.equal(guests.users[0].role, 'guest'); assert.equal(guests.users[0].group, 'guests');
    const students = await (await request(`/api/users?role=student&search=${encodeURIComponent(legacy.email)}`, admin)).json();
    assert.equal(students.users.length, 0);
});

test('roles DB: a guest can pay the first monthly fee and becomes a student after the matching webhook', { skip: !enabled }, async () => {
    const buyer = await account();
    const enrollment = await Enrollment.create({ student: buyer._id, course: course._id, enrollmentType: 'online_1v1', status: 'pending' });
    const fee = await Fee.create({ targetKey: `enrollment:${enrollment._id}`, period: '2026-11', title: 'First fee',
        student: buyer._id, course: course._id, enrollment: enrollment._id, enrollmentType: 'online_1v1', amount: 1000,
        dueDate: new Date(Date.now() + 86400000), createdBy: admin._id });
    const flags = await (await request('/api/auth/learning-access', buyer)).json();
    assert.equal(flags.role, 'guest'); assert.equal(flags.hasEnrollment, false); assert.equal(flags.canPayTuition, true);
    const response = await request(`/api/monthly-fees/${fee._id}/checkout`, buyer, {});
    assert.equal(response.status, 200); const order = await response.json();
    assert.equal((await pay(order)).status, 200);
    assert.equal((await User.findById(buyer._id)).role, 'student');
    assert.equal((await Fee.findById(fee._id)).status, 'paid');
    assert.ok((await Enrollment.findById(enrollment._id)).activatedAt);
});

test('roles DB: a paid tab order and cancelled course order do not confer student status', { skip: !enabled }, async () => {
    const buyer = await account('student');
    await Checkout.create({ student: buyer._id, kind: 'digital', status: 'paid', amount: 1000,
        reference: require('../src/modules/payments/service.js').code(), accountNumber: 'fixture', bank: 'fixture' });
    await Checkout.create({ student: buyer._id, kind: 'course', status: 'cancelled', amount: 1000,
        reference: require('../src/modules/payments/service.js').code(), accountNumber: 'fixture', bank: 'fixture' });
    assert.equal(await roles.resolve(buyer), 'guest');
    assert.equal((await (await request('/api/auth/learning-access', buyer)).json()).hasEnrollment, false);
});

test('roles DB: fulfillment replay keeps the first payment time and preserves teacher/admin roles', { skip: !enabled }, async () => {
    const payments = require('../src/modules/payments/service.js');
    for (const role of ['guest', 'teacher', 'admin']) {
        const buyer = await account(role);
        const enrollment = await Enrollment.create({ student: buyer._id, course: course._id, enrollmentType: 'online_self_paced' });
        const order = { student: buyer._id, kind: 'course', enrollment: enrollment._id, status: 'paid', paidAt: new Date('2026-01-01') };
        await payments.fulfill(order); await payments.fulfill({ ...order, paidAt: new Date('2026-02-01') });
        const stored = await User.findById(buyer._id);
        assert.equal(stored.role, role === 'guest' ? 'student' : role);
        if (role === 'guest') assert.equal(stored.studentSince.toISOString(), order.paidAt.toISOString());
    }
});

test('roles DB: admin cannot label an unpaid customer student or create a student before payment', { skip: !enabled }, async () => {
    const buyer = await account();
    let response = await fetch(`${base}/api/users/${buyer._id}`, { method: 'PUT', headers: { ...headers(admin), 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'student' }) });
    assert.equal(response.status, 400); assert.equal((await User.findById(buyer._id)).role, 'guest');
    response = await request('/api/users', admin, { name: 'Unpaid', email: 'unpaid@example.test', password: 'Fixture123!', role: 'student' });
    assert.equal(response.status, 400); assert.equal(await User.exists({ email: 'unpaid@example.test' }), null);
});

test('roles DB: dashboard and inbox use the same payment-based learner classification', { skip: !enabled }, async () => {
    const users = await User.find().lean();
    const resolved = await roles.resolveMany(users);
    const response = await request('/api/dashboard', admin);
    assert.equal(response.status, 200);
    const dashboard = await response.json();
    assert.equal(dashboard.totals.students, resolved.filter(user => user.role === 'student').length);
    assert.equal(dashboard.totals.teachers, resolved.filter(user => user.role === 'teacher').length);
    const Conversation = require('../src/modules/chat/conversation.model.js');
    const Message = require('../src/modules/chat/message.model.js');
    for (const user of users.filter(user => user.role !== 'admin')) {
        const thread = await Conversation.create({ user: user._id });
        await Message.create({ conversation: thread._id, senderKey: `user:${user._id}`, clientId: `fixture-${user._id}`,
            authorType: 'participant', senderName: user.name, text: 'Fixture message' });
    }
    for (const [group, role] of [['guests', 'guest'], ['students', 'student'], ['teachers', 'teacher']]) {
        const inbox = await request(`/api/chat/inbox?group=${group}`, admin);
        assert.equal(inbox.status, 200); const data = await inbox.json();
        const expected = resolved.filter(user => user.role === role).length;
        assert.equal(data.threads.length, expected, group);
        assert.equal(data.counts.find(row => row._id === group)?.total || 0, expected);
    }
});
