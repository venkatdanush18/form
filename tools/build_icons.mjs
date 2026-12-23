// Makes every icon file in brand/ from the two logo pictures, brand/form-logo.png and brand/form-logo-small.png. Run on a Mac: node tools/build_icons.mjs
// The logo is a glass bulb with a brass gear inside. tools/logo/bulb.py is the 3D scene both are rendered from.
// Set CHROME to a Chrome or Chromium program if Google Chrome is not in /Applications.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const brand = fileURLToPath(new URL('../brand/', import.meta.url));
const picture = (name) => pathToFileURL(join(brand, name)).href;
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const run = promisify(execFile);
const work = mkdtempSync(join(tmpdir(), 'form-icons-'));
let count = 0;

/** Draws one icon. `inset` is the empty border and `corner` the rounding, both as a share of the size. */
async function png(size, { inset = 0, corner = 0.225, simple = size <= 64 } = {}) {
  const id = count++;
  const page = join(work, `${id}.html`); const out = join(work, `${id}.png`);
  // Chrome will not open very small windows, so the picture is taken at 256 pixels or more and its middle is cut out.
  const view = Math.max(size, 256);
  const box = size * (1 - inset * 2);
  // Small icons use the simpler picture, a little closer, so that the bulb and gear stay clear.
  const zoom = size <= 48 ? 1.12 : 1;
  const logo = picture(simple ? 'form-logo-small.png' : 'form-logo.png');
  writeFileSync(page, `<style>html,body{margin:0;overflow:hidden}div{position:absolute;left:${(view - box) / 2}px;top:${(view - box) / 2}px;width:${box}px;height:${box}px;border-radius:${corner * size}px;overflow:hidden}img{display:block;width:100%;height:100%;transform:scale(${zoom})}</style><div><img src="${logo}"></div>`);
  await run(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', '--default-background-color=00000000', `--user-data-dir=${join(work, `profile-${id}`)}`, `--window-size=${view},${view}`, `--screenshot=${out}`, pathToFileURL(page).href], { timeout: 60000 });
  if (view !== size) execFileSync('sips', ['-c', size, size, out].map(String), { stdio: 'ignore' });
  return readFileSync(out);
}
async function pictures(sizes, shape) {
  const result = new Map();
  for (const size of sizes) result.set(size, await png(size, shape));
  return result;
}

try {
  const [windows, mac, touch, large, inApp] = await Promise.all([
    pictures([16, 20, 24, 32, 40, 48, 64, 128, 256]),
    pictures([16, 32, 64, 128, 256, 512, 1024], { inset: 100 / 1024, corner: 185 / 1024 }), // macOS wants an empty border
    png(180, { corner: 0 }), // iPhones round the corners themselves
    png(1024),
    png(256, { simple: true }), // the app shows this one at about 36 pixels
  ]);
  for (const [name, data] of [['apple-touch-icon.png', touch], ['form-icon-1024.png', large], ['form-icon.png', inApp], ['favicon.png', windows.get(48)]]) writeFileSync(join(brand, name), data);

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
