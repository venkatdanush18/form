// FORM as a desktop app. It keeps a working copy of FORM in the person's data folder, installs the
// Python tools there the first time, starts the same local server that `npm run dev` starts, and
// shows it in a window.
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell, systemPreferences } from 'electron';
import { spawn } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { constants, homedir, setPriority, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const windows = process.platform === 'win32';
const mac = process.platform === 'darwin';
const packed = app.isPackaged ? process.resourcesPath : join(here, 'staged');
// Large files belong in LocalAppData on Windows, not in the roaming profile.
const data = process.env.FORM_DATA_DIR || (windows ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'FORM') : join(app.getPath('appData'), 'FORM'));
const studio = join(data, 'studio');
const stamp = join(data, 'studio.json');
const setupStamp = join(data, 'setup-done');
const logFile = join(data, 'form.log');
const OLLAMA = 'http://127.0.0.1:11434';
const aiWanted = join(data, 'ai-wanted'); // exists while a chosen AI still has to be downloaded
const SPACE_NEEDED = 4e9;
// Saved models belong to the page address, so the port has to stay the same between starts.
const PORT = Number(process.env.FORM_PORT || 41730);

mkdirSync(data, { recursive: true });
app.setPath('userData', join(data, 'window'));

let main = null;
let setupWindow = null;
let server = null;
let setupProcess = null;
let ollama = null;
let address = '';
let quitting = false;
let updating = false;

const readJson = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch (error) { return null; } };
const nodeEnvironment = () => ({
  ...process.env,
  ELECTRON_RUN_AS_NODE: '1',
  PYTHONUTF8: '1',
  FORM_UV: join(packed, 'tools', windows ? 'uv.exe' : 'uv'),
  // Everything stays in FORM's folder, so deleting that folder removes it all.
  UV_PYTHON_INSTALL_DIR: join(data, 'python'),
  UV_CACHE_DIR: join(data, 'download-cache'),
  UV_PYTHON_PREFERENCE: 'only-managed',
  UV_NO_CONFIG: '1',
});

/** Copies FORM's files when this version differs from the copy. Models, keys, and downloads are left alone. */
function updateStudio() {
  const next = readJson(join(packed, 'studio.json'));
  const current = readJson(stamp);
  if (current?.build === next.build) return next.build;
  const keep = new Set(next.files);
  for (const name of current?.files || []) if (!keep.has(name)) rmSync(join(studio, name), { force: true });
  for (const name of next.files) {
    mkdirSync(dirname(join(studio, name)), { recursive: true });
    cpSync(join(packed, 'studio', name), join(studio, name));
  }
  writeFileSync(stamp, JSON.stringify(next));
  return next.build;
}

/** Closing the channel makes setup stop the step that is running, and then itself. */
function stopSetup() { if (setupProcess?.connected) setupProcess.disconnect(); }

/** FORM draws very little while setup works in the window in front of it. It is smooth again as soon as a person goes back to it. */
function shareComputer() {
  if (main && !main.isDestroyed()) main.webContents.send('studio:rest', Boolean(setupWindow && setupProcess) && !main.isFocused());
}

function runSetup(args, report) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(studio, 'tools', 'setup.mjs'), '--json', ...args], { cwd: studio, env: nodeEnvironment(), stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
    setupProcess = child;
    shareComputer();
    // Downloads and unpacking stay behind what the person is doing. Windows would give them almost nothing on a busy computer, so not there.
    if (!windows) try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch (error) { /* it already ended */ }
    let problem = '';
    child.stderr.on('data', (chunk) => { problem = (problem + chunk).slice(-1200); });
    createInterface({ input: child.stdout }).on('line', (line) => { try { report(JSON.parse(line)); } catch (error) { /* not a progress line */ } });
    child.once('error', (error) => done({ ok: false, problem: error.message }));
    const ended = (code) => { if (setupProcess === child) setupProcess = null; shareComputer(); done({ ok: code === 0, problem }); };
    child.once('close', ended);
    // Node sends no `close` after the channel was closed from this side. The wait lets the last lines arrive.
    child.once('exit', (code) => setTimeout(ended, 500, code));
  });
}

