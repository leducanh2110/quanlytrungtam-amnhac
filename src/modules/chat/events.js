const { EventEmitter } = require('events');
const events = new EventEmitter();
events.setMaxListeners(0);
const publish = (conversationId, type) => {
    const update = { conversationId: String(conversationId), type };
    events.emit(`conversation:${conversationId}`, update);
    events.emit('admins', update);
};
const subscribe = (room, listener) => {
    events.on(room, listener);
    return () => events.off(room, listener);
};
module.exports = { publish, subscribe };
