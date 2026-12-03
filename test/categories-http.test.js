const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Category = require('../src/modules/courses/category.model.js');
const Course = require('../src/modules/courses/model.js');
const courseImages = require('../src/modules/courses/images.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

const categoryId = '0123456789abcdef01234567';
const courseId = 'abcdef0123456789abcdef01';
const category = { _id: categoryId, name: 'Guitar Acoustic', slug: 'guitar-acoustic', description: '', order: 0 };
afterEach(() => mock.restoreAll());

function query(data, callbacks = {}) {
    return {
        populate(path, fields) { callbacks.populate?.(path, fields); return this; },
        sort(value) { callbacks.sort?.(value); return this; },
        lean() { return this; },
        then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); },
    };
}

async function serve(t) {
    mock.method(jwt, 'verify', token => ({ id: token }));
    mock.method(User, 'findById', id => ({ select: async () => ({ _id: id, role: id, name: id, studentSince: new Date(0) }) }));
    const app = express();
    app.use(express.json());
    app.use('/api/categories', require('../src/modules/courses/category.routes.js'));
    app.use('/api/courses', require('../src/modules/courses/routes.js'));
    app.use(errorHandler);
    const server = await new Promise(resolve => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    t.after(() => new Promise(resolve => server.close(resolve)));
    return async (path, { role, method = 'GET', body } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method, headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(role ? { Authorization: `Bearer ${role}` } : {}) },
        ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
}

test('category listing is public and sorted by configured display order', async t => {
    mock.method(Category, 'find', () => query([category], { sort: value => assert.deepEqual(value, { order: 1, name: 1 }) }));
    const request = await serve(t);
    const result = await request('/categories');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), [category]);
});

test('only admins can create, update or delete categories', async t => {
    const request = await serve(t);
    for (const [method, path] of [['POST', '/categories'], ['PUT', `/categories/${categoryId}`], ['DELETE', `/categories/${categoryId}`]]) {
        assert.equal((await request(path, { method, body: {} })).status, 401);
        for (const role of ['student', 'teacher']) {
            assert.equal((await request(path, { role, method, body: {} })).status, 403);
        }
    }
});

test('category creation generates a Vietnamese slug and ignores client supplied slugs', async t => {
    mock.method(Category.prototype, 'save', async function () { await this.validate(); return this; });
    const request = await serve(t);
    const result = await request('/categories', { role: 'admin', method: 'POST',
        body: { name: '  Đệm hát Cơ Bản!  ', slug: 'forged', description: 'Guitar', order: 2 } });
    assert.equal(result.status, 201);
    const data = await result.json();
    assert.equal(data.name, 'Đệm hát Cơ Bản!');
    assert.equal(data.slug, 'dem-hat-co-ban');
    assert.equal(data.order, 2);
});

test('renaming a category regenerates its slug while partial edits keep its name', async t => {
    const doc = Category.hydrate(category);
    mock.method(Category, 'findById', async () => doc);
    mock.method(Category.prototype, 'save', async function () { await this.validate(); return this; });
    const request = await serve(t);
    const renamed = await request(`/categories/${categoryId}`, { role: 'admin', method: 'PUT', body: { name: 'Guitar Điện', slug: 'forged' } });
    assert.equal(renamed.status, 200);
    assert.equal((await renamed.json()).slug, 'guitar-dien');
    const reordered = await request(`/categories/${categoryId}`, { role: 'admin', method: 'PUT', body: { order: -1 } });
    assert.equal(reordered.status, 200);
    const data = await reordered.json();
    assert.equal(data.order, -1); assert.equal(data.name, 'Guitar Điện');
});

test('invalid category fields and malformed ids are rejected before database writes', async t => {
    const save = mock.method(Category.prototype, 'save', () => { throw new Error('Unexpected write'); });
    const request = await serve(t);
    for (const body of [{}, { name: ' ' }, { name: '!!' }, { name: ['Guitar'] }, { name: 'Guitar', order: 1.5 }, { name: 'Guitar', description: {} }]) {
        assert.equal((await request('/categories', { role: 'admin', method: 'POST', body })).status, 400);
    }
    assert.equal((await request('/categories/not-an-id', { role: 'admin', method: 'DELETE' })).status, 400);
    assert.equal(save.mock.callCount(), 0);
});

