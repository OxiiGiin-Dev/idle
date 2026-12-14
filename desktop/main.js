// Runestone Idle — desktop (Steam) wrapper.
// Loads the same game files as the web version and adds: a save file Steam Cloud can sync (with local
// backups and recovery from a damaged file), Steam achievements and rich presence, fullscreen, a window
// that remembers its size and place, a log file for bug reports, and a safe save on quit.
const { app, BrowserWindow, ipcMain, Menu, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const USER = app.getPath('userData');

// ---- log file (players can send this with a bug report: Options › Open log folder) ----
const logDir = path.join(USER, 'logs'), logFile = path.join(logDir, 'runestone.log');
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map(x => (x && x.stack) || String(x)).join(' ')}\n`;
  try {
    fs.mkdirSync(logDir, { recursive: true });
    try { if (fs.statSync(logFile).size > 1e6) fs.renameSync(logFile, logFile + '.old'); } catch (e) { /* no log yet */ }
    fs.appendFileSync(logFile, line);
  } catch (e) { /* the log is best-effort */ }
  console.log(line.trim());
}
process.on('uncaughtException', e => log('main process error:', e));
log(`Runestone Idle ${app.getVersion()} starting on ${process.platform} ${process.arch}, Electron ${process.versions.electron}`);

// ---- Steam ----
// steam_appid.txt holds the App ID (480 is Valve's test app "Spacewar" until you have your own).
let steam = null, sw = null;
const APP_ID = (() => { try { return parseInt(fs.readFileSync(path.join(path.dirname(app.getPath('exe')), 'steam_appid.txt'), 'utf8')) || parseInt(fs.readFileSync(path.join(__dirname, 'steam_appid.txt'), 'utf8')); } catch (e) { return 480; } })();
try {
  sw = require('steamworks.js');
  // A real release started outside Steam relaunches through Steam (so achievements, cloud and the overlay work).
  if (app.isPackaged && APP_ID !== 480 && !process.env.RUNESTONE_SMOKE && typeof sw.restartAppIfNecessary === 'function' && sw.restartAppIfNecessary(APP_ID)) { app.exit(0); }
  steam = sw.init(APP_ID);
  sw.electronEnableSteamOverlay();
  log('Steam ready for app', APP_ID, 'as', steam.localplayer.getName());
} catch (e) { log('Running without Steam:', e.message); }

// ---- settings (window size and place, fullscreen) ----
const setFile = path.join(USER, 'settings.json');
const settings = { bounds: null, max: false, startFull: false, wasFull: false };
try { Object.assign(settings, JSON.parse(fs.readFileSync(setFile, 'utf8'))); } catch (e) { /* first run */ }
function saveSettings() { try { fs.writeFileSync(setFile, JSON.stringify(settings)); } catch (e) { log('settings not saved:', e.message); } }

// ---- save file (Steam Auto-Cloud syncs the saves folder) and local backups (not synced) ----
const saveDir = path.join(USER, 'saves'), saveFile = path.join(saveDir, 'runestone.json');
const bakDir = path.join(USER, 'backups'), BAK_KEEP = 24, BAK_NAME = /^runestone-[0-9-]+\.json$/;
const parseSave = json => { try { const o = JSON.parse(json); return o && typeof o === 'object' && o.skills && typeof o.skills === 'object' ? o : null; } catch (e) { return null; } };
const backupList = () => { try { return fs.readdirSync(bakDir).filter(x => BAK_NAME.test(x)).sort(); } catch (e) { return []; } };
function backup() {   // at most one an hour, newest 24 kept
  try {
    if (!fs.existsSync(saveFile)) return;
    const f = path.join(bakDir, `runestone-${new Date().toISOString().slice(0, 13).replace(/\D/g, '-')}.json`);
    if (fs.existsSync(f)) return;
    fs.mkdirSync(bakDir, { recursive: true }); fs.copyFileSync(saveFile, f);
    const list = backupList(); while (list.length > BAK_KEEP) fs.unlinkSync(path.join(bakDir, list.shift()));
  } catch (e) { log('backup failed:', e.message); }
}
let pending = null, timer = null;
function writeNow(json) {
  if (!parseSave(json)) { log('refused to write a save that does not parse'); return false; }
  try { backup(); fs.mkdirSync(saveDir, { recursive: true }); fs.writeFileSync(saveFile + '.tmp', json); fs.renameSync(saveFile + '.tmp', saveFile); return true; }
  catch (e) { log('save failed:', e); return false; }
}
function flush() { if (pending == null) return; const j = pending; pending = null; clearTimeout(timer); writeNow(j); }
function readSave() {
  try { const j = fs.readFileSync(saveFile, 'utf8'); if (parseSave(j)) return j; log('save file is damaged; trying backups'); } catch (e) { if (e.code !== 'ENOENT') log('save file unreadable:', e.message); }
  for (const b of backupList().reverse()) { try { const j = fs.readFileSync(path.join(bakDir, b), 'utf8'); if (parseSave(j)) { log('recovered from backup', b); return j; } } catch (e) { /* try the next */ } }
  return null;
}
ipcMain.on('save:load', e => { e.returnValue = readSave(); });
ipcMain.on('save:write', (e, json) => { if (typeof json !== 'string' || json.length > 20e6) return; pending = json; clearTimeout(timer); timer = setTimeout(flush, 3000); });
ipcMain.on('save:now', (e, json) => { pending = null; clearTimeout(timer); e.returnValue = typeof json === 'string' && json.length <= 20e6 ? writeNow(json) : false; });
ipcMain.on('save:backups', e => {
  e.returnValue = backupList().reverse().map(name => { try { const st = fs.statSync(path.join(bakDir, name)); return { name, t: st.mtimeMs, size: st.size }; } catch (err) { return null; } }).filter(Boolean);
});
ipcMain.on('save:readBackup', (e, name) => {
  e.returnValue = typeof name === 'string' && BAK_NAME.test(name) ? (() => { try { const j = fs.readFileSync(path.join(bakDir, name), 'utf8'); return parseSave(j) ? j : null; } catch (err) { return null; } })() : null;
});

// ---- Steam: achievements and rich presence ----
ipcMain.on('steam:on', e => { e.returnValue = !!steam; });
ipcMain.on('steam:achieve', (e, id) => {
  if (!steam || typeof id !== 'string') return;
  try { if (!steam.achievement.isActivated(id)) steam.achievement.activate(id); } catch (err) { /* achievement not set up on Steam yet */ }
});
// Rich presence: the friends list shows "Training Woodcutting (level 54)" and so on. The #Status_* tokens
// are defined in steam/rich_presence_english.vdf, which you upload in Steamworks (Community › Rich Presence).
ipcMain.on('steam:presence', (e, p) => {
  if (!steam || !p || typeof p !== 'object') return;
  const clip = v => String(v == null ? '' : v).slice(0, 60);
  try {
    const set = (k, v) => steam.localplayer.setRichPresence(k, v);
    set('skill', clip(p.skill)); set('level', clip(p.level)); set('place', clip(p.place)); set('foe', clip(p.foe));
    set('status', clip(p.text));
    set('steam_display', ['Skill', 'Combat', 'Delve', 'Idle'].includes(p.kind) ? '#Status_' + p.kind : '#Status_Idle');
  } catch (err) { /* older steamworks.js without rich presence */ }
});
// Steam Deck: the floating on-screen keyboard over a text box the player taps with the controller
ipcMain.on('steam:deck', e => { try { e.returnValue = !!(steam && steam.utils && typeof steam.utils.isSteamRunningOnSteamDeck === 'function' && steam.utils.isSteamRunningOnSteamDeck()); } catch (err) { e.returnValue = false; } });
ipcMain.on('steam:keyboard', (e, r) => {
  try { if (steam && steam.utils && typeof steam.utils.showFloatingGamepadTextInput === 'function' && r) steam.utils.showFloatingGamepadTextInput(0, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)); } catch (err) { log('keyboard failed', err && err.message); }
});
// DLC: dlc.json maps each DLC key to its Steam App ID ({ "tracker": 1234560 }). With no ID yet (0), unpackaged dev builds unlock it.
const DLC = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'dlc.json'), 'utf8')); } catch (err) { return {}; } })();
ipcMain.on('steam:dlc', (e, key) => {
  const id = +DLC[key] || 0;
  if (!id) { e.returnValue = !app.isPackaged; return; }
  try { e.returnValue = !!(steam && steam.apps && steam.apps.isDlcInstalled(id)); } catch (err) { e.returnValue = false; }
});
ipcMain.on('steam:name', e => { try { e.returnValue = steam ? String(steam.localplayer.getName() || '').slice(0, 20) : ''; } catch (err) { e.returnValue = ''; } });

// ---- small app bridge ----
ipcMain.on('app:version', e => { e.returnValue = app.getVersion(); });
ipcMain.on('app:log', (e, m) => log('game:', String(m).slice(0, 2000)));
ipcMain.on('app:setting', (e, k, v) => {
  if (k === 'startFull') { if (v != null) { settings.startFull = !!v; saveSettings(); } e.returnValue = settings.startFull; }
  else e.returnValue = null;
});
ipcMain.on('app:fullscreen', (e, on) => { if (!win) { e.returnValue = false; return; } if (on != null) win.setFullScreen(!!on); e.returnValue = on != null ? !!on : win.isFullScreen(); });
ipcMain.on('app:openFolder', (e, which) => { const p = which === 'logs' ? logDir : which === 'backups' ? bakDir : saveDir; fs.mkdirSync(p, { recursive: true }); shell.openPath(p); });
ipcMain.on('app:quit', () => { if (win) win.close(); else app.quit(); });

// ---- window ----
if (!app.requestSingleInstanceLock()) app.quit();
let win, closing = false;
function onScreen(b) {   // only reuse a saved position that is still on a connected display
  if (!b || !(b.width > 300 && b.height > 300)) return false;
  return screen.getAllDisplays().some(d => { const a = d.workArea; return b.x < a.x + a.width - 50 && b.x + b.width > a.x + 50 && b.y >= a.y - 20 && b.y < a.y + a.height - 50; });
}
function createWindow() {
  const b = onScreen(settings.bounds) ? settings.bounds : { width: 1280, height: 800 };
  win = new BrowserWindow({
    ...b, minWidth: 800, minHeight: 600, backgroundColor: '#1a150f', title: 'Runestone Idle', show: false,
    fullscreen: !!(settings.startFull || settings.wasFull),
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  if (settings.max && !win.isFullScreen()) win.maximize();
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'game', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // remember size, place, maximised and fullscreen
  let bt = null;
  const keep = () => { clearTimeout(bt); bt = setTimeout(() => { if (!win || win.isDestroyed()) return; if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) settings.bounds = win.getBounds(); settings.max = win.isMaximized(); settings.wasFull = win.isFullScreen(); saveSettings(); }, 500); };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) win.on(ev, keep);
  for (const ev of ['enter-full-screen', 'leave-full-screen']) win.on(ev, () => { keep(); if (!win.isDestroyed()) win.webContents.send('app:fullscreen-changed', win.isFullScreen()); });

  // quitting: ask the game to save first, then close (or close anyway after 2 seconds)
  win.on('close', e => {
    if (closing) return;
    e.preventDefault(); closing = true;
    try { win.webContents.send('app:closing'); } catch (err) { /* page gone */ }
    setTimeout(() => { flush(); if (win && !win.isDestroyed()) win.destroy(); }, 2000);
  });

  // a crashed page reloads instead of leaving a blank window
  win.webContents.on('render-process-gone', (e, d) => { log('game page stopped:', d.reason, d.exitCode); if (d.reason !== 'clean-exit' && !closing) setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 500); });
  win.on('unresponsive', () => log('window not responding'));
  win.webContents.on('console-message', (e, level, message) => { if (level >= 3) log('console error:', message); });

  // CI smoke test: load the game, check it started and the bridge works, then quit
  if (process.env.RUNESTONE_SMOKE) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    const r = await win.webContents.executeJavaScript("JSON.stringify({ game: !!window.RSD, bridge: !!window.desktop, version: window.desktop && window.desktop.version, saved: window.desktop && window.desktop.saveNow(JSON.stringify(window.RSD.S)), backups: window.desktop && Array.isArray(window.desktop.backups()), total: document.getElementById('tot') ? document.getElementById('tot').textContent : '' })").catch(e => 'ERR ' + e.message);
    log('SMOKE', r); closing = true; app.exit(/"game":true/.test(r) && /"bridge":true/.test(r) && /"saved":true/.test(r) ? 0 : 1);
  }, 4000));

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  // links open in the player's browser; the game window never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}
ipcMain.on('app:closed', () => { flush(); if (win && !win.isDestroyed()) win.destroy(); });
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(createWindow);
app.on('before-quit', flush);
app.on('window-all-closed', () => { flush(); saveSettings(); app.quit(); });
