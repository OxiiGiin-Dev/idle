// Runestone Idle — desktop (Steam) wrapper.
// Loads the same game files as the web version and adds: a save file Steam Cloud can sync,
// Steam achievements, fullscreen (F11) and a single game window.
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// ---- Steam ----
// steam_appid.txt holds the App ID (480 is Valve's test app "Spacewar" until you have your own).
let steam = null;
const APP_ID = (() => { try { return parseInt(fs.readFileSync(path.join(path.dirname(app.getPath('exe')), 'steam_appid.txt'), 'utf8')) || parseInt(fs.readFileSync(path.join(__dirname, 'steam_appid.txt'), 'utf8')); } catch (e) { return 480; } })();
try {
  const sw = require('steamworks.js');
  steam = sw.init(APP_ID);
  sw.electronEnableSteamOverlay();
  console.log('Steam ready for app', APP_ID, 'as', steam.localplayer.getName());
} catch (e) { console.log('Running without Steam:', e.message); }

// ---- save file (Steam Auto-Cloud syncs this folder) ----
const saveDir = path.join(app.getPath('userData'), 'saves');
const saveFile = path.join(saveDir, 'runestone.json');
let pending = null, timer = null;
function flush() {
  if (pending == null) return;
  try { fs.mkdirSync(saveDir, { recursive: true }); fs.writeFileSync(saveFile + '.tmp', pending); fs.renameSync(saveFile + '.tmp', saveFile); } catch (e) { console.error('Save failed', e); }
  pending = null;
}
ipcMain.on('save:load', e => { try { e.returnValue = fs.readFileSync(saveFile, 'utf8'); } catch (err) { e.returnValue = null; } });
ipcMain.on('save:write', (e, json) => { if (typeof json !== 'string' || json.length > 20e6) return; pending = json; clearTimeout(timer); timer = setTimeout(flush, 3000); });
ipcMain.on('steam:achieve', (e, id) => {
  if (!steam || typeof id !== 'string') return;
  try { if (!steam.achievement.isActivated(id)) steam.achievement.activate(id); } catch (err) { /* achievement not set up on Steam yet */ }
});
ipcMain.on('app:version', e => { e.returnValue = app.getVersion(); });
ipcMain.on('steam:name', e => { try { e.returnValue = steam ? String(steam.localplayer.getName() || '').slice(0, 20) : ''; } catch (err) { e.returnValue = ''; } });

// ---- window ----
if (!app.requestSingleInstanceLock()) app.quit();
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 600, backgroundColor: '#1a150f', title: 'Runestone Idle', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'game', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // CI smoke test: load the game, check it started and the bridge works, then quit
  if (process.env.RUNESTONE_SMOKE) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    const r = await win.webContents.executeJavaScript("JSON.stringify({ game: !!window.RSD, bridge: !!window.desktop, version: window.desktop && window.desktop.version, total: document.querySelector('.tot') ? document.querySelector('.tot').textContent : '' })").catch(e => 'ERR ' + e.message);
    console.log('SMOKE', r); app.exit(/"game":true/.test(r) && /"bridge":true/.test(r) ? 0 : 1);
  }, 3000));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  // links open in the player's browser; the game window never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(createWindow);
app.on('before-quit', flush);
app.on('window-all-closed', () => { flush(); app.quit(); });
