import { createServer, request as httpRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSharing } from './share.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 4173);
const backendPort = Number(process.env.BACKEND_PORT || 8000);
const sharing = createSharing({ root, store: resolve(root, '.cache', 'shares'), port: Number(process.env.SHARE_PORT || 4180) });
let backendProcess = null;
let backendReadyPromise = null;

async function backendIsReady() {
  try {
    const response = await fetch(`http://127.0.0.1:${backendPort}/api/live`, { signal: AbortSignal.timeout(900) });
    return response.ok;
  } catch (error) { return false; }
}

async function startBackendIfNeeded() {
  if (await backendIsReady()) {
    console.log(`FORM backend already available on port ${backendPort}`);
    return true;
  }
  if (process.env.BACKEND_AUTOSTART === 'false') return false;
  const pythonEnvironment = resolve(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const pythonCommand = process.env.BACKEND_PYTHON || (existsSync(pythonEnvironment) ? pythonEnvironment : process.platform === 'win32' ? 'py' : 'python3');
  const pythonArgs = process.platform === 'win32' && pythonCommand === 'py' ? ['-3', '-m', 'uvicorn'] : ['-m', 'uvicorn'];
  pythonArgs.push('backend.app:app', '--host', '127.0.0.1', '--port', String(backendPort));
  try {
    backendProcess = spawn(pythonCommand, pythonArgs, { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
  } catch (error) {
    console.warn('Could not start the FORM backend. Install backend/requirements.txt first.');
    return false;
  }
  backendProcess.on('error', () => console.warn('Python backend could not start. Install backend/requirements.txt first.'));
  // The first start after an install can take a minute while Python and virus scanners read the new files.
  for (const deadline = Date.now() + 90000; Date.now() < deadline;) {
    if (await backendIsReady()) {
      console.log(`FORM backend started on port ${backendPort}`);
      return true;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    if (backendProcess.exitCode != null) break;
  }
  return false;
}
function stopBackend() {
  if (backendProcess && backendProcess.exitCode == null) backendProcess.kill('SIGTERM');
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
};

// Only files the browser needs are served. Everything else, such as .env and backend code, is a 404.
const publicFiles = new Set(['index.html']);
const publicFolders = ['src', 'brand', 'library', 'vendor', 'viewer', 'docs', 'node_modules/sculta-3d/lib', 'node_modules/sculta-3d/wasm'];

function publicFilePath(pathname) {
  const targetPath = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  const name = relative(root, targetPath).split(sep).join('/');
  if (name.split('/').some((segment) => segment.startsWith('.'))) return null;
  if (!publicFiles.has(name) && !publicFolders.some((folder) => name.startsWith(`${folder}/`))) return null;
  return statSync(targetPath, { throwIfNoEntry: false })?.isFile() ? targetPath : null;
}

async function handleRequest(incoming, response) {
  let requestUrl;
  let pathname;
  try {
    requestUrl = new URL(`http://localhost${incoming.url?.startsWith('/') ? incoming.url : '/'}`);
    pathname = decodeURIComponent(requestUrl.pathname);
    if (pathname.includes('\0')) throw new URIError('Null byte in path');
  } catch (error) {
    response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }); response.end('Bad request'); return;
  }
  if (pathname.startsWith('/form/')) { await sharing.control(incoming, response, pathname); return; }
  if (pathname.startsWith('/api/')) {
    if (!backendReadyPromise || !await backendReadyPromise) {
      response.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ detail: 'FORM backend is unavailable. Install backend/requirements.txt and start Ollama with the configured local model.' }));
      return;
    }
    if (!['GET', 'POST', 'OPTIONS'].includes(incoming.method || 'GET')) {
      response.writeHead(405, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ detail: 'Method not allowed.' }));
      return;
    }
    const proxyTimeout = pathname === '/api/hunyuan3d/generate' ? 1860000 : pathname === '/api/build' || pathname === '/api/analyze' ? 240000 : pathname === '/api/ask' ? 150000 : 100000;
    // A new connection each time: the backend closes idle ones, and reusing one at that moment fails the request.
    const proxy = httpRequest({ agent: false, hostname: '127.0.0.1', port: backendPort, path: `${requestUrl.pathname}${requestUrl.search}`, method: incoming.method, headers: { ...incoming.headers, host: `127.0.0.1:${backendPort}`, connection: 'close' }, timeout: proxyTimeout }, (upstream) => {
      response.writeHead(upstream.statusCode || 502, upstream.headers);
      upstream.pipe(response);
    });
      proxy.on('timeout', () => { proxy.destroy(new Error('FORM request timed out.')); });
    proxy.on('error', () => {
      if (response.headersSent) return response.destroy();
      response.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': 'http://localhost:4173' });
      response.end(JSON.stringify({ detail: 'FORM backend is not running. Start it from the backend setup in README.md.' }));
    });
    incoming.pipe(proxy);
    return;
  }

  const targetPath = publicFilePath(pathname);
  if (!targetPath) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); response.end('Not found'); return;
  }
  response.writeHead(200, { 'content-type': contentTypes[extname(targetPath)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
  createReadStream(targetPath).on('error', () => response.destroy()).pipe(response);
}

const server = createServer((incoming, response) => {
  handleRequest(incoming, response).catch((error) => {
    console.error('FORM could not answer a request:', error);
    if (response.headersSent) return response.destroy();
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); response.end('Server error');
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`FORM Studio is running at http://127.0.0.1:${port}`);
  console.log(`FORM backend proxy: http://127.0.0.1:${backendPort}/api`);
});
backendReadyPromise = startBackendIfNeeded();
function shutdown() {
  stopBackend();
  sharing.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
// The desktop app starts this file with a message channel. When the app closes or crashes, stop too.
process.once('disconnect', shutdown);
