const dns = require('node:dns');
const { isIP } = require('node:net');

// Opt-in workaround for networks/Windows resolvers that reject Atlas SRV/TXT
// lookups. Leave unset on hosts where system DNS works; never hardcode a fallback.
module.exports = () => {
    const value = process.env.MONGODB_DNS_SERVERS;
    if (!value?.trim()) return;
    const servers = value.split(',').map(server => server.trim());
    if (servers.length > 6 || servers.some(server => !isIP(server))) {
        const error = new Error('MONGODB_DNS_SERVERS must contain comma-separated DNS IP addresses.');
        error.code = 'CONFIG_INVALID';
        error.configNames = ['MONGODB_DNS_SERVERS'];
        throw error;
    }
    dns.setServers(servers);
};
