// Small, fixed bridge between the game page and the desktop app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  loadSave: () => ipcRenderer.sendSync('save:load'),
  writeSave: json => ipcRenderer.send('save:write', json),
  achieve: id => ipcRenderer.send('steam:achieve', id),
  version: ipcRenderer.sendSync('app:version'),
  name: ipcRenderer.sendSync('steam:name'),   // Steam display name ('' without Steam): shown on the high score table
});
