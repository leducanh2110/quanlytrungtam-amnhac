const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Conversation = require('../src/modules/chat/conversation.model.js');
const Message = require('../src/modules/chat/message.model.js');
const events = require('../src/modules/chat/events.js');
const controller = require('../src/modules/chat/controller.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const ids = { student: '0123456789abcdef01234561', teacher: '0123456789abcdef01234562', admin: '0123456789abcdef01234563', thread: '0123456789abcdef01234564', message: '0123456789abcdef01234565' };
const guestToken = 'a'.repeat(64);
const digest = crypto.createHash('sha256').update(guestToken).digest('hex');
const clientId = '01234567-89ab-cdef-0123-456789abcdef';
const query = result => ({ sort() { return this; }, limit() { return this; }, then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); } });
afterEach(() => mock.restoreAll());
async function serve(t) {
    mock.method(jwt, 'verify', role => ({ id: ids[role] }));
    mock.method(User, 'findById', id => ({ select: async () => ({ _id: id, studentSince: new Date(0), role: Object.keys(ids).find(role => ids[role] === id), name: 'Server name', email: 'account@example.com' }) }));
    const app = express(); app.use(express.json()); app.use('/api/chat', require('../src/modules/chat/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const base = `http://127.0.0.1:${server.address().port}/api/chat`;
    return (path, { role, guest, method = 'GET', body } = {}) => fetch(base + path, { method,
        headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}), ...(guest ? { 'X-Chat-Token': guest } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
}

test('teacher and unregistered account can open a direct chat without an enrollment', async t => {
    mock.method(Conversation, 'findOne', async () => null);
    const created = [];
    mock.method(Conversation, 'create', async data => { created.push(data); return { _id: ids.thread, ...data }; });
    const request = await serve(t);
    for (const role of ['student', 'teacher']) {
        const result = await request('/session', { role, method: 'POST', body: { role: 'admin', user: ids.admin } });
        assert.equal(result.status, 200); assert.equal(created.at(-1).user, ids[role]);
        assert.equal((await result.json()).name, 'Server name');
    }
});
test('anonymous chat stores only a hash and ignores spoofed roles or user ids', async t => {
    mock.method(Conversation, 'findOne', async () => null);
    let saved;
    mock.method(Conversation, 'create', async data => { saved = data; return { _id: ids.thread, ...data }; });
    const request = await serve(t);
    const result = await request('/session', { guest: guestToken, method: 'POST', body: { name: 'Guest', email: 'guest@example.com', role: 'admin', user: ids.admin } });
    assert.equal(result.status, 200); assert.equal(saved.guestHash, digest); assert.equal(saved.user, undefined);
    const data = await result.json(); assert.equal(data.guestHash, undefined); assert.equal(data.token, undefined);
});
test('existing guest session is recovered with the same token without making a duplicate', async t => {
    mock.method(Conversation, 'findOne', async filter => {
        assert.equal(filter.guestHash, digest); assert.deepEqual(filter.user, { $exists: false });
        return { _id: ids.thread, guestName: 'Guest' };
    });
    const create = mock.method(Conversation, 'create', () => { throw new Error('Must reuse'); });
    const request = await serve(t);
    assert.equal((await request('/session', { guest: guestToken, method: 'POST', body: {} })).status, 200);
    assert.equal(create.mock.callCount(), 0);
});
test('a conversation id without its guest token cannot expose history', async t => {
    const find = mock.method(Conversation, 'findOne', () => { throw new Error('No identity'); });
    const request = await serve(t);
    assert.equal((await request(`/${ids.thread}/messages`)).status, 404); assert.equal(find.mock.callCount(), 0);
});
test('participants cannot read or write another users chat; sender identity is server-derived', async t => {
    mock.method(Conversation, 'findOne', async filter => { assert.equal(filter.user, ids.teacher); return null; });
    const request = await serve(t);
    assert.equal((await request(`/${ids.thread}/messages`, { role: 'teacher' })).status, 404);
    assert.equal((await request(`/${ids.thread}/messages`, { role: 'teacher', method: 'POST', body: { text: 'Hello', clientId, authorType: 'admin' } })).status, 404);
});
test('plain text and multiline messages are saved once when the client retries', async t => {
    mock.method(Conversation, 'findOne', async () => ({ _id: ids.thread, user: ids.student }));
    let saved, creates = 0;
    mock.method(Message, 'create', async data => {
        if (creates++) throw Object.assign(new Error('duplicate'), { code: 11000 });
        saved = { _id: ids.message, ...data }; return saved;
    });
    mock.method(Message, 'findOne', async filter => {
        assert.equal(filter.senderKey, `user:${ids.student}`); assert.equal(filter.clientId, clientId); return saved;
    });
    const request = await serve(t);
    for (let attempt = 0; attempt < 2; attempt++) {
        const result = await request(`/${ids.thread}/messages`, { role: 'student', method: 'POST', body: { text: '<hello> & https://example.com\nSecond line', clientId, authorType: 'admin' } });
        assert.equal(result.status, 201);
        const data = await result.json(); assert.equal(data.authorType, 'participant'); assert.equal(data.senderKey, undefined);
        assert.equal(data.text, '<hello> & https://example.com\nSecond line');
    }
    assert.equal(saved.senderName, 'Server name');
});
test('admin inbox enforces its role, validates groups, and derives categories from database roles and paid courses', async t => {
    const aggregate = mock.method(Conversation, 'aggregate', async pipeline => {
        const stages = pipeline.filter(stage => stage.$lookup).map(stage => stage.$lookup);
        assert.ok(stages.some(stage => stage.from === 'checkouts'));
        assert.ok(!stages.some(stage => stage.from === 'classes' || stage.from === 'enrollments'));
        const grouping = pipeline.find(stage => stage.$set?.group).$set.group.$switch;
        assert.equal(grouping.branches[0].then, 'teachers'); assert.equal(grouping.branches[1].then, 'students'); assert.equal(grouping.default, 'guests');
        const facet = pipeline.at(-1).$facet;
        assert.equal(facet.threads[0].$match.group, 'teachers');
        assert.equal(facet.threads.at(-1).$project.guestHash, undefined);
        return [{ counts: [{ _id: 'teachers', total: 1, unread: 1 }], threads: [] }];
    });
    const request = await serve(t);
    assert.equal((await request('/inbox')).status, 401);
    assert.equal((await request('/inbox', { role: 'teacher' })).status, 403);
    assert.equal((await request('/inbox?group=invalid', { role: 'admin' })).status, 400);
    assert.equal((await request('/inbox?group=teachers', { role: 'admin' })).status, 200);
    assert.equal(aggregate.mock.callCount(), 1);
});
test('admin replies are labeled admin and can only target a persisted thread', async t => {
    mock.method(Conversation, 'findOne', async filter => { assert.equal(filter.user, undefined); return { _id: ids.thread }; });
    mock.method(Message, 'create', async data => { assert.equal(data.authorType, 'admin'); return { _id: ids.message, ...data }; });
    const request = await serve(t);
    const result = await request(`/${ids.thread}/messages`, { role: 'admin', method: 'POST', body: { text: 'Welcome', clientId } });
    assert.equal(result.status, 201); assert.equal((await result.json()).senderName, 'Server name');
});
test('read receipt acknowledges the displayed message only and uses a monotonic cursor', async t => {
    mock.method(Conversation, 'findOne', async () => ({ _id: ids.thread }));
    mock.method(Message, 'findOne', async filter => { assert.equal(filter.conversation, ids.thread); return { _id: ids.message }; });
    mock.method(Conversation, 'updateOne', async (filter, update) => { assert.deepEqual(update, { $max: { adminReadId: ids.message } }); });
    const request = await serve(t);
    assert.equal((await request(`/${ids.thread}/read`, { role: 'admin', method: 'POST', body: { messageId: ids.message } })).status, 200);
});
test('already read messages do not generate another notification loop', async t => {
    mock.method(Conversation, 'findOne', async () => ({ _id: ids.thread, participantReadId: ids.message }));
    mock.method(Message, 'findOne', async () => ({ _id: ids.message }));
    const publish = mock.method(events, 'publish', () => {});
    const request = await serve(t);
    assert.equal((await request(`/${ids.thread}/read`, { role: 'student', method: 'POST', body: { messageId: ids.message } })).status, 200);
    assert.equal(publish.mock.callCount(), 0);
});
test('message history is paginated and excludes sender credentials', async t => {
    mock.method(Conversation, 'findOne', async () => ({ _id: ids.thread, adminReadId: ids.message }));
    mock.method(Message, 'find', filter => {
        assert.equal(filter.conversation, ids.thread);
        return query(Array.from({ length: 51 }, (_, i) => ({ _id: String(99 - i), text: 'History', senderKey: 'private', authorType: 'participant' })));
    });
    const request = await serve(t);
    const data = await (await request(`/${ids.thread}/messages`, { role: 'student' })).json();
    assert.equal(data.messages.length, 50); assert.equal(data.hasMore, true); assert.equal(data.messages[0].senderKey, undefined);
    assert.equal(data.otherReadId, ids.message);
});
test('SSE sends live updates for the owned room and does not leak another conversation', async t => {
    mock.method(Conversation, 'findOne', async filter => { assert.equal(filter.guestHash, digest); return { _id: ids.thread }; });
    const request = await serve(t);
    const response = await request('/events', { guest: guestToken });
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const reader = response.body.getReader();
    const initial = new TextDecoder().decode((await reader.read()).value); assert.match(initial, /event: ready/);
    events.publish('other-room', 'secret'); events.publish(ids.thread, 'message');
    const update = new TextDecoder().decode((await reader.read()).value);
    assert.match(update, /event: update/); assert.match(update, new RegExp(ids.thread)); assert.doesNotMatch(update, /other-room|secret/);
    await reader.cancel();
});
test('chat validation rejects empty, oversized and malformed message requests', async t => {
    const find = mock.method(Conversation, 'findOne', () => { throw new Error('Validation must run first'); });
    const request = await serve(t);
    for (const body of [{ text: ' ', clientId }, { text: 'x'.repeat(4001), clientId }, { text: 'Hi', clientId: 'invalid' }]) {
        assert.equal((await request(`/${ids.thread}/messages`, { role: 'student', method: 'POST', body })).status, 400);
    }
    assert.equal(find.mock.callCount(), 0);
});
test('conversation and message schemas protect unique sessions and retries', () => {
    assert.equal(Conversation.schema.path('guestHash').options.select, false);
    assert.ok(Conversation.schema.indexes().some(([keys, options]) => keys.user && options.unique && options.partialFilterExpression));
    assert.ok(Message.schema.indexes().some(([keys, options]) => keys.clientId && keys.senderKey && options.unique));
    assert.ok(controller.guestHash({ get: () => 'invalid' }) === null);
});
