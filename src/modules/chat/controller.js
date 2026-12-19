const crypto = require('crypto');
const mongoose = require('mongoose');
const Conversation = require('./conversation.model.js');
const Message = require('./message.model.js');
const User = require('../users/model.js');
const events = require('./events.js');
const endpoint = require('../../shared/utils/endpoint.js');
const zero = new mongoose.Types.ObjectId('000000000000000000000000');
const guestHash = req => {
    const token = req.get('X-Chat-Token');
    return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
        ? crypto.createHash('sha256').update(token).digest('hex') : null;
};
const identityFilter = req => req.user ? { user: req.user.id }
    : guestHash(req) ? { guestHash: guestHash(req), user: { $exists: false } } : null;
const serialize = message => ({ _id: message._id, conversation: message.conversation,
    clientId: message.clientId, authorType: message.authorType, senderName: message.senderName,
    text: message.recalledAt ? '' : message.text, sentAt: message.sentAt,
    editedAt: message.editedAt, recalledAt: message.recalledAt });
const owned = async req => {
    const identity = req.user?.role === 'admin' ? {} : identityFilter(req);
    return identity ? Conversation.findOne({ _id: req.params.id, ...identity }) : null;
};

exports.session = endpoint(async (req, res) => {
    if (req.user?.role === 'admin') return res.status(400).json({ message: 'Admin vui lòng chọn hội thoại trong hộp thư.' });
    const identity = identityFilter(req);
    if (!identity) return res.status(400).json({ message: 'Thiếu mã phiên chat. Vui lòng mở lại trang.' });
    let thread = await Conversation.findOne(identity);
    if (!thread) {
        if (!req.user && !req.body.name?.trim()) return res.status(400).json({ message: 'Vui lòng nhập tên để bắt đầu trò chuyện.' });
        try {
            thread = await Conversation.create(req.user ? { user: req.user.id } : {
                guestHash: guestHash(req), guestName: req.body.name.trim(), guestEmail: req.body.email?.trim() || '',
            });
        } catch (error) {
            if (error.code !== 11000) throw error;
            thread = await Conversation.findOne(identity);
            if (!thread) throw error;
        }
    }
    res.set('Cache-Control', 'no-store');
    res.json({ _id: thread._id, name: req.user?.name || thread.guestName, email: req.user?.email || thread.guestEmail });
});

exports.inbox = endpoint(async (req, res) => {
    const result = await Conversation.aggregate([
        { $lookup: { from: User.collection.name, localField: 'user', foreignField: '_id', as: 'account' } },
        { $unwind: { path: '$account', preserveNullAndEmptyArrays: true } },
        ...require('../users/roles.js').learnerLookups({ $ifNull: ['$user', null] }),
        { $lookup: { from: Message.collection.name, let: { thread: '$_id' }, pipeline: [
            { $match: { $expr: { $eq: ['$conversation', '$$thread'] } } }, { $sort: { _id: -1 } }, { $limit: 1 },
        ], as: 'last' } },
        { $match: { 'last.0': { $exists: true } } },
        { $lookup: { from: Message.collection.name, let: { thread: '$_id', read: { $ifNull: ['$adminReadId', zero] } }, pipeline: [
            { $match: { authorType: 'participant', $expr: { $and: [{ $eq: ['$conversation', '$$thread'] }, { $gt: ['$_id', '$$read'] }] } } },
            { $count: 'total' },
        ], as: 'unread' } },
        { $set: {
            group: { $switch: { branches: [
                { case: { $eq: ['$account.role', 'teacher'] }, then: 'teachers' },
                { case: require('../users/roles.js').learnerExpression('$account.role', '$account.studentSince'), then: 'students' },
            ], default: 'guests' } },
            name: { $ifNull: ['$account.name', '$guestName'] }, email: { $ifNull: ['$account.email', '$guestEmail'] },
            lastMessage: { $arrayElemAt: ['$last', 0] }, unreadCount: { $ifNull: [{ $arrayElemAt: ['$unread.total', 0] }, 0] },
        } },
        { $facet: {
            counts: [{ $group: { _id: '$group', total: { $sum: 1 }, unread: { $sum: '$unreadCount' } } }],
            threads: [{ $match: { group: req.query.group || 'guests' } }, { $sort: { 'lastMessage._id': -1 } }, { $limit: 100 },
                { $project: { name: 1, email: 1, group: 1, unreadCount: 1,
                    'lastMessage.text': 1, 'lastMessage.sentAt': 1, 'lastMessage.authorType': 1 } }],
        } },
    ]);
    res.set('Cache-Control', 'no-store');
    res.json(result[0] || { counts: [], threads: [] });
});

