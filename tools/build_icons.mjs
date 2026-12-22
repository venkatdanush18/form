// Draws the FORM logo and makes every icon file in brand/. Run on a Mac: node tools/build_icons.mjs
// The logo is an F made of three separate parts, because FORM builds objects from separate parts.
// Set CHROME to a Chrome or Chromium program if Google Chrome is not in /Applications.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const brand = fileURLToPath(new URL('../brand/', import.meta.url));
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const run = promisify(execFile);
const n = (value) => Number(value.toFixed(2));

// ---- The mark: three boxes seen from above and to the left. x runs right, y runs up, depth runs back.
const DEPTH = 0.95;
const PARTS = [ // drawn back to front
  { id: 'arm', x: [1.66, 3.2], y: [1.12, 2.2], front: ['#5ff0dc', '#17b3ad'], side: ['#0f8f92', '#0a6d78'], top: ['#c4fff4', '#7df3e2'] },
  { id: 'stem', x: [0, 1.18], y: [-0.3, 2.98], front: ['#62b4ff', '#1f6fe0'], side: ['#1c5fc6', '#123f94'], top: ['#c9e6ff', '#8cc8ff'] },
  { id: 'beam', x: [0, 3.62], y: [3.62, 4.8], front: ['#ffffff', '#bcd9fb'], side: ['#8fb4e4', '#6c93cb'], top: ['#ffffff', '#eaf4ff'] },
];
const project = (x, y, depth) => [0.866 * (x - depth), -0.5 * (x + depth) - y];

function rounded(points, radius) {
  return points.map((point, index) => {
    const toward = (other) => {
      const length = Math.hypot(other[0] - point[0], other[1] - point[1]);
      return point.map((value, axis) => n(value + ((other[axis] - value) * radius) / length));
    };
    const start = toward(points[(index + points.length - 1) % points.length]);
    const end = toward(points[(index + 1) % points.length]);
    return `${index ? 'L' : 'M'}${start}Q${point.map(n)} ${end}`;
  }).join('') + 'Z';
}

/** The mark, scaled to `height` and centred on cx, cy. `prefix` keeps gradient ids unique on a page. */
function mark(cx, cy, height, prefix) {
  const corners = PARTS.flatMap(({ x, y }) => x.flatMap((a) => y.flatMap((b) => [0, DEPTH].map((d) => project(a, b, d)))));
  const range = (axis) => [Math.min(...corners.map((c) => c[axis])), Math.max(...corners.map((c) => c[axis]))];
  const [left, right] = range(0); const [top, bottom] = range(1);
  const scale = height / (bottom - top);
  const at = (x, y, d) => { const [px, py] = project(x, y, d); return [cx + (px - (left + right) / 2) * scale, cy + (py - (top + bottom) / 2) * scale]; };
  const radius = 0.16 * scale;
  let defs = ''; let body = '';
  for (const { id, x: [x0, x1], y: [y0, y1], ...faces } of PARTS) {
    const outline = rounded([at(x0, y0, 0), at(x1, y0, 0), at(x1, y1, 0), at(x1, y1, DEPTH), at(x0, y1, DEPTH), at(x0, y0, DEPTH)], radius);
    const shapes = {
      side: [at(x0, y0, 0), at(x0, y1, 0), at(x0, y1, DEPTH), at(x0, y0, DEPTH)],
      top: [at(x0, y1, 0), at(x1, y1, 0), at(x1, y1, DEPTH), at(x0, y1, DEPTH)],
      front: [at(x0, y0, 0), at(x1, y0, 0), at(x1, y1, 0), at(x0, y1, 0)],
    };
    defs += `<clipPath id="${prefix}-${id}"><path d="${outline}"/></clipPath>`;
    body += `<g clip-path="url(#${prefix}-${id})">`;
    for (const [face, points] of Object.entries(shapes)) {
      const name = `${prefix}-${id}-${face}`;
      defs += `<linearGradient id="${name}" x1="0" y1="0" x2="${face === 'front' ? 0.35 : 0}" y2="1"><stop stop-color="${faces[face][0]}"/><stop offset="1" stop-color="${faces[face][1]}"/></linearGradient>`;
      // The thin stroke in the face's own colour closes hairline gaps between faces.
      body += `<path d="M${points.map((p) => p.map(n)).join('L')}Z" fill="url(#${name})" stroke="url(#${name})" stroke-width="${n(0.02 * scale)}"/>`;
    }
    // A bright edge where the faces meet, like light on the edge of glass.
    const edge = [at(x0, y0, 0), at(x0, y1, 0), at(x1, y1, 0)].map((p) => p.map(n)).join('L');
    body += `<path d="M${edge}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="${n(0.045 * scale)}" stroke-linejoin="round"/></g>`;
  }
  return { defs, body };
}