// Ollama
const ollamaRunning = () => fetch(`${OLLAMA}/api/version`, { signal: AbortSignal.timeout(1500) }).then((response) => response.ok, () => false);
function ollamaProgram() {
  const places = windows
    ? [join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'), join(process.env.ProgramFiles || '', 'Ollama', 'ollama.exe')]
    : ['/Applications/Ollama.app/Contents/Resources/ollama', join(homedir(), 'Applications/Ollama.app/Contents/Resources/ollama'), '/opt/homebrew/bin/ollama', '/usr/local/bin/ollama'];
  return places.find((path) => existsSync(path)) || '';
}
/** Starts Ollama if it is installed and not running. FORM stops only a copy it started itself. */
async function startOllama() {
  if (await ollamaRunning()) return true;
  const program = ollamaProgram();
  if (!program) return false;
  if (!ollama) {
    ollama = spawn(program, ['serve'], { stdio: 'ignore', windowsHide: true });
    ollama.once('error', () => { ollama = null; });
    ollama.once('exit', () => { ollama = null; });
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await ollamaRunning()) return true;
    await new Promise((next) => setTimeout(next, 250));
  }
  return false;
}

// The AI is a large download, so it runs while FORM is already open. When FORM is closed first, it continues at the next start.
const setupTools = () => import(pathToFileURL(join(studio, 'tools', 'setup.mjs')).href);
let aiDownload = null;
function downloadAi(report = () => {}) {
  aiDownload ||= (async () => {
    if (!await startOllama()) return false;
    let complete = true; // setup also ends well when an optional step failed
    const { ok } = await runSetup(['--models'], (event) => {
      if (!event.id.startsWith('model:')) return;
      if (event.state === 'failed') complete = false;
      report(event);
      if (main && !main.isDestroyed()) main.setProgressBar(event.state === 'working' ? event.part ?? 2 : -1);
    });
    if (ok && complete) rmSync(aiWanted, { force: true });
    return ok && complete;
  })().catch(() => false).finally(() => { aiDownload = null; if (main && !main.isDestroyed()) main.setProgressBar(-1); });
  return aiDownload;
}

// Server
const canUse = (port) => new Promise((done) => {
  const probe = createServer().once('error', () => done(0));
  probe.listen(port, '127.0.0.1', () => { const free = probe.address().port; probe.close(() => done(free)); });
});
async function startServer() {
  const port = await canUse(PORT);
  if (!port) throw new Error(`Another program is using port ${PORT}, which FORM needs. Close it, or restart the computer, then open FORM again.`);
  const backendPort = await canUse(0);
  const log = openSync(logFile, 'w');
  server = spawn(process.execPath, [join(studio, 'server.mjs')], { cwd: studio, env: { ...nodeEnvironment(), PORT: String(port), BACKEND_PORT: String(backendPort), ...(existsSync(setupStamp) ? {} : { BACKEND_AUTOSTART: 'false' }) }, stdio: ['ignore', log, log, 'ipc'], windowsHide: true });
  closeSync(log);
  let stopped = '';
  server.once('error', (error) => { stopped = error.message; });
  server.once('exit', (code) => {
    stopped ||= `FORM's server stopped (${code}).`;
    server = null;
    if (address && !quitting) { address = ''; fail(new Error(stopped)); }
  });
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (stopped) throw new Error(stopped);
    if (await fetch(url, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false)) { address = url; return; }
    await new Promise((next) => setTimeout(next, 200));
  }
  throw new Error('FORM took too long to start.');
}
function fail(error) {
  const choice = dialog.showMessageBoxSync({ type: 'error', title: 'FORM', message: 'FORM could not run.', detail: `${error.message}\n\nDetails are in ${logFile}`, buttons: ['Quit', 'Show details'] });
  if (choice === 1) shell.showItemInFolder(logFile);
  app.quit();
}

