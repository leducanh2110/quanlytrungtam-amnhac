// Read-only local inventory. Never connects to B2 or MongoDB or copies a file.
const fs = require('node:fs/promises');
const path = require('node:path');
const paths = require('../../src/config/paths.js');
async function inventory() {
    const files = [];
    async function walk(directory) {
        let entries; try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
        for (const entry of entries) {
            const file = path.join(directory, entry.name);
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory()) await walk(file);
            else if (entry.isFile() && entry.name !== '.gitkeep') files.push({ key: path.relative(paths.root, file).split(path.sep).join('/'), size: (await fs.stat(file)).size });
        }
    }
    for (const directory of [paths.uploads, ...['course-videos','course-trials','tab-files','material-files'].map(name=>path.join(paths.private,name))]) await walk(directory);
    return { generatedAt: new Date().toISOString(), files };
}
if (require.main === module) inventory().then(value=>console.log(JSON.stringify(value,null,2))).catch(()=>{ console.error('Storage inventory failed.');process.exitCode=1; });
module.exports = inventory;
