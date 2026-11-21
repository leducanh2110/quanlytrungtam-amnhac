const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
class MemoryStorage {
    values = new Map();
    getItem(key) { return this.values.get(key) ?? null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
}
const original = { window: global.window, localStorage: global.localStorage, sessionStorage: global.sessionStorage };
global.window = new EventTarget(); global.localStorage = new MemoryStorage(); global.sessionStorage = new MemoryStorage();
const modules = Promise.all([import('../frontend/src/features/cart/cartStorage.js'), import('../frontend/src/lib/session.js')]);
const course = { courseId: 'c'.repeat(24), title: 'Course A', format: 'self_paced', price: 100000, quantity: 1 };
const tab = { type: 'tab', productId: 'd'.repeat(24), title: 'Tab B', price: 20000, quantity: 1 };
beforeEach(async () => { localStorage.values.clear(); sessionStorage.values.clear(); const [, auth] = await modules; auth.setApiToken(null); });
after(() => Object.assign(global, original));
async function account(id, token) {
    const [cart, auth] = await modules;
    localStorage.setItem('user', JSON.stringify({ id: id.repeat(24) })); localStorage.setItem('token', token); auth.setApiToken(token);
    return cart.currentCartSession();
}

test('logout clears account cart and selections and exposes an empty guest cart', async () => {
    const [cart, auth] = await modules; const a = await account('1', 'fixture-A');
    cart.writeCart([course, tab], a); cart.writeCartSelection([`course:${course.courseId}`], a);
    cart.clearCartSession(); localStorage.removeItem('token'); localStorage.removeItem('user'); auth.setApiToken(null);
    assert.deepEqual(cart.readCart(), []); assert.equal(localStorage.getItem(a.cartKey), null);
    assert.equal(localStorage.getItem(a.selectionKey), null);
    const b = await account('2', 'fixture-B'); assert.deepEqual(cart.readCart(b), []); assert.deepEqual(cart.readCartSelection(b), []);
});

test('account A and B have separate course/tab carts even if authentication changes without logout', async () => {
    const [cart] = await modules; const a = await account('1', 'fixture-A'); cart.writeCart([course], a);
    const b = await account('2', 'fixture-B'); assert.deepEqual(cart.readCart(b), []); cart.writeCart([tab], b);
    assert.deepEqual(cart.readCart(a), []); assert.deepEqual(cart.readCart(b), [tab]);
    const again = await account('1', 'fixture-A2'); assert.deepEqual(cart.readCart(again), [course]);
});

test('late old-session effects and callbacks cannot save carts or selection preferences into a new account', async () => {
    const [cart] = await modules; const a = await account('1', 'fixture-A'); cart.writeCart([course], a);
    const b = await account('2', 'fixture-B'); cart.writeCart([tab], b);
    assert.equal(cart.writeCart([], a), false); assert.equal(cart.writeCartSelection([`tab:${tab.productId}`], a), false);
    assert.deepEqual(cart.readCart(b), [tab]); assert.deepEqual(cart.readCartSelection(b), []);
    cart.clearCartSession(a); assert.deepEqual(cart.readCart(b), [tab], 'Stale cleanup must not erase B');
});

test('legacy shared-browser carts and checkout selections are discarded rather than assigned to a user', async () => {
    const [cart] = await modules;
    localStorage.setItem('guitar-center-cart', JSON.stringify([course]));
    localStorage.setItem('guitar-center-cart-unselected', JSON.stringify([`course:${course.courseId}`]));
    await account('2', 'fixture-B'); assert.deepEqual(cart.readCart(), []);
    assert.equal(localStorage.getItem('guitar-center-cart'), null); assert.equal(localStorage.getItem('guitar-center-cart-unselected'), null);
});

test('guest carts persist only in the current tab, and only a genuine guest cart transfers on successful login', async () => {
    const [cart] = await modules; const guest = cart.currentCartSession();
    cart.writeCart([course, tab], guest); cart.writeCartSelection([`tab:${tab.productId}`], guest);
    assert.equal(localStorage.getItem(guest.cartKey), null); assert.ok(sessionStorage.getItem(guest.cartKey));
    const snapshot = cart.prepareCartLogin(); const a = await account('1', 'fixture-A'); cart.completeCartLogin(snapshot);
    assert.deepEqual(cart.readCart(a), [course, tab]); assert.deepEqual(cart.readCartSelection(a), [`tab:${tab.productId}`]);
    assert.equal(sessionStorage.getItem(guest.cartKey), null); assert.equal(sessionStorage.getItem(guest.selectionKey), null);
    const old = cart.prepareCartLogin(); assert.equal(old, null); const b = await account('2', 'fixture-B'); cart.completeCartLogin(old);
    assert.deepEqual(cart.readCart(b), []);
});

test('guest merge deduplicates products and limits the cart without losing checkout exclusions', async () => {
    const [cart] = await modules; const guest = cart.currentCartSession(); cart.writeCart([course, tab], guest);
    cart.writeCartSelection([`course:${course.courseId}`], guest); const snapshot = cart.prepareCartLogin();
    const a = await account('1', 'fixture-A'); cart.writeCart([course], a); cart.completeCartLogin(snapshot);
    assert.equal(cart.readCart(a).length, 2); assert.deepEqual(cart.readCartSelection(a), [`course:${course.courseId}`]);
});

test('cross-tab auth changes invalidate the old visible owner before any stale cart write', async () => {
    const [cart] = await modules; const a = await account('1', 'fixture-A'); cart.writeCart([course], a);
    localStorage.setItem('token', 'fixture-B'); localStorage.setItem('user', JSON.stringify({ id: '2'.repeat(24) }));
    assert.equal(cart.currentCartSession(), null); assert.deepEqual(cart.readCart(a), []); assert.equal(cart.writeCart([tab], a), false);
});

test('missing or corrupt account identity never falls back to another account or guest cart', async () => {
    const [cart] = await modules; const a = await account('1', 'fixture-A'); cart.writeCart([course], a);
    localStorage.setItem('user', '{bad-json'); assert.equal(cart.currentCartSession(), null); assert.deepEqual(cart.readCart(), []);
    assert.equal(cart.writeCart([tab], null), false);
});

test('an old account cleanup cannot erase a newly created guest cart', async () => {
    const [cart, auth] = await modules; const a = await account('1', 'fixture-A');
    cart.clearCartSession(a); localStorage.removeItem('token'); localStorage.removeItem('user'); auth.setApiToken(null);
    const guest = cart.currentCartSession(); cart.writeCart([tab], guest);
    cart.clearCartSession(a); assert.deepEqual(cart.readCart(guest), [tab]);
});
