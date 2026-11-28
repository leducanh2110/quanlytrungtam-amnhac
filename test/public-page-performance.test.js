const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
afterEach(() => mock.restoreAll());
const payload = { settings: { headline: 'Center' }, photos: [], instructors: [] };

test('About client requests canonical /api/about without a trailing slash', async () => {
    const { aboutService } = await import('../frontend/src/features/about/api/about.js');
    let url;
    const response = await aboutService.get({ adapter: async config => {
        url = config.baseURL.replace(/\/$/, '') + (config.url || '');
        return { data: payload, status: 200, headers: { 'content-type': 'application/json' }, config };
    } });
    assert.equal(url, '/api/about'); assert.deepEqual(response.data, payload);
});

test('About client rejects HTML or malformed API responses instead of rendering a blank page', async () => {
    const { aboutService } = await import('../frontend/src/features/about/api/about.js');
    for (const data of ['<!doctype html><div id="root"></div>', {}, { settings: null, photos: [], instructors: [] }]) {
        await assert.rejects(aboutService.get({ adapter: async config => ({ data, status: 200, headers: {}, config }) }));
    }
});
