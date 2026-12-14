// Small, fixed bridge between the game page and the desktop app.
const { contextBridge, ipcRenderer } = require('electron');
let onClose = null;
ipcRenderer.on('app:closing', () => { try { if (onClose) onClose(); } catch (e) { /* close anyway */ } ipcRenderer.send('app:closed'); });
// game errors go to the log file
window.addEventListener('error', e => ipcRenderer.send('app:log', `${e.message} at ${e.filename}:${e.lineno}:${e.colno}`));
window.addEventListener('unhandledrejection', e => ipcRenderer.send('app:log', 'unhandled promise: ' + (e.reason && e.reason.message || e.reason)));
contextBridge.exposeInMainWorld('desktop', {
  loadSave: () => ipcRenderer.sendSync('save:load'),
  writeSave: json => ipcRenderer.send('save:write', json),
  saveNow: json => ipcRenderer.sendSync('save:now', json),            // written straight away; true if it worked
  backups: () => ipcRenderer.sendSync('save:backups'),                 // [{ name, t, size }], newest first
  readBackup: name => ipcRenderer.sendSync('save:readBackup', name),   // save JSON or null
  achieve: id => ipcRenderer.send('steam:achieve', id),
  presence: p => ipcRenderer.send('steam:presence', p),
  steam: ipcRenderer.sendSync('steam:on'),
  version: ipcRenderer.sendSync('app:version'),
  name: ipcRenderer.sendSync('steam:name'),
  fullscreen: on => ipcRenderer.sendSync('app:fullscreen', on),       // on: true/false to set, undefined to ask
  onFullscreen: fn => ipcRenderer.on('app:fullscreen-changed', (e, v) => fn(!!v)),
  setting: (k, v) => ipcRenderer.sendSync('app:setting', k, v),
  openFolder: which => ipcRenderer.send('app:openFolder', which),      // 'saves', 'backups' or 'logs'
  onClose: fn => { onClose = fn; },
  quit: () => ipcRenderer.send('app:quit'),
  log: m => ipcRenderer.send('app:log', String(m).slice(0, 2000)),
  deck: () => ipcRenderer.sendSync('steam:deck'),
  keyboard: r => ipcRenderer.send('steam:keyboard', r),                 // show Steam's floating keyboard over rect r {x,y,w,h}
  dlc: key => ipcRenderer.sendSync('steam:dlc', key),                   // true if the player owns that DLC
});