test('duplicate category names or slugs return a usable client error', async t => {
    mock.method(Category.prototype, 'save', async () => { throw Object.assign(new Error('duplicate'), { code: 11000, keyValue: { slug: 'guitar' } }); });
    const request = await serve(t);
    const result = await request('/categories', { role: 'admin', method: 'POST', body: { name: 'Guitar' } });
    assert.equal(result.status, 400);
    assert.match((await result.json()).message, /trùng lặp/);
});

test('a category with courses cannot be deleted', async t => {
    mock.method(Category, 'findById', async () => category);
    mock.method(Course, 'countDocuments', async filter => { assert.deepEqual(filter, { category: categoryId }); return 2; });
    const deletion = mock.method(Category, 'findByIdAndDelete', () => { throw new Error('Must not delete'); });
    const request = await serve(t);
    const result = await request(`/categories/${categoryId}`, { role: 'admin', method: 'DELETE' });
    assert.equal(result.status, 400); assert.match((await result.json()).message, /2 khóa học/);
    assert.equal(deletion.mock.callCount(), 0);
});

test('empty categories can be deleted and missing categories return 404', async t => {
    mock.method(Category, 'findById', async () => category);
    mock.method(Course, 'countDocuments', async () => 0);
    const deletion = mock.method(Category, 'findByIdAndDelete', async id => { assert.equal(id, categoryId); });
    const request = await serve(t);
    assert.equal((await request(`/categories/${categoryId}`, { role: 'admin', method: 'DELETE' })).status, 200);
    assert.equal(deletion.mock.callCount(), 1);
    mock.method(Category, 'findById', async () => null);
    for (const method of ['PUT', 'DELETE']) {
        assert.equal((await request(`/categories/${categoryId}`, { role: 'admin', method, body: {} })).status, 404);
    }
});

test('public course search combines literal text, category, inclusive price range and sorting', async t => {
    let filter, sort;
    const item = { _id: courseId, title: 'Guitar (Acoustic)+', price: 100000, category };
    mock.method(Course, 'find', value => {
        filter = value;
        return query([item], { sort: value => { sort = value; }, populate: (path, fields) => {
            assert.equal(path, 'category'); assert.equal(fields, 'name slug');
        } });
    });
    const request = await serve(t);
    const params = new URLSearchParams({ search: '(Acoustic)+', category: categoryId, minPrice: '0', maxPrice: '100000', sort: 'price_asc' });
    const result = await request(`/courses?${params}`);
    assert.equal(result.status, 200);
    assert.equal((await result.json())[0].category.name, category.name);
    assert.equal(filter.category, categoryId);
    assert.deepEqual(filter.price, { $gte: 0, $lte: 100000 });
    assert.deepEqual(sort, { price: 1, _id: 1 });
    for (const field of ['title', 'description']) {
        const { $regex, $options } = filter.$or.find(entry => entry[field])[field];
        const pattern = new RegExp($regex, $options);
        assert.ok(pattern.test('guitar (acoustic)+'));
        assert.equal(pattern.test('acousticcccc'), false);
    }
});

test('unfiltered courses keep the array response and support newest and descending price sorts', async t => {
    let filter, sort;
    mock.method(Course, 'find', value => { filter = value; return query([], { sort: value => { sort = value; } }); });
    const request = await serve(t);
    for (const suffix of ['', '?search=&category=&minPrice=&maxPrice=&sort=newest', '?sort=price_desc']) {
        const result = await request(`/courses${suffix}`);
        assert.equal(result.status, 200); assert.deepEqual(await result.json(), []);
        assert.deepEqual(filter, { onlineFormats: { $in: ['self_paced', null] } });
        assert.deepEqual(sort, suffix.includes('price_desc') ? { price: -1, _id: -1 } : { createdAt: -1, _id: -1 });
    }
});

