const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
class MemoryStorage {
    values = new Map();
    get length() { return this.values.size; }
    key(index) { return [...this.values.keys()][index] ?? null; }
    getItem(key) { return this.values.get(key) ?? null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
}
const original = { window: global.window, localStorage: global.localStorage, sessionStorage: global.sessionStorage };
global.window = new EventTarget(); window.location = { pathname: '/tabs', href: '/tabs' };
global.localStorage = new MemoryStorage(); global.sessionStorage = new MemoryStorage();
let adapter;
const modules = (async () => {
    const { default: axios } = await import('../frontend/node_modules/axios/index.js');
    original.axios = axios; original.adapter = axios.defaults.adapter;
    axios.defaults.adapter = config => adapter(config);
    return Promise.all([import('../frontend/src/features/tabs/api/tabStore.js'), import('../frontend/src/lib/session.js')]);
})();
const id = '1'.repeat(24), token = 'a'.repeat(64);
beforeEach(async () => { localStorage.values.clear(); sessionStorage.values.clear(); const [, session] = await modules; session.setApiToken(null); });
after(() => { Object.assign(global, { window: original.window, localStorage: original.localStorage, sessionStorage: original.sessionStorage }); original.axios.defaults.adapter = original.adapter; });

test('legacy shared-browser orders and draft tokens are removed without deleting the shopping cart', async () => {
    const [tabs] = await modules;
    localStorage.setItem('tab-purchases', JSON.stringify([{ id, title: 'OTHER ACCOUNT PRIVATE', token }]));
    localStorage.setItem('tab-draft:old:private@example.test', token);
    localStorage.setItem('tab-cart-draft:old:private@example.test', token);
    localStorage.setItem('guitar-center-cart', 'keep-cart');
    assert.deepEqual(tabs.readPurchases(), []);
    assert.equal(localStorage.getItem('tab-purchases'), null);
    assert.equal(localStorage.getItem('tab-draft:old:private@example.test'), null);
    assert.equal(localStorage.getItem('tab-cart-draft:old:private@example.test'), null);
    assert.equal(localStorage.getItem('guitar-center-cart'), 'keep-cart');
});

test('guest checkout can resume in the current tab but does not persist purchase tokens in localStorage', async () => {
    const [tabs] = await modules;
    tabs.savePurchase({ _id: id, productTitle: 'Guest purchase' }, token);
    assert.equal(tabs.readPurchases()[0].token, token);
    assert.equal(localStorage.getItem('tab-purchases'), null);
    sessionStorage.values.clear(); assert.deepEqual(tabs.readPurchases(), []);
});

test('account purchases never leave a reusable anonymous purchase token after logout', async () => {
    const [tabs, session] = await modules;
    localStorage.setItem('token', 'A'); localStorage.setItem('user', JSON.stringify({ id })); session.setApiToken('A');
    tabs.savePurchase({ _id: id, productTitle: 'Account A' }, token);
    localStorage.removeItem('token'); localStorage.removeItem('user'); session.setApiToken(null);
    assert.deepEqual(tabs.readPurchases(), []);
});

test('checkout drafts remain idempotent within a session and late purchases cannot be saved into a new account', async () => {
    const [tabs, session] = await modules;
    const first = tabs.purchaseDraft('tab-draft:fixture:guest@example.test', () => token);
    const retry = tabs.purchaseDraft(first.key, () => assert.fail('A retry needs the same idempotency token'));
    assert.equal(retry.token, first.token);
    localStorage.setItem('token', 'B'); localStorage.setItem('user', JSON.stringify({ id: '2'.repeat(24) })); session.setApiToken('B');
    assert.equal(tabs.finishPurchase({ _id: id }, first), false);
    assert.deepEqual(tabs.readPurchases(), []);
    assert.equal(sessionStorage.getItem(first.key), null);
    assert.equal(sessionStorage.getItem('tab-purchases'), null);
});

test('late tab-order responses are discarded after an account change and cannot reveal private data', async () => {
    const [tabs, session] = await modules;
    localStorage.setItem('token', 'A'); session.setApiToken('A');
    let complete, entered; const started = new Promise(resolve => { entered = resolve; });
    adapter = config => new Promise(resolve => { complete = () => resolve({ config, data: { customerEmail: 'private-a@example.test' }, status: 200 }); entered(); });
    const pending = tabs.tabStore.order(id, token); await started;
    localStorage.setItem('token', 'B'); session.setApiToken('B'); complete();
    await assert.rejects(pending, error => error.code === 'ERR_CANCELED');
});

test('authenticated tab-order requests carry the current account, while guests keep using their token', async () => {
    const [tabs, session] = await modules; const sent = [];
    adapter = async config => { sent.push(config); return { config, data: {}, status: 200 }; };
    localStorage.setItem('token', 'A'); session.setApiToken('A'); await tabs.tabStore.order(id);
    assert.equal(sent[0].headers.Authorization, 'Bearer A');
    localStorage.removeItem('token'); session.setApiToken(null); await tabs.tabStore.order(id, token);
    assert.equal(sent[1].headers.Authorization, undefined); assert.equal(sent[1].headers['X-Order-Token'], token);
});
