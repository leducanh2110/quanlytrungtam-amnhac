// Never trust an arbitrary-length caller-supplied X-Forwarded-For chain.
// One hop is an initial production setting, not a measured Render topology.
// Verify both direct Render and Vercel traffic before changing this value.
module.exports = () => {
    const raw = process.env.TRUST_PROXY_HOPS?.trim();
    if (!raw) return process.env.NODE_ENV === 'production' ? 1 : false;
    if (!/^[0-5]$/.test(raw)) {
        throw Object.assign(new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.'), {
            code: 'CONFIG_INVALID', configNames: ['TRUST_PROXY_HOPS'],
        });
    }
    return Number(raw) || false;
};
