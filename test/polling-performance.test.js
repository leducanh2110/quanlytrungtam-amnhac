const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const poller = import('../frontend/src/lib/polling.js');
const flush = () => new Promise(resolve => setImmediate(resolve));
afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

test('P08: slow reads never overlap; concurrent refresh events queue one fresh request', async t => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const releases = []; let count = 0, active = 0, maximum = 0;
    const handle = (await poller).createPoller(async config => {
        assert.equal(config.timeout, 15000); assert.ok(config.signal instanceof AbortSignal);
        count++; active++; maximum = Math.max(maximum, active);
        await new Promise(resolve => releases.push(resolve)); active--;
    });
    t.after(() => { handle.stop(); releases.forEach(resolve => resolve()); });
    handle.start(); await flush();
    for (let i = 0; i < 10; i++) handle.refresh();
    mock.timers.tick(30000); await flush(); assert.equal(count, 1);
    releases[0](); await flush(); mock.timers.tick(0); await flush();
    assert.equal(count, 2); assert.equal(maximum, 1);
    releases[1](); await flush();
});

test('P08: hidden tabs pause requests and cleanup aborts an in-flight read without starting another', async () => {
    mock.timers.enable({ apis: ['setTimeout'] }); let visible = false, count = 0, signal, release;
    const handle = (await poller).createPoller(config => { signal = config.signal; count++; return new Promise(resolve => { release = resolve; }); }, { visible: () => visible });
    await handle.start(); assert.equal(count, 0);
    visible = true; const pending = handle.refresh(); await flush(); assert.equal(count, 1);
    visible = false; handle.pause(); assert.equal(signal.aborted, true);
    handle.stop(); release(); await pending; mock.timers.tick(60000); await flush(); assert.equal(count, 1);
});

test('P08: terminal payment states stop automatic reads but manual refresh can still reload', async () => {
    mock.timers.enable({ apis: ['setTimeout'] }); let count = 0;
    const handle = (await poller).createPoller(async () => { count++; return false; });
    try { await handle.start(); mock.timers.tick(60000); await flush(); assert.equal(count, 1); await handle.refresh(); assert.equal(count, 2); }
    finally { handle.stop(); }
});

test('P08: a transient read error does not create an unhandled rejection or a retry storm', async () => {
    mock.timers.enable({ apis: ['setTimeout'] }); let count = 0;
    const handle = (await poller).createPoller(async () => { count++; throw new Error('fixture unavailable'); });
    try { await handle.start(); assert.equal(count, 1); mock.timers.tick(4999); await flush(); assert.equal(count, 1); mock.timers.tick(1); await flush(); assert.equal(count, 2); }
    finally { handle.stop(); }
});
