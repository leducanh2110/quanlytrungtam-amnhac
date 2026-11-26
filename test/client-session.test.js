const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const saved = { window: global.window, localStorage: global.localStorage };
const values = new Map();
global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
global.window = new EventTarget(); global.window.location = { href: '/student/orders', pathname: '/student/orders' };
after(() => { global.window = saved.window; global.localStorage = saved.localStorage; });
const modules = Promise.all([import('../frontend/src/lib/http.js'), import('../frontend/src/lib/session.js')]);

test('a late private response from account A is discarded after signing in as account B', async () => {
    const [{ default: api }, session] = await modules;
    localStorage.setItem('token', 'A'); session.setApiToken('A');
    let complete, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const pending = api.get('/orders/my', { adapter: config => new Promise(resolve => {
        assert.equal(config.headers.Authorization, 'Bearer A');
        complete = () => resolve({ config, data: { orders: ['PRIVATE-A'] }, status: 200, statusText: 'OK', headers: {} }); entered();
    }) });
    await started; localStorage.setItem('token', 'B'); session.setApiToken('B'); complete();
    await assert.rejects(pending, error => error.code === 'ERR_CANCELED');
    assert.equal(session.apiSession().token, 'B'); assert.equal(localStorage.getItem('token'), 'B');
});

test('a late 401 from the old account cannot log out the new account', async () => {
    const [{ default: api }, session] = await modules;
    localStorage.setItem('token', 'A'); session.setApiToken('A');
    let fail, entered; const started = new Promise(resolve => { entered = resolve; });
    const pending = api.get('/orders/my', { adapter: config => new Promise((resolve, reject) => {
        fail = () => reject({ config, response: { status: 401 } }); entered();
    }) });
    await started; localStorage.setItem('token', 'B'); session.setApiToken('B'); fail();
    await assert.rejects(pending, error => error.code === 'ERR_CANCELED');
    assert.equal(localStorage.getItem('token'), 'B'); assert.equal(window.location.href, '/student/orders');
});

test('a token changed by another tab is never silently sent under the old displayed account', async () => {
    const [{ default: api }, session] = await modules;
    localStorage.setItem('token', 'A'); session.setApiToken('A');
    let sent = false, changes = 0;
    const changed = () => changes++; window.addEventListener('auth:session-changed', changed);
    localStorage.setItem('token', 'B');
    await assert.rejects(api.get('/orders/my', { adapter: async config => { sent = true; return { config, data: {}, status: 200 }; } }), error => error.code === 'ERR_CANCELED');
    assert.equal(sent, false); assert.equal(changes, 1); assert.equal(session.apiSession().invalid, true);
    window.removeEventListener('auth:session-changed', changed);
});

test('invalid login credentials do not poison the anonymous session or cancel the next login', async () => {
    const [{ default: api }, session] = await modules;
    values.clear(); session.setApiToken(null); window.location.pathname = '/login';
    let calls = 0;
    const adapter = async config => {
        calls++;
        if (calls === 1) throw { config, response: { status: 401, data: { code: 'INVALID_PASSWORD' } } };
        return { config, data: { token: 'new-account-token' }, status: 200 };
    };
    await assert.rejects(api.post('/auth/login', {}, { authAttempt: true, adapter }), error => error.response?.status === 401);
    const response = await api.post('/auth/login', {}, { authAttempt: true, adapter });
    assert.equal(calls, 2); assert.equal(response.data.token, 'new-account-token');
    assert.equal(session.apiSession().invalid, false);
});

test('login is possible after an expired session, but a late login cannot overwrite a newer account', async () => {
    const [{ default: api }, session] = await modules;
    values.clear(); session.invalidateApiSession(); window.location.pathname = '/login';
    const response = await api.post('/auth/login', {}, { authAttempt: true, adapter: async config => ({ config, status: 200, data: { token: 'fresh' } }) });
    assert.equal(response.data.token, 'fresh');
    session.setApiToken(null);
    let complete, entered; const started = new Promise(resolve => { entered = resolve; });
    const pending = api.post('/auth/login', {}, { authAttempt: true, adapter: config => new Promise(resolve => { complete = () => resolve({ config, status: 200, data: { token: 'old-login' } }); entered(); }) });
    await started; values.set('token', 'newer-account'); session.setApiToken('newer-account'); complete();
    await assert.rejects(pending, error => error.code === 'ERR_CANCELED');
    assert.equal(session.apiSession().token, 'newer-account');
});
