// Collects what the desktop app carries into desktop/staged. FORM's own files come from Git, so a
// new feature is included as soon as it is committed or staged, with no list to keep up to date.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const staged = join(here, 'staged');
const cache = join(here, '.cache');
// Tests, and files that only somebody who makes FORM needs, such as the pictures its icons are made from.
const SKIP = /^((desktop|tests|\.github|tools\/logo)\/|docs\/kits\.jpg|brand\/(form-logo(-small)?\.png|form-icon-1024\.png|form\.icns)|tools\/(build_icons\.mjs|setup_assembly\.sh|validate_asset_contract\.py)$)/;

// uv installs Python and the Python packages on the person's computer. The hashes come from its GitHub release.
const UV_VERSION = '0.14.0';
const UV = {
  'darwin-arm64': { file: 'uv-aarch64-apple-darwin.tar.gz', sha256: '9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1' },
  'win32-x64': { file: 'uv-x86_64-pc-windows-msvc.zip', sha256: '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f' },
};
const target = `${process.platform}-${process.arch}`;
const uv = UV[target];
if (!uv) throw new Error(`The desktop app can be built on an Apple silicon Mac or 64-bit Windows, not on ${target}.`);

rmSync(staged, { recursive: true, force: true });
const app = join(staged, 'studio');
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((name) => name && !SKIP.test(name) && existsSync(join(root, name)));
for (const name of files) {
  mkdirSync(dirname(join(app, name)), { recursive: true });
  cpSync(join(root, name), join(app, name));
}
const shell = process.platform === 'win32';
execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: app, stdio: 'inherit', shell });

function list(folder, prefix = '') {
  return readdirSync(folder).sort().flatMap((name) => {
    const path = join(folder, name);
    if (lstatSync(path).isSymbolicLink()) return [];
    return lstatSync(path).isDirectory() ? list(path, `${prefix}${name}/`) : [`${prefix}${name}`];
  });
}
// The packed list lets the app copy these files, and remove ones that a later version dropped.
const packed = list(app);
const digest = createHash('sha256');
for (const name of packed) digest.update(name).update(readFileSync(join(app, name)));
writeFileSync(join(staged, 'studio.json'), JSON.stringify({ build: digest.digest('hex').slice(0, 16), files: packed }));

const archive = join(cache, `${UV_VERSION}-${uv.file}`);
mkdirSync(cache, { recursive: true });
if (!existsSync(archive)) {
  const response = await fetch(`https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${uv.file}`);
  if (!response.ok) throw new Error(`Could not download uv (${response.status}).`);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
}
if (createHash('sha256').update(readFileSync(archive)).digest('hex') !== uv.sha256) {
  rmSync(archive);
  throw new Error('The uv download does not match its published hash.');
}
const tools = join(staged, 'tools');
mkdirSync(tools, { recursive: true });
const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
execFileSync(tar, process.platform === 'win32' ? ['-xf', archive, '-C', tools, 'uv.exe'] : ['-xzf', archive, '-C', tools, '--strip-components=1', '*/uv']);
console.log(`Prepared ${packed.length} files for ${target}.`);