test('invalid filters and object or array query values return 400 before querying courses', async t => {
    const lookup = mock.method(Course, 'find', () => { throw new Error('Unexpected database call'); });
    const request = await serve(t);
    for (const params of ['category=bad', 'minPrice=-1', 'minPrice=1.5', 'maxPrice=NaN', 'minPrice=200&maxPrice=100',
        'sort=unknown', 'search[]=guitar', 'category[]=' + categoryId, 'minPrice[]=10', 'sort[]=newest', 'minPrice[$gte]=10']) {
        const result = await request(`/courses?${params}`);
        assert.equal(result.status, 400, params);
    }
    assert.equal(lookup.mock.callCount(), 0);
});

test('course creation validates category existence and returns its populated name', async t => {
    mock.method(courseImages, 'save', async () => '/uploads/course-images/01234567-89ab-cdef-0123-456789abcdef.png');
    mock.method(Course, 'exists', async () => false);
    mock.method(Category, 'exists', async () => null);
    const save = mock.method(Course.prototype, 'save', async function () { await this.validate(); return this; });
    mock.method(Course.prototype, 'populate', async function () { this.category = new Category(category); return this; });
    const request = await serve(t);
    const payload = { title: 'Guitar cơ bản', category: categoryId, price: 0 };
    const missing = await request('/courses', { role: 'admin', method: 'POST', body: payload });
    assert.equal(missing.status, 400); assert.equal(save.mock.callCount(), 0);
    mock.method(Category, 'exists', async () => ({ _id: categoryId }));
    const body = new FormData();
    for (const [key, value] of Object.entries(payload)) body.append(key, String(value));
    body.append('image', new Blob(['image'], { type: 'image/png' }), 'course.png');
    const created = await request('/courses', { role: 'admin', method: 'POST', body });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).category.name, category.name);
});

test('updating only lessons remains supported and category can be assigned or cleared', async t => {
    let updated;
    mock.method(Category, 'exists', async () => ({ _id: categoryId }));
    mock.method(Course, 'findByIdAndUpdate', (id, body) => { updated = body; return query({ _id: id, title: 'Guitar', ...body }); });
    const request = await serve(t);
    for (const body of [{ lessons: [{ title: 'Bài 1', videoUrl: 'https://example.com/video' }] }, { category: categoryId }, { category: null }, { category: '' }]) {
        const result = await request(`/courses/${courseId}`, { role: 'admin', method: 'PUT', body });
        assert.equal(result.status, 200);
        assert.deepEqual(updated, body.category === '' ? { category: null } : body);
    }
    mock.method(Category, 'exists', async () => null);
    const result = await request(`/courses/${courseId}`, { role: 'admin', method: 'PUT', body: { category: categoryId } });
    assert.equal(result.status, 400);
});

test('course category ids and write permissions are enforced', async t => {
    const request = await serve(t);
    for (const method of ['POST', 'PUT']) {
        const path = method === 'POST' ? '/courses' : `/courses/${courseId}`;
        for (const category of ['bad', { _id: categoryId }, [categoryId]]) {
            const result = await request(path, { role: 'admin', method, body: { title: 'Guitar', category } });
            assert.equal(result.status, 400);
        }
        for (const role of [undefined, 'student', 'teacher']) {
            const result = await request(path, { role, method, body: { title: 'Guitar' } });
            assert.equal(result.status, role ? 403 : 401);
        }
    }
});

test('public course details populate category and preserve missing course handling', async t => {
    mock.method(Course, 'findOne', () => query(null));
    mock.method(Course, 'findById', () => query({ _id: courseId, title: 'Guitar', category }));
    const request = await serve(t);
    const result = await request(`/courses/${courseId}`);
    assert.equal(result.status, 200); assert.equal((await result.json()).category.name, category.name);
    mock.method(Course, 'findById', () => query({ _id: courseId, title: 'Retired course', onlineFormats: ['group'] }));
    assert.equal((await request(`/courses/${courseId}`)).status, 404);
    mock.method(Course, 'findById', () => query(null));
    assert.equal((await request(`/courses/${courseId}`)).status, 404);
    assert.equal((await request('/courses/invalid!id')).status, 400);
});
