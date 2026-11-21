const { startupStep } = require('./startup-error.js');
const { retryDatabase } = require('./database-retry.js');

async function initializeModels(models = require('mongoose').models) {
    const ordered = Object.values(models).sort((a, b) => a.modelName === 'Checkout' ? -1 : b.modelName === 'Checkout' ? 1 : a.modelName.localeCompare(b.modelName));
    for (const model of ordered) {
        const stage = `indexes:${model.modelName}`;
        await startupStep(stage, () => retryDatabase(async () => {
            await model.createCollection();
            // createIndexes adds declared indexes without dropping existing ones.
            // Unlike init(), it does not reuse a cached rejected Promise.
            if (model.modelName === 'Checkout') {
                await require('../modules/payments/indexes.js')(model, () => model.createIndexes());
            } else await model.createIndexes();
        }, { stage }));
    }
    console.log(`Database indexes ready (${ordered.length} models).`);
    return ordered.length;
}

module.exports = { initializeModels };
