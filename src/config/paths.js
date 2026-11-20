const path = require('node:path');

const root = path.resolve(__dirname, '../..');
module.exports = {
    root,
    uploads: path.join(root, 'uploads'),
    private: path.join(root, 'private'),
    frontendDist: path.join(root, 'frontend', 'dist'),
};
