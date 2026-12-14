// Writes steam/achievements.csv: every in-game achievement with the API name Steam needs (same as the game's id).
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const ctx = { window: {}, console }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'art.js'), 'utf8') + fs.readFileSync(path.join(root, 'content.js'), 'utf8') + ';this.ACH_LIST = ACHIEVEMENTS;', ctx);
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
const rows = ['api_name,display_name,description,group,points,hidden', ...ctx.ACH_LIST.map(a => [a.id, a.name, a.desc, a.group, a.pts, a.hidden ? 1 : 0].map(q).join(','))];
fs.writeFileSync(path.join(root, 'steam', 'achievements.csv'), rows.join('\n') + '\n');
console.log(ctx.ACH_LIST.length, 'achievements written to steam/achievements.csv');
