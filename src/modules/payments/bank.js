const bank = 'BIDV';

function destination() {
    const accountNumber = process.env.SEPAY_BIDV_VA?.trim().toUpperCase();
    // BIDV Personal official VAs start with 96247 and allow up to 19 characters.
    if (!/^96247[A-Z0-9]{1,14}$/.test(accountNumber || '')) return null;
    return { bank, accountNumber, accountName: process.env.SEPAY_ACCOUNT_NAME?.trim() || '' };
}

function matches({ gateway, subAccount }, target) {
    return !!target && field(gateway) === target.bank && field(subAccount) === target.accountNumber;
}

const field = value => typeof value === 'string' && value.length <= 64 ? value.trim().toUpperCase() : '';

module.exports = { destination, matches, field };