exports.messages = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    const messages = await Message.find({ conversation: thread._id,
        ...(req.query.before ? { _id: { $lt: req.query.before } } : {}) }).sort({ _id: -1 }).limit(51);
    const hasMore = messages.length > 50;
    res.set('Cache-Control', 'no-store');
    res.json({ messages: messages.slice(0, 50).reverse().map(serialize), hasMore,
        otherReadId: req.user?.role === 'admin' ? thread.participantReadId : thread.adminReadId });
});

exports.send = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    const admin = req.user?.role === 'admin';
    const senderKey = req.user ? `user:${req.user.id}` : `guest:${guestHash(req)}`;
    let message;
    try {
        message = await Message.create({ conversation: thread._id, senderKey, clientId: req.body.clientId,
            authorType: admin ? 'admin' : 'participant', senderName: req.user?.name || thread.guestName || 'Khách', text: req.body.text.trim() });
    } catch (error) {
        if (error.code !== 11000) throw error;
        message = await Message.findOne({ conversation: thread._id, senderKey, clientId: req.body.clientId });
        if (!message) throw error;
    }
    events.publish(thread._id, 'message');
    res.status(201).json(serialize(message));
});

exports.read = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    const message = await Message.findOne({ _id: req.body.messageId, conversation: thread._id });
    if (!message) return res.status(400).json({ message: 'Tin nhắn không thuộc hội thoại này.' });
    const field = req.user?.role === 'admin' ? 'adminReadId' : 'participantReadId';
    if (thread[field] && String(thread[field]) >= String(message._id)) return res.json({ success: true });
    await Conversation.updateOne({ _id: thread._id }, { $max: { [field]: message._id } });
    events.publish(thread._id, 'read');
    res.json({ success: true });
});

exports.edit = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    const admin = req.user?.role === 'admin';
    const message = await Message.findOne({ _id: req.params.messageId, conversation: thread._id,
        authorType: admin ? 'admin' : 'participant' });
    if (!message) return res.status(404).json({ message: 'Không tìm thấy tin nhắn của bạn.' });
    if (message.recalledAt) return res.status(400).json({ message: 'Tin nhắn đã được thu hồi.' });
    message.text = req.body.text.trim(); message.editedAt = new Date(); await message.save();
    events.publish(thread._id, 'message'); res.json(serialize(message));
});

exports.recall = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    const admin = req.user?.role === 'admin';
    const message = await Message.findOne({ _id: req.params.messageId, conversation: thread._id,
        authorType: admin ? 'admin' : 'participant' });
    if (!message) return res.status(404).json({ message: 'Không tìm thấy tin nhắn của bạn.' });
    if (!message.recalledAt) { message.recalledAt = new Date(); message.text = ''; await message.save(); }
    events.publish(thread._id, 'message'); res.json(serialize(message));
});

exports.deleteConversation = endpoint(async (req, res) => {
    const thread = await owned(req);
    if (!thread) return res.status(404).json({ message: 'Không tìm thấy hội thoại của bạn.' });
    await Message.deleteMany({ conversation: thread._id });
    await Conversation.deleteOne({ _id: thread._id });
    events.publish(thread._id, 'deleted'); res.json({ success: true });
});

exports.stream = endpoint(async (req, res) => {
    let room = 'admins';
    if (req.user?.role !== 'admin') {
        const identity = identityFilter(req);
        const thread = identity && await Conversation.findOne(identity);
        if (!thread) return res.status(404).json({ message: 'Vui lòng bắt đầu hội thoại trước.' });
        room = `conversation:${thread._id}`;
    }
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const write = value => { if (!res.writableEnded && !res.destroyed) res.write(value); };
    const unsubscribe = events.subscribe(room, data => write(`event: update\ndata: ${JSON.stringify(data)}\n\n`));
    write('event: ready\ndata: {}\n\n');
    const heartbeat = setInterval(() => write(': heartbeat\n\n'), 20000);
    // Re-authenticate periodically on reconnect rather than leaving expired JWTs open.
    const reconnect = setTimeout(() => res.end(), 55000);
    res.on('close', () => { unsubscribe(); clearInterval(heartbeat); clearTimeout(reconnect); });
});

module.exports.guestHash = guestHash;
