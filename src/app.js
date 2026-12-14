const express = require('express');
const path = require('path');
const fs = require('node:fs');
const paths = require('./config/paths.js');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const morgan = require('morgan');

const { globalLimiter } = require('./middlewares/rateLimiter.js');
const { notFound, errorHandler } = require('./middlewares/errorHandler.js');

function createApp() {
    const app = express();
    app.set('trust proxy', require('./config/proxy.js')());
    app.use((req, res, next) => {
        if (/^\/(api|uploads|health|admin|student|teacher|dashboard|profile|consultations|course-consultations|cart|activate|contact|login|register|forgot-password|reset-password|verify-email)(\/|$)/i.test(req.path)
            || /^\/tabs\/orders(\/|$)/i.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow');
        next();
    });
    const storageOrigins = require('./shared/storage/objects.js').enabled() && process.env.B2_ENDPOINT
        ? [new URL(process.env.B2_ENDPOINT).origin] : [];
    app.get('/health/live', (req, res) => res.json({ status: 'ok' }));
    // Vercel rewrites /api/* to this service. Keep a public liveness alias so
    // the frontend can wake an idle instance before the user submits login.
    app.get('/api/health/live', (req, res) => res.json({ status: 'ok' }));
    app.get('/health/ready', (req, res) => {
        const ready = require('mongoose').connection.readyState === 1;
        res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not-ready' });
    });

    app.use(helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' }, // cho phép load ảnh/file từ /uploads
        contentSecurityPolicy: { directives: {
            imgSrc: ["'self'", 'data:', 'blob:', 'https://vietqr.app', 'https://qr.sepay.vn', ...storageOrigins],
            mediaSrc: ["'self'", 'https:', 'blob:'],
            frameSrc: ["'self'", 'blob:', ...storageOrigins],
            connectSrc: ["'self'", ...storageOrigins],
        } },
    }));

    app.use(cors({
        origin: process.env.CORS_ORIGIN || '*',
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Order-Token', 'X-Chat-Token'],
        credentials: true,
    }));

    app.use('/api', globalLimiter);

    if (process.env.NODE_ENV !== 'test') {
        app.use(morgan('dev', { skip: req => req.path.startsWith('/api/tabs/delivery/') }));
    }

    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    app.use(mongoSanitize({
        replaceWith: '_',
        onSanitize: ({ req, key }) => {
            console.warn(`[SECURITY] Blocked NoSQL injection attempt on ${key}`);
        },
    }));

    app.use(hpp());

    app.use('/uploads', require('./modules/materials/legacyAccess.js'), require('./shared/storage/public-images.js').middleware, async (req, res, next) => {
        try { if (!await require('./shared/storage/objects.js').redirect(req, res, path.join(paths.uploads, req.path))) next(); } catch (error) { next(error); }
    }, express.static(paths.uploads), (req, res) => res.status(404).json({ code: 'FILE_NOT_FOUND', message: 'Không tìm thấy tệp.' }));

    app.use('/api', require('./routes.js'));

    if (process.env.NODE_ENV === 'production' && fs.existsSync(path.join(paths.frontendDist, 'index.html'))) {
        app.use('/api', notFound);
        app.use(express.static(paths.frontendDist));
        
        app.get('*', (req, res) => {
            res.sendFile(path.join(paths.frontendDist, 'index.html'));
        });
    } else if (process.env.NODE_ENV !== 'production') {
        app.get('/', (req, res) => {
            res.send('API DAT music center is running in Development mode...');
        });
    }
    app.use(notFound);      // 404 handler
    app.use(errorHandler);  // Centralized error handler

    return app;
}
module.exports = { createApp };