// Windows
function openLinksOutside(window) {
  const inside = (url) => address && new URL(url).origin === address;
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !inside(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: inside(url) || url.startsWith('blob:') || url === 'about:blank' ? 'allow' : 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (inside(url) || url === window.webContents.getURL()) return;
    event.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
}
function allowDevices() {
  const allowed = new Set(['media', 'fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'clipboard-read', 'persistent-storage', 'screen-wake-lock']);
  const ours = (url) => { try { return Boolean(address) && new URL(url).origin === address; } catch (error) { return false; } };
  session.defaultSession.setPermissionRequestHandler(async (contents, permission, answer, details) => {
    if (!allowed.has(permission) || !ours(details.requestingUrl || contents.getURL())) return answer(false);
    if (mac && permission === 'media') {
      for (const [type, device] of [['video', 'camera'], ['audio', 'microphone']]) {
        // macOS can answer "no" to a new question although access was already given, so the question is only asked when needed.
        if (details.mediaTypes?.includes(type) && systemPreferences.getMediaAccessStatus(device) !== 'granted' && !await systemPreferences.askForMediaAccess(device)) return answer(false);
      }
    }
    answer(true);
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin) => allowed.has(permission) && ours(origin));
}
async function openStudio() {
  if (existsSync(setupStamp)) startOllama();
  await startServer();
  main = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'FORM', backgroundColor: '#101a2e', show: false, webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true } });
  openLinksOutside(main);
  main.once('ready-to-show', () => { main?.show(); setupWindow?.close(); });
  main.on('focus', shareComputer);
  main.on('blur', shareComputer);
  main.once('closed', () => { main = null; if (!quitting) app.quit(); });
  await main.loadURL(address);
  if (existsSync(aiWanted)) downloadAi();
}
/** The page that sets FORM up. It stands alone after an update, or beside FORM when a person wants to download more. */
async function openSetup(automatic) {
  if (setupWindow) { setupWindow.focus(); return; }
  setupWindow = new BrowserWindow({ width: 620, height: 640, resizable: false, maximizable: false, fullscreenable: false, title: 'Set up FORM', backgroundColor: '#101a2e', webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true } });
  updating = automatic;
  openLinksOutside(setupWindow);
  // Closing the window stops the download of the tools. What is finished is kept, so it goes on from there next time. The AI goes on.
  setupWindow.once('closed', () => { setupWindow = null; shareComputer(); if (!aiDownload) stopSetup(); if (!main && !quitting) app.quit(); });
  await setupWindow.loadFile(join(here, 'setup.html'));
}
function handleSetup(build) {
  const send = (event) => { if (setupWindow && !setupWindow.isDestroyed()) setupWindow.webContents.send('setup:event', event); };
  let running = false;
  ipcMain.handle('studio:tools', () => openSetup(false));
  ipcMain.handle('setup:state', async () => {
    const { AI_SIZES, suitableAi } = await setupTools();
    return { automatic: updating, beside: Boolean(main), tools: existsSync(setupStamp), ollama: await ollamaRunning() || Boolean(ollamaProgram()), space: freeSpace(), sizes: AI_SIZES, suitable: suitableAi(totalmem()) };
  });
  ipcMain.handle('setup:ollama', () => shell.openExternal('https://ollama.com/download'));
  ipcMain.handle('setup:start', async (_, { ai }) => {
    if (running) return { ok: false, problem: '' };
    running = true;
    try {
      const tools = await runSetup([], send);
      if (!tools.ok) return tools;
      rmSync(join(data, 'download-cache'), { recursive: true, force: true });
      writeFileSync(setupStamp, build);
      if (ai) {
        (await setupTools()).chooseAi(ai);
        writeFileSync(aiWanted, ai);
        downloadAi(send);
      }
      return { ok: true, ai: Boolean(ai) };
    } finally { running = false; }
  });
  // FORM's server has to start again to use the new tools.
  ipcMain.handle('setup:open', () => { if (main) { quitting = true; app.relaunch(); app.quit(); } else return openStudio().catch(fail); });
}
function freeSpace() {
  try { const disk = statfsSync(data); return { free: disk.bavail * disk.bsize, needed: SPACE_NEEDED }; } catch (error) { return null; }
}

function buildMenu() {
  const openKeys = () => {
    const file = join(studio, '.env');
    if (!existsSync(file)) writeFileSync(file, '# Optional keys. Remove the # from a line, add your key, save, then restart FORM.\n# GEMINI_API_KEY=\n# FREESOUND_API_KEY=\n', { mode: 0o600 });
    if (windows) spawn('notepad.exe', [file], { stdio: 'ignore' }); else spawn('open', ['-t', file], { stdio: 'ignore' });
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'Open in browser (for voice commands)', click: () => address && shell.openExternal(address) },
      { label: 'Add API keys', click: openKeys },
      { label: 'Get 3D tools or local AI', click: () => { if (main) openSetup(false).catch(fail); } },
      { type: 'separator' },
      { label: 'Show FORM’s data folder', click: () => shell.openPath(data) },
      { label: 'Show log', click: () => shell.showItemInFolder(logFile) },
    ] },
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const window = main || setupWindow; if (window?.isMinimized()) window.restore(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => {
    // Closing the channel makes the server stop the Python engine and then itself.
    if (server?.connected) server.disconnect();
    stopSetup();
    ollama?.kill();
  });
  app.whenReady().then(async () => {
    buildMenu();
    allowDevices();
    const build = updateStudio();
    const done = existsSync(setupStamp) ? readFileSync(setupStamp, 'utf8') : '';
    handleSetup(build);
    // A new user starts with the ready objects and gets the tools when they want them. After an update,
    // setup runs by itself for a person who has the tools, and only installs what changed.
    if (!done || done === build) await openStudio(); else await openSetup(true);
  }).catch(fail);
}
