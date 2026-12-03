const storeKinds = ['course', 'cart', 'digital'];
// Older store orders may predate the kind field.
const storeFilter = { kind: { $in: [...storeKinds, null] } };
const isStoreOrder = order => order.kind == null || storeKinds.includes(order.kind);

module.exports = { storeKinds, storeFilter, isStoreOrder };
