const path = require('path');

// Resolve against this module rather than the terminal's working directory.
// Keep deployment-provided environment variables authoritative.
module.exports = require('dotenv').config({
    path: path.join(require('./paths.js').root, '.env'),
    quiet: true,
});
