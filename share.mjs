// Share a model on the local network. Nothing is uploaded: this computer serves the page itself,
// only after the person presses Share, and only the files of the models they shared.
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const FILES = new Set(['model.glb', 'manifest.json', 'assembled.usdz', 'exploded.usdz', 'poster.png']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.usdz': 'model/vnd.usdz+zip', '.png': 'image/png' };
const LIMIT = 300 * 1024 * 1024;
const KEEP = 8;

/** The address other devices on the same Wi-Fi can use, or an empty string. */
export function lanAddress(interfaces = networkInterfaces()) {
  const found = Object.entries(interfaces).flatMap(([name, list]) => (list || []).filter((item) => item.family === 'IPv4' && !item.internal).map((item) => ({ name, address: item.address })));
  const home = found.filter((item) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address));
  const real = home.filter((item) => !/^(utun|bridge|vmnet|vEthernet|docker|veth|tailscale)/i.test(item.name));
  return (real.find((item) => /^(en0|en1|wi-?fi|wlan|eth)/i.test(item.name)) || real[0] || home[0])?.address || '';
}

const sendJson = (response, status, body) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
};
function sendFile(incoming, response, path) {
  const size = statSync(path).size;
  const headers = { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'accept-ranges': 'bytes' };
  // iPhones ask for USDZ files in ranges.
  const range = /^bytes=(\d*)-(\d*)$/.exec(incoming.headers.range || '');
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) { response.writeHead(416, { 'content-range': `bytes */${size}` }); response.end(); return; }
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  response.writeHead(headers['content-range'] ? 206 : 200, { ...headers, 'content-length': end - start + 1 });
  if (incoming.method === 'HEAD') { response.end(); return; }
  createReadStream(path, { start, end }).on('error', () => response.destroy()).pipe(response);
}

export function createSharing({ root, store, port = 4180 }) {
  let server = null;
  let address = '';
  const live = new Set();

  function respond(incoming, response) {
    let path = '';
    try { path = decodeURIComponent(new URL(`http://form${incoming.url}`).pathname); } catch (error) { /* answered below */ }
    if (!['GET', 'HEAD'].includes(incoming.method)) { response.writeHead(405); response.end(); return; }
    const model = /^\/m\/([\w-]{22})\/([\w.-]*)$/.exec(path);
    let file = '';
    if (model && live.has(model[1])) file = model[2] ? (FILES.has(model[2]) ? join(store, model[1], model[2]) : '') : join(root, 'viewer', 'index.html');
    else if (/^\/(viewer|vendor\/three)\/[\w./-]+$/.test(path)) {
      const target = resolve(root, `.${path}`);
      const name = relative(root, target).split(sep).join('/');
      if (/^(viewer|vendor\/three)\//.test(name) && !name.split('/').some((segment) => segment.startsWith('.'))) file = target;
    }
    if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) { response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); response.end('This model is no longer shared.'); return; }
    sendFile(incoming, response, file);
  }

  async function open() {
    if (server) return;
    for (const candidate of [port, 0]) {
      const next = createServer(respond);
      try {
        await new Promise((done, fail) => { next.once('error', fail); next.listen(candidate, '0.0.0.0', done); });
        server = next;
        return;
      } catch (error) { if (candidate === 0) throw error; }
    }
  }
  function stop() {
    live.clear();
    server?.closeAllConnections?.();
    server?.close();
    server = null;
  }

  /** Handles /form/share requests. Only this computer's own FORM page may call it. */
  async function control(incoming, response, pathname) {
    const host = incoming.headers.host || '';
    const origin = incoming.headers.origin;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`)) return sendJson(response, 403, { detail: 'Sharing can only be controlled from FORM on this computer.' });
    const match = /^\/form\/share(?:\/([\w-]{22})(?:\/([\w.-]+))?)?$/.exec(pathname);
    if (!match) return sendJson(response, 404, { detail: 'Not found.' });
    const [, id, name] = match;
    if (incoming.method === 'POST' && !id) {
      const next = randomBytes(16).toString('base64url');
      mkdirSync(join(store, next), { recursive: true });
      return sendJson(response, 200, { id: next });
    }
    if (incoming.method === 'DELETE' && !id) { stop(); return sendJson(response, 200, { sharing: false }); }
    const folder = id && join(store, id);
    if (!folder || !existsSync(folder)) return sendJson(response, 404, { detail: 'That share has ended.' });
    if (incoming.method === 'PUT' && FILES.has(name)) {
      let total = 0;
      const guard = new Transform({ transform(chunk, _, done) { total += chunk.length; done(total > LIMIT ? new Error('too large') : null, chunk); } });
      try { await pipeline(incoming, guard, createWriteStream(join(folder, name))); }
      catch (error) { rmSync(join(folder, name), { force: true }); return sendJson(response, 413, { detail: 'This model is too large to share.' }); }
      return sendJson(response, 200, { saved: name });
    }
    if (incoming.method === 'POST' && name === 'publish') {
      if (!existsSync(join(folder, 'model.glb')) || !existsSync(join(folder, 'manifest.json'))) return sendJson(response, 400, { detail: 'The model was not saved.' });
      address = lanAddress();
      if (!address) return sendJson(response, 503, { detail: 'This computer is not on a Wi-Fi or local network, so there is no link to give. Save a shareable file instead.' });
      await open();
      live.add(id);
      const old = readdirSync(store).filter((item) => item !== id && !live.has(item)).map((item) => ({ item, time: statSync(join(store, item)).mtimeMs })).sort((a, b) => b.time - a.time);
      for (const { item } of old.slice(KEEP)) rmSync(join(store, item), { recursive: true, force: true });
      return sendJson(response, 200, { url: `http://${address}:${server.address().port}/m/${id}/` });
    }
    return sendJson(response, 405, { detail: 'Method not allowed.' });
  }
  return { control, stop };
}