/** The same three parts seen straight on. Used at 32 pixels and below, where the 3D view would blur. */
const flatMark = '<path fill="#fff" d="M4 2.5h9v3H4z"/><path fill="#7cc0ff" d="M4 6.5h3v7H4z"/><path fill="#3fe0cf" d="M8 7.5h4v3H8z"/>';

const svg = (size, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><defs>${defs}</defs>${body}</svg>\n`;

/** The app icon. `inset` is the empty border: macOS wants one, Windows does not. */
function appIcon(inset, corner) {
  const side = 1024 - inset * 2;
  const art = mark(512, 512, side * 0.72, 'm');
  const box = `x="${inset}" y="${inset}" width="${side}" height="${side}" rx="${corner}"`;
  const glow = (id, cx, cy, r, color, opacity) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"><stop stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  return svg(1024, `${art.defs}<linearGradient id="ground" x2="0" y2="1"><stop stop-color="#1b2f57"/><stop offset="1" stop-color="#0b1428"/></linearGradient>${glow('blue', 0.1, 0.04, 0.85, '#3f94f0', 0.85)}${glow('teal', 0.98, 1, 0.8, '#22a7a8', 0.8)}<linearGradient id="rim" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".35" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity=".22"/></linearGradient><filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${n(side * 0.028)}" stdDeviation="${n(side * 0.026)}" flood-color="#030917" flood-opacity=".55"/></filter>`,
    ['ground', 'blue', 'teal'].map((id) => `<rect ${box} fill="url(#${id})"/>`).join('')
    + `<rect x="${inset + 4}" y="${inset + 4}" width="${side - 8}" height="${side - 8}" rx="${Math.max(corner - 4, 0)}" fill="none" stroke="${corner ? 'url(#rim)' : 'none'}" stroke-width="8"/><g filter="url(#shadow)">${art.body}</g>`);
}

const alone = mark(256, 256, 480, 'form');
const files = {
  'form-mark.svg': svg(512, alone.defs, alone.body),
  'form-icon.svg': appIcon(0, 230),
  'favicon.svg': svg(16, '', `<rect width="16" height="16" rx="3.6" fill="#1b3a74"/>${flatMark}`),
};
mkdirSync(brand, { recursive: true });
for (const [name, text] of Object.entries(files)) writeFileSync(join(brand, name), text);

// ---- Pictures
const work = mkdtempSync(join(tmpdir(), 'form-icons-'));
let count = 0;
async function png(text, size) {
  const id = count++;
  const page = join(work, `${id}.html`); const out = join(work, `${id}.png`);
  // Chrome will not open very small windows, so the picture is taken at 256 pixels or more and its middle is cut out.
  const view = Math.max(size, 256);
  writeFileSync(page, `<style>html,body{margin:0;overflow:hidden}svg{position:absolute;left:${(view - size) / 2}px;top:${(view - size) / 2}px;width:${size}px;height:${size}px}</style>${text}`);
  await run(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', `--user-data-dir=${join(work, `profile-${id}`)}`, `--window-size=${view},${view}`, `--screenshot=${out}`, pathToFileURL(page).href], { timeout: 60000 });
  if (view !== size) execFileSync('sips', ['-c', size, size, out].map(String), { stdio: 'ignore' });
  return readFileSync(out);
}
async function pictures(sizes, large) {
  const result = new Map();
  for (const size of sizes) result.set(size, await png(size <= 32 ? files['favicon.svg'] : large, size));
  return result;
}

try {
  const [windows, mac, touch, big] = await Promise.all([
    pictures([16, 20, 24, 32, 40, 48, 64, 128, 256], files['form-icon.svg']),
    pictures([16, 32, 64, 128, 256, 512, 1024], appIcon(100, 185)),
    png(appIcon(0, 0), 180), // iPhones round the corners themselves
    png(files['form-icon.svg'], 1024),
  ]);
  writeFileSync(join(brand, 'apple-touch-icon.png'), touch);
  writeFileSync(join(brand, 'form-icon-1024.png'), big);

  const header = Buffer.alloc(6 + 16 * windows.size);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(windows.size, 4);
  let offset = header.length; let row = 6;
  for (const [size, data] of windows) {
    header[row] = header[row + 1] = size % 256; // 0 means 256
    header.writeUInt16LE(1, row + 4); header.writeUInt16LE(32, row + 6);
    header.writeUInt32LE(data.length, row + 8); header.writeUInt32LE(offset, row + 12);
    offset += data.length; row += 16;
  }
  writeFileSync(join(brand, 'form.ico'), Buffer.concat([header, ...windows.values()]));

  const set = join(work, 'form.iconset'); mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) {
    writeFileSync(join(set, `icon_${size}x${size}.png`), mac.get(size));
    writeFileSync(join(set, `icon_${size}x${size}@2x.png`), mac.get(size * 2));
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', join(brand, 'form.icns')]);
  console.log(`Icons written to ${brand}`);
} finally { rmSync(work, { recursive: true, force: true }); }
