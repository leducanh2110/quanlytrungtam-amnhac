const { randomUUID } = require('node:crypto');
const State = require('./reconciliation.model.js');
const transactions = require('./transactions.js');
const bank = require('./bank.js');
const stateId = 'sepay-v1-bidv';
const enabled = () => process.env.SEPAY_RECONCILIATION_ENABLED === 'true';
const fail = (code, detail = '') => {
    console.error(`[payment-reconciliation] ${JSON.stringify({ code, stage: 'sync', provider: 'sepay-v1' })}`);
    return Object.assign(new Error(`Đối soát SePay chưa hoàn tất (${code}).${detail ? ` ${detail}` : ' Kiểm tra token và cấu hình API.'}`), { code, status: 503, expose: true });
};
const bankTime = date => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');

async function sync() {
    if (!enabled()) return { enabled: false };
    const target = bank.destination();
    const queryAccount = process.env.SEPAY_BIDV_RECONCILIATION_ACCOUNT_NUMBER?.trim();
    const apiToken = process.env.SEPAY_API_TOKEN?.trim();
    if (!apiToken) throw fail('SEPAY_RECONCILIATION_CONFIG', 'Thiếu SEPAY_API_TOKEN.');
    if (!target) throw fail('SEPAY_RECONCILIATION_CONFIG', 'SEPAY_BIDV_VA thiếu hoặc sai định dạng; cần VA BIDV bắt đầu bằng 96247.');
    const token = randomUUID(), now = new Date();
    await State.updateOne({ _id: stateId }, { $setOnInsert: { nextRunAt: new Date(0), initialWindowStart: new Date(Date.now() - 24 * 3600000) } }, { upsert: true });
    const state = await State.findOneAndUpdate({ _id: stateId, nextRunAt: { $lte: now },
        $or: [{ lockUntil: null }, { lockUntil: { $lt: now } }] }, { $set: {
        lockToken: token, lockUntil: new Date(Date.now() + 240000), lastAttemptAt: now,
    } }, { returnDocument: 'after' });
    if (!state) return { enabled: true, busy: true };
    const owned = { _id: state._id, lockToken: token };
    try {
        // V1 deliberately matches the numeric IDs used by the existing SePay
        // webhook and historical checkouts. V2 uses UUIDs; mixing them would
        // misclassify a replay as a different payment. The adapter is isolated.
        const url = new URL('https://my.sepay.vn/userapi/transactions/list');
        const cursor = state.lastTransactionId ? BigInt(state.lastTransactionId) : null;
        // Numeric cursor captures newly ingested/backdated bank transactions.
        // Overlap the last 100 IDs; the journal deduplicates their replays.
        url.search = new URLSearchParams({ ...(queryAccount ? { account_number: queryAccount } : {}), limit: '5000',
            ...(cursor ? { since_id: String(cursor > 100n ? cursor - 100n : 0n) }
                : { transaction_date_min: bankTime(state.initialWindowStart || new Date(Date.now() - 24 * 3600000)), transaction_date_max: bankTime(now) }),
        }).toString();
        const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}`, accept: 'application/json' },
            signal: AbortSignal.timeout(15000), redirect: 'error' });
        if (!response.ok) { await response.body?.cancel().catch(() => {}); throw fail(`SEPAY_RECONCILIATION_HTTP_${response.status}`); }
        // API v1 may return HTTP 200 with an empty body for invalid/missing
        // tokens. Parse explicitly so this is distinguishable from a network
        // outage without ever logging provider content or credentials.
        const raw = await response.text();
        if (!raw.trim()) throw fail('SEPAY_RECONCILIATION_EMPTY_RESPONSE');
        let body;
        try { body = JSON.parse(raw); } catch { throw fail('SEPAY_RECONCILIATION_INVALID_JSON'); }
        if (body.status !== 200 || body.error || !Array.isArray(body.transactions)) throw fail('SEPAY_RECONCILIATION_RESPONSE');
        if (body.transactions.length >= 5000) throw fail('SEPAY_RECONCILIATION_LIMIT'); // Never advance past a possibly truncated window.
        let received = 0, highest = cursor || 0n;
        for (const item of body.transactions) {
            if (typeof item.id !== 'string' || !/^[1-9]\d{0,18}$/.test(item.id)) throw fail('SEPAY_RECONCILIATION_ID');
            if (BigInt(item.id) > highest) highest = BigInt(item.id);
            const incoming = Number(item.amount_in), outgoing = Number(item.amount_out);
            if (!Number.isSafeInteger(incoming) || !Number.isSafeInteger(outgoing) || incoming < 0 || outgoing < 0) throw fail('SEPAY_RECONCILIATION_AMOUNT');
            const payment = { id: item.id, transferType: 'in', transferAmount: incoming,
                accountNumber: item.account_number, gateway: item.bank_brand_name, subAccount: item.sub_account,
                content: item.transaction_content, code: item.code };
            if (incoming === 0 || outgoing !== 0 || !bank.matches(payment, target)) continue;
            await transactions.receive(payment, 'backfill');
            received++;
        }
        await State.updateOne(owned, { $set: { lastSuccessAt: now, ...(highest ? { lastTransactionId: String(highest) } : {}), nextRunAt: new Date(Date.now() + 300000) },
            $unset: { lockToken: 1, lockUntil: 1, errorCode: 1 } });
        return { enabled: true, received };
    } catch (error) {
        const code = /^SEPAY_RECONCILIATION_[A-Z_\d]+$/.test(error.code || '') ? error.code : 'SEPAY_RECONCILIATION_UNAVAILABLE';
        await State.updateOne(owned, { $set: { errorCode: code, nextRunAt: new Date(Date.now() + 300000) }, $unset: { lockToken: 1, lockUntil: 1 } }).catch(() => {});
        throw fail(code);
    }
}
module.exports = { enabled, sync, stateId };
