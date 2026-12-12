// Copies the web game (repo root) into desktop/game so the desktop build ships the same files.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), out = path.join(__dirname, '..', 'game');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'art.js', 'content.js', 'engine.js']) fs.copyFileSync(path.join(root, f), path.join(out, f));
console.log('Game files copied to', out);
