// Checks for the local web server. Run: node --test tests/server.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let backend;
let app;
let port;

// Uses node:http because fetch tidies up unusual paths before sending them.
function get(path, headers = {}) {
  return new Promise((done, fail) => {
    request({ hostname: '127.0.0.1', port, path, headers }, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => done({ status: response.statusCode, body }));
    }).on('error', fail).end();
  });
}

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const free = probe.address().port;
  probe.close();
  await once(probe, 'close');
  return free;
}

before(async () => {
  backend = createServer((incoming, response) => response.end(incoming.url)).listen(0, '127.0.0.1');
  await once(backend, 'listening');
  port = await freePort();
  app = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), BACKEND_PORT: String(backend.address().port), BACKEND_AUTOSTART: 'false' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(app.stdout, 'data');
});

after(() => {
  app?.kill();
  backend?.closeAllConnections();
  backend?.close();
});

test('serves the files the app needs', async () => {
  for (const path of ['/', '/index.html', '/src/main.js', '/src/styles.css?v=1', '/vendor/three/three.module.js', '/docs/asset-sourcing-and-accuracy.md', '/brand/form-icon.png', '/brand/form.ico']) {
    assert.equal((await get(path)).status, 200, path);
  }
});

test('never serves private files', async () => {
  // .env.example always exists, so these fail on a fresh clone too if the server exposes dotfiles.
  const paths = ['/.env', '/.env.example', '/%2eenv.example', '/.ENV.EXAMPLE', '/src/../.env.example', '/src/%2e%2e/.env.example', '/src%2f..%2f.env.example', '//.env.example', '/.git/config', '/server.mjs', '/package.json', '/backend/app.py', '/src/%2e%2e%2f%2e%2e%2f%2e%2e%2fetc/passwd'];
  for (const path of paths) assert.equal((await get(path)).status, 404, path);
});

test('malformed requests get an answer and do not stop the server', async () => {
  for (const path of ['/%', '/%E0%A4%A', '/%00', '/api/%']) assert.equal((await get(path)).status, 400, path);
  assert.equal((await get('/', { host: 'not a host' })).status, 200);
  assert.equal((await get('/')).status, 200);
});

test('passes API paths and queries through unchanged', async () => {
  const path = '/api/sounds/search?query=jet%20engine&page_size=8';
  assert.deepEqual(await get(path), { status: 200, body: path });
  assert.deepEqual(await get('/api/a%20b'), { status: 200, body: '/api/a%20b' });
});

test('does not reuse a backend connection that may be closing', async () => {
  const seen = [];
  const listen = (incoming) => seen.push([incoming.socket.remotePort, incoming.headers.connection]);
  backend.on('request', listen);
  await get('/api/one', { connection: 'keep-alive' });
  await get('/api/two', { connection: 'keep-alive' });
  backend.off('request', listen);
  assert.notEqual(seen[0][0], seen[1][0]);
  assert.deepEqual(seen.map((item) => item[1]), ['close', 'close']);
});
