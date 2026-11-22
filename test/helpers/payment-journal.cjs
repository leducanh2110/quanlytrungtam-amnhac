// Unit-test adapter only. Actual MongoDB concurrency and durable recovery are
// covered separately by npm run test:db; this never connects to a database.
exports.install = mock => {
    const Transaction = require('../../src/modules/payments/transaction.model.js');
    const events = new Map();
    const query = value => ({ select: async () => value });
    mock.method(Transaction, 'findOneAndUpdate', (filter, update) => {
        if (update.$setOnInsert) {
            if (!events.has(filter._id)) events.set(filter._id, { ...update.$setOnInsert });
            return query(events.get(filter._id));
        }
        const event = events.get(filter._id);
        if (!event || event.conflictAt || event.lockUntil > new Date()) return query(null);
        Object.assign(event, update.$set); return query(event);
    });
    mock.method(Transaction, 'findById', id => query(events.get(id)));
    mock.method(Transaction, 'updateOne', async (filter, update) => {
        const event = events.get(filter._id);
        if (!event || (filter.lockToken && event.lockToken !== filter.lockToken)) return { matchedCount: 0 };
        Object.assign(event, update.$set); for (const key of Object.keys(update.$unset || {})) delete event[key];
        return { matchedCount: 1 };
    });
    return events;
};
