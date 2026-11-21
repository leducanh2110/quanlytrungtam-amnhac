// Preserve old course data while replacing the legacy index that permits only
// one missing enrollment. The partial unique index is built before dropping it.
module.exports = async (Checkout, initializeIndexes = () => Checkout.init()) => {
    await initializeIndexes();
    const indexes = await Checkout.collection.indexes();
    const legacy = indexes.find(index => index.name === 'enrollment_1' && index.unique
        && !index.partialFilterExpression && index.key.enrollment === 1);
    if (legacy) await Checkout.collection.dropIndex(legacy.name);
};
