require('./config/env.js');
const { createApp } = require('./app.js');
const connectDB = require('./config/db.js');
const { startEmailWorker } = require('./modules/payments/service.js');
async function start() {
    require('./config/validate.js')();
    const app = createApp();
    await connectDB();
    // Payment deduplication must exist before any webhook can be accepted.
    await Promise.all([
        require('./modules/payments/indexes.js')(require('./modules/payments/checkout.model.js')),
        require('./modules/enrollments/consultation.model.js').init(),
        require('./modules/chat/conversation.model.js').init(),
        require('./modules/chat/message.model.js').init(),
        require('./modules/tuition/model.js').init(),
        require('./modules/payments/coupon.model.js').init(),
        require('./modules/lectures/progress.model.js').init(),
        require('./modules/courses/model.js').init(),
        require('./shared/storage/cleanup.model.js').init(),
    ]);
    await require('./modules/courses/slugs.js').backfill();
    const emailTimer = startEmailWorker();
    const noticeTimer = require('./modules/tuition/service.js').startNoticeWorker();
    const cleanupTimer = setInterval(() => require('./modules/materials/storage.js').retryCleanup().catch(() => console.error('Storage cleanup deferred.')), 60000);
    cleanupTimer.unref();
    const PORT = process.env.PORT || 5000;
    const server = app.listen(PORT, () => {
        console.log(`🚀 Server started on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
    });
    let stopping;
    const stop = () => stopping ||= (async () => {
        server.close(); server.closeAllConnections(); clearInterval(cleanupTimer);
        await Promise.all([emailTimer.stop(), noticeTimer.stop()]);
        await require('mongoose').disconnect();
        process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop);
    })();
    process.once('SIGTERM', stop); process.once('SIGINT', stop);
    return { server, stop };
};

if (require.main === module) start().catch(async () => { console.error('Cannot start server. Check database and configuration.'); await require('mongoose').disconnect(); process.exitCode = 1; });
module.exports = { start };
