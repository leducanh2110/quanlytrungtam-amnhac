require('./config/env.js');
const { createApp } = require('./app.js');
const connectDB = require('./config/db.js');
const { startEmailWorker } = require('./modules/payments/service.js');
const { startupStep, logStartupError } = require('./config/startup-error.js');
async function start() {
    await startupStep('configuration', () => require('./config/validate.js')());
    const app = await startupStep('application', () => createApp());
    await startupStep('database-connect', connectDB);
    // Every model's indexes, including payment deduplication, must succeed before
    // accepting traffic. Transient network failures are retried, never ignored.
    await require('./config/model-indexes.js').initializeModels();
    await startupStep('course-slugs', () => require('./config/database-retry.js').retryDatabase(
        () => require('./modules/courses/slugs.js').backfill(), { stage: 'course-slugs' }));
    const PORT = process.env.PORT || 5000;
    const server = await startupStep('http-listen', () => new Promise((resolve, reject) => {
        const listener = app.listen(PORT);
        listener.once('error', reject);
        listener.once('listening', () => { listener.removeListener('error', reject); resolve(listener); });
    }));
    let emailTimer, noticeTimer, cleanupTimer;
    let stopping;
    const stop = () => stopping ||= (async () => {
        server.close(); server.closeAllConnections(); clearInterval(cleanupTimer);
        await Promise.all([emailTimer?.stop(), noticeTimer?.stop()]);
        require('./shared/storage/objects.js').close();
        require('./shared/storage/public-images.js').clear();
        await require('mongoose').disconnect();
        process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop);
    })();
    try {
        await startupStep('workers', () => {
            emailTimer = startEmailWorker();
            noticeTimer = require('./modules/tuition/service.js').startNoticeWorker();
            cleanupTimer = setInterval(() => require('./modules/materials/storage.js').retryCleanup().catch(() => console.error('Storage cleanup deferred.')), 60000);
            cleanupTimer.unref();
        });
    } catch (error) { await stop(); throw error; }
    process.once('SIGTERM', stop); process.once('SIGINT', stop);
    console.log(`Server started on port ${server.address().port}.`);
    return { server, stop };
};

if (require.main === module) start().catch(async error => {
    process.exitCode = 1;
    logStartupError(error);
    try { await require('mongoose').disconnect(); }
    catch (cause) {
        const shutdown = new Error('Database disconnect failed.', { cause });
        shutdown.startupStage = 'shutdown';
        logStartupError(shutdown);
    }
});
module.exports = { start };
