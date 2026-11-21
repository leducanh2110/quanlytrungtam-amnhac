// Explicit browser-test access to the current basket. Never patch localStorage:
// legacy shared keys must remain observable in privacy regression tests.
module.exports = `
window.__cartFixture = {
    location(key) {
        if (!['guitar-center-cart', 'guitar-center-cart-unselected'].includes(key)) throw new Error('Unknown cart fixture key');
        const signedIn = !!localStorage.getItem('token');
        const user = JSON.parse(localStorage.getItem('user') || 'null');
        const owner = signedIn ? 'account:' + (user?.id || user?._id) : 'guest';
        return { storage: signedIn ? localStorage : sessionStorage, key: key + ':' + owner };
    },
    getItem(key) { const target = this.location(key); return target.storage.getItem(target.key); },
    setItem(key, value) { const target = this.location(key); target.storage.setItem(target.key, value); },
    removeItem(key) { const target = this.location(key); target.storage.removeItem(target.key); }
};
`;
