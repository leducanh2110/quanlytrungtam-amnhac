const { ipKeyGenerator } = require('express-rate-limit');
const MAX_FAILURES = 5, COOLDOWN = 5 * 60 * 1000;

// Client-wide, not email-wide: changing accounts cannot bypass the cooldown.
// No user records or credentials are stored here. State lasts for this process.
module.exports = function createLoginLimiter({ now = Date.now } = {}) {
    const clients = new Map();
    return (req, res, next) => {
        const time = now(), key = ipKeyGenerator(req.ip);
        let state = clients.get(key);
        if (state && state.inFlight === 0 && state.expiresAt <= time) { clients.delete(key); state = null; }
        if (!state) {
            if (clients.size >= 10000) {
                for (const [id, entry] of clients) if (!entry.inFlight && entry.expiresAt <= time) clients.delete(id);
                if (clients.size >= 10000) return res.status(503).json({ message: 'Máy chủ đang bận. Vui lòng thử lại sau.' });
            }
            state = { failures: 0, inFlight: 0, expiresAt: time + COOLDOWN, blockedUntil: 0 };
            clients.set(key, state);
        }
        if (state.blockedUntil > time) {
            const seconds = Math.ceil((state.blockedUntil - time) / 1000);
            res.set('Retry-After', String(seconds));
            return res.status(429).json({ code: 'LOGIN_RATE_LIMITED', message: 'Bạn đã đăng nhập sai 5 lần. Vui lòng chờ 5 phút trước khi thử lại.', attemptsRemaining: 0, retryAfterSeconds: seconds });
        }
        if (state.failures + state.inFlight >= MAX_FAILURES) {
            res.set('Retry-After', '1');
            return res.status(429).json({ code: 'LOGIN_REQUEST_IN_PROGRESS', message: 'Đang xử lý các lần đăng nhập trước. Vui lòng chờ rồi thử lại.', retryAfterSeconds: 1 });
        }
        state.inFlight++;
        let released = false;
        const release = () => { if (!released) { released = true; state.inFlight--; } };
        res.once('finish', release); res.once('close', release);
        const json = res.json;
        res.json = function (body) {
            if (res.statusCode === 401 && ['ACCOUNT_NOT_FOUND', 'INVALID_PASSWORD'].includes(body?.code)) {
                state.failures++;
                if (state.failures >= MAX_FAILURES) state.blockedUntil = state.expiresAt = now() + COOLDOWN;
                body = { ...body, attemptsRemaining: Math.max(0, MAX_FAILURES - state.failures),
                    ...(state.blockedUntil ? { retryAfterSeconds: Math.ceil((state.blockedUntil - now()) / 1000) } : {}) };
                if (state.blockedUntil) res.set('Retry-After', String(body.retryAfterSeconds));
            } else if (res.statusCode < 300 || body?.code === 'EMAIL_NOT_VERIFIED') {
                state.failures = 0; state.blockedUntil = 0; state.expiresAt = now() + COOLDOWN;
            }
            return json.call(this, body);
        };
        next();
    };
};
