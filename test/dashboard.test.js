const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Class = require('../src/modules/classes/model.js');
const Course = require('../src/modules/courses/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const { yearRange } = require('../src/modules/dashboard/controller.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

afterEach(() => mock.restoreAll());
async function serve(t) {
    mock.method(jwt, 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: role, role, studentSince: new Date(0) }) }));
    const app = express(); app.use('/api/dashboard', require('../src/modules/dashboard/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return (query = '', role = 'admin') => fetch(`http://127.0.0.1:${server.address().port}/api/dashboard${query}`, { headers: role ? { Authorization: `Bearer ${role}` } : {} });
}
function stats({ people = [{ students: 3, teachers: 2 }], classes = [{ _id: 'active', count: 2 }, { _id: 'upcoming', count: 1 }], courses = 4, paid = {} } = {}) {
    mock.method(User, 'aggregate', async () => people);
    mock.method(Class, 'aggregate', async () => classes);
    mock.method(Course, 'countDocuments', async filter => { assert.deepEqual(filter, {}); return courses; });
    mock.method(Checkout, 'aggregate', async () => [paid]);
}
test('dashboard is admin-only, including revenue, without querying statistics for other roles', async t => {
    const aggregate = mock.method(Checkout, 'aggregate', () => { throw new Error('Must authorize first'); });
    const request = await serve(t);
    for (const role of [null, 'student', 'teacher']) assert.equal((await request('', role)).status, role ? 403 : 401);
    assert.equal(aggregate.mock.callCount(), 0);
});
test('invalid dashboard years are rejected before database access', async t => {
    const aggregate = mock.method(Checkout, 'aggregate', () => { throw new Error('Must validate first'); });
    const request = await serve(t);
    for (const query of ['?year=', '?year=1999', '?year=2101', '?year=2026.1', '?year=abcd', '?year=2025&year=2026', '?year[x]=2026']) {
        assert.equal((await request(query)).status, 400, query);
    }
    assert.equal(aggregate.mock.callCount(), 0);
});
test('calendar boundaries use Vietnam time across January and leap years', () => {
    assert.equal(yearRange(2026).start.toISOString(), '2025-12-31T17:00:00.000Z');
    assert.equal(yearRange(2026).end.toISOString(), '2026-12-31T17:00:00.000Z');
    assert.equal(yearRange(2024).end.toISOString(), '2024-12-31T17:00:00.000Z');
    const january = yearRange(2026);
    assert.ok(new Date('2025-12-31T16:59:59.999Z') < january.start);
    assert.ok(new Date('2026-12-31T16:59:59.999Z') < january.end);
});
test('revenue counts paid, finalized order amounts once and groups by paid date rather than enrollment or current prices', async t => {
    stats();
    mock.method(Checkout, 'aggregate', async pipeline => {
        assert.deepEqual(pipeline[0], { $match: { status: 'paid', ready: { $ne: false } } });
        assert.equal(pipeline.some(stage => stage.$unwind), false);
        const facet = pipeline[1].$facet;
        assert.equal(facet.totals[0].$group.revenue.$sum, '$amount');
        assert.deepEqual(facet.months[0].$match.paidAt, { $gte: new Date('2025-12-31T17:00:00Z'), $lt: new Date('2026-12-31T17:00:00Z') });
        assert.deepEqual(facet.months[1].$group._id, { $month: { date: '$paidAt', timezone: 'Asia/Ho_Chi_Minh' } });
        // Mixed carts add their snapshotted tab subtotal to digital revenue;
        // the remainder (after course discounts) stays in course revenue.
        assert.deepEqual(facet.months[1].$group.digital.$sum.$cond, [{ $eq: ['$kind', 'digital'] }, '$amount', { $ifNull: ['$digitalAmount', 0] }]);
        assert.deepEqual(facet.months[1].$group.courses.$sum.$cond, [{ $eq: ['$kind', 'digital'] }, 0, { $subtract: ['$amount', { $ifNull: ['$digitalAmount', 0] }] }]);
        return [{ totals: [{ revenue: 975000, orders: 5 }], years: [{ _id: 2025 }, { _id: 2026 }],
            months: [{ _id: 12, courses: 0, digital: 25000, orders: 1 }, { _id: 1, courses: 240000, digital: 10000, orders: 2 }],
            undated: [{ amount: 50000, orders: 1 }] }];
    });
    const request = await serve(t); const response = await request('?year=2026');
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.equal(data.totals.revenue, 975000); assert.equal(data.totals.paidOrders, 5);
    assert.equal(data.revenue.total, 275000); assert.equal(data.revenue.orders, 3);
    assert.equal(data.revenue.courses, 240000); assert.equal(data.revenue.digital, 35000);
    assert.equal(data.revenue.months.length, 12); assert.deepEqual(data.revenue.months.map(row => row.month), Array.from({ length: 12 }, (_, i) => i + 1));
    assert.equal(data.revenue.months[1].total, 0); assert.equal(data.revenue.months[0].total, 250000);
    assert.deepEqual(data.revenue.undated, { amount: 50000, orders: 1 });
    assert.ok(data.availableYears.includes(2025)); assert.ok(data.availableYears.includes(2026));
    assert.equal(data.timeZone, 'Asia/Ho_Chi_Minh'); assert.ok(Date.parse(data.generatedAt));
    assert.doesNotMatch(JSON.stringify(data), /email|reference|accountNumber|guestToken|accessCode/);
});
test('learner totals use confirmed course payments with no duplicate users', async t => {
    stats();
    mock.method(User, 'aggregate', async pipeline => {
        assert.deepEqual(pipeline[0].$match.role.$in, ['guest', 'student', 'teacher']);
        assert.deepEqual(pipeline[1].$project, { role: 1, studentSince: 1 });
        const lookups = pipeline.filter(stage => stage.$lookup).map(stage => stage.$lookup);
        assert.equal(lookups.length, 1);
        assert.equal(lookups[0].from, 'checkouts');
        assert.equal(lookups[0].pipeline[0].$match.status, 'paid');
        assert.equal(lookups[0].pipeline[1].$limit, 1);
        assert.equal(pipeline.some(stage => stage.$unwind), false);
        assert.deepEqual(pipeline.at(-1).$group.students.$sum.$cond[0].$and[0].$in[1], ['guest', 'student']);
        return [{ students: 3, teachers: 2 }];
    });
    const request = await serve(t); const data = await (await request('?year=2026')).json();
    assert.deepEqual(data.totals, { students: 3, teachers: 2, classes: 3, courses: 4, revenue: 0, paidOrders: 0 });
    assert.deepEqual(data.classStatus.map(item => item.value), [1, 2, 0]);
});
test('an empty database yields zero counts and a complete twelve-month series', async t => {
    stats({ people: [], classes: [], courses: 0 });
    const request = await serve(t); const data = await (await request()).json();
    assert.ok(Object.values(data.totals).every(value => value === 0));
    assert.ok(data.revenue.months.every(row => row.total === 0 && row.orders === 0));
    assert.equal(data.revenue.months.length, 12);
    assert.equal(data.year, Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())));
});
test('unexpected class statuses still contribute to total classes and the chart', async t => {
    stats({ classes: [{ _id: null, count: 2 }] });
    const request = await serve(t); const data = await (await request('?year=2026')).json();
    assert.equal(data.totals.classes, 2); assert.equal(data.classStatus.at(-1).key, 'other'); assert.equal(data.classStatus.at(-1).value, 2);
});
test('database failures return an error instead of presenting zero statistics', async t => {
    stats(); mock.method(Checkout, 'aggregate', async () => { throw new Error('Database unavailable'); });
    const request = await serve(t); const response = await request('?year=2026');
    assert.equal(response.status, 500); const data = await response.json(); assert.equal(data.totals, undefined);
});
