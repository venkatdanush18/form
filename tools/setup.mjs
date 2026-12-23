// Installs everything FORM needs beside Node.js, on macOS, Windows, and Linux. Safe to run again:
// finished steps are skipped. The desktop app runs this same file, so a new feature that needs a
// download only has to add a step to STEPS.
//
//   node tools/setup.mjs            install what is missing
//   node tools/setup.mjs --ai normal   also choose a size of the local AI (light, normal or full) and download it through Ollama
//   node tools/setup.mjs --models   also download the AI that was chosen before
//   node tools/setup.mjs --check    exit with 1 if something required is missing
//   --json                          print progress as one JSON object per line
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const windows = process.platform === 'win32';
const flags = new Set(process.argv.slice(2));
const PYTHON_VERSION = '3.11';
const ATLAS_COMMIT = '1c38bf35c254a891200d3cedecfd57abebe83d8d';
// CLIP files are pinned to one revision and checked before use.
const CLIP = {
  url: 'https://huggingface.co/Xenova/clip-vit-base-patch16/resolve/342fdf2f67aded64d138ff074745fb4a5d2bba5f',
  files: {
    'onnx/vision_model_quantized.onnx': '44eece4fe5fe4e0359a88268a327adf758633a1aade3917690b952bef1501f96',
    'onnx/text_model_quantized.onnx': '9106b51e6c663a56b99182ec617c2b3d53577b037e7e24a7717eb78048a0c97a',
    'tokenizer.json': '72ed5c96db5729294468543e4bc75fce14ca63f58e37300290189ba1c1e52b85',
  },
};
// FORM's voices: Kokoro (Apache-2.0).
const VOICES = {
  url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0',
  files: {
    'kokoro-v1.0.fp16.onnx': 'c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204',
    'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
  },
};
// The local AI in three sizes. `memory` is the computer memory in GB from which a size runs well beside other programs.
export const AI_SIZES = {
  light: { model: 'qwen3-vl:2b-instruct', gb: 1.9, memory: 0 },
  normal: { model: 'qwen3-vl:4b-instruct', gb: 3.3, memory: 12 },
  full: { model: 'qwen3-vl:8b', gb: 6.2, memory: 24 },
};
const OLLAMA = 'http://127.0.0.1:11434';
const thirdParty = join(root, '.third_party');

export const pythonIn = (folder) => join(folder, windows ? 'Scripts/python.exe' : 'bin/python');
const environments = {
  backend: { folder: join(root, '.venv'), list: join(root, 'backend', 'requirements.txt') },
  cad: { folder: join(thirdParty, 'cad', '.venv'), list: join(root, 'tools', 'requirements-cad.txt') },
};

// Each step has a `ready` check and an `install`. Required steps stop setup when they fail.
const STEPS = [
  { id: 'backend', label: 'FORM engine', required: true, ready: () => environmentReady(environments.backend), install: (say) => installEnvironment(environments.backend, say) },
  { id: 'cad', label: '3D part builder', required: true, ready: () => environmentReady(environments.cad), install: (say) => installEnvironment(environments.cad, say) },
  { id: 'anatomy', label: 'Human anatomy (BodyParts3D)', ready: () => existsSync(join(thirdParty, 'human-atlas', 'public', 'models', 'atlas.json')), install: installAnatomy },
  { id: 'textures', label: 'Surface textures (ambientCG)', ready: () => existsSync(join(thirdParty, 'textures', 'steel', 'color.jpg')), install: (say) => run(pythonIn(environments.cad.folder), [join(root, 'tools', 'fetch_textures.py'), join(thirdParty, 'textures')], say) },
  { id: 'clip', label: 'Picture checker (CLIP)', ready: () => Object.keys(CLIP.files).every((name) => existsSync(clipFile(name))), install: (say) => installFiles('clip', CLIP, say) },
  { id: 'voices', label: 'Voices (Kokoro)', ready: () => Object.keys(VOICES.files).every((name) => existsSync(join(thirdParty, 'voices', name))), install: (say) => installFiles('voices', VOICES, say) },
  { id: 'objaverse', label: 'Search list of realistic models (Objaverse)', ready: () => existsSync(join(thirdParty, 'objaverse', 'index.sqlite')), install: (say) => run(pythonIn(environments.cad.folder), [join(root, 'tools', 'build_model_index.py'), join(thirdParty, 'objaverse', 'index.sqlite')], say) },
];
const wantedSize = flags.has('--ai') ? process.argv[process.argv.indexOf('--ai') + 1] : '';
if (flags.has('--ai') && !AI_SIZES[wantedSize]) throw new Error(`--ai has to be one of: ${Object.keys(AI_SIZES).join(', ')}.`);
if (wantedSize) chooseAi(wantedSize);
if (wantedSize || flags.has('--models')) {
  for (const model of modelNames()) STEPS.push({ id: `model:${model}`, label: `AI model ${model}`, ready: () => modelReady(model), install: (say) => pullModel(model, say) });
}

let step = null; // the program that is working now
// The desktop app starts this file with a message channel. When the person closes the window, stop the running step too.
if (process.channel) { process.once('disconnect', () => { step?.kill(); process.exit(1); }); process.channel.unref(); }

function run(command, args, say = () => {}) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    step = child;
    const last = [];
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => {
        if (!line.trim()) return;
        last.push(line.trim());
        if (last.length > 12) last.shift();
        say(line.trim());
      });
    }
    child.once('error', fail);
    child.once('close', (code) => (code ? fail(new Error(last.join('\n') || `${command} stopped with code ${code}`)) : done()));
  });
}
const works = (command, args) => run(command, args).then(() => true, () => false);

// The stamp holds a hash of the package list, so an update that changes the list installs again.
const stampOf = ({ list }) => createHash('sha256').update(readFileSync(list, 'utf8').replace(/\r/g, '')).digest('hex');
const stampFile = ({ folder }) => join(folder, '.form-installed');
function environmentReady(environment) {
  return existsSync(pythonIn(environment.folder)) && existsSync(stampFile(environment)) && readFileSync(stampFile(environment), 'utf8') === stampOf(environment);
}
async function installEnvironment(environment, say) {
  const { folder, list } = environment;
  const python = pythonIn(folder);
  const uv = process.env.FORM_UV || 'uv';
  const hasUv = await works(uv, ['--version']);
  mkdirSync(dirname(folder), { recursive: true });
  if (!await works(python, ['-c', 'pass'])) {
    rmSync(folder, { recursive: true, force: true });
    if (hasUv) await run(uv, ['venv', '--python', PYTHON_VERSION, folder], say);
    else {
      const [command, ...first] = process.env.FORM_PYTHON ? [process.env.FORM_PYTHON] : windows ? ['py', `-${PYTHON_VERSION}`] : [`python${PYTHON_VERSION}`];
      if (!await works(command, [...first, '--version'])) throw new Error(`Install uv (https://docs.astral.sh/uv) or Python ${PYTHON_VERSION}, then run setup again.`);
      await run(command, [...first, '-m', 'venv', folder], say);
    }
  }
  if (hasUv) await run(uv, ['pip', 'install', '-p', python, '-r', list], say);
  else {
    await run(python, ['-m', 'ensurepip', '--upgrade'], say);
    await run(python, ['-m', 'pip', 'install', '-r', list], say);
  }
  writeFileSync(stampFile(environment), stampOf(environment));
}

async function download(url, target, say) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  let total = 0;
  const count = new Transform({ transform(chunk, _, next) { total += chunk.length; say(`${Math.round(total / 1e6)} MB downloaded`); next(null, chunk); } });
  await pipeline(Readable.fromWeb(response.body), count, createWriteStream(target));
}
async function installAnatomy(say) {
  const work = join(thirdParty, 'human-atlas.partial');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const archive = join(work, 'atlas.tar.gz');
  await download(`https://codeload.github.com/ashemag/human-atlas/tar.gz/${ATLAS_COMMIT}`, archive, say);
  // Windows has its own tar. A different one earlier in PATH may read C: as a computer name.
  const tar = windows ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  await run(tar, ['-xzf', archive, '-C', work], say);
  const target = join(thirdParty, 'human-atlas');
  rmSync(target, { recursive: true, force: true });
  renameSync(join(work, `human-atlas-${ATLAS_COMMIT}`), target);
  rmSync(work, { recursive: true, force: true });
}

function clipFile(name) { return join(thirdParty, 'clip', name.split('/').pop()); }
/** Downloads the listed files into one folder, and keeps only those that match their checksum. */
async function installFiles(folder, { url, files }, say) {
  mkdirSync(join(thirdParty, folder), { recursive: true });
  for (const [name, sum] of Object.entries(files)) {
    const target = join(thirdParty, folder, name.split('/').pop());
    if (existsSync(target)) continue;
    await download(`${url}/${name}`, `${target}.part`, say);
    if (createHash('sha256').update(readFileSync(`${target}.part`)).digest('hex') !== sum) {
      rmSync(`${target}.part`);
      throw new Error(`${name} did not match its checksum.`);
    }
    renameSync(`${target}.part`, target);
  }
}

/** The size that suits a computer with this much memory. */
export function suitableAi(bytes) {
  return Object.keys(AI_SIZES).findLast((size) => bytes / 1e9 >= AI_SIZES[size].memory);
}
/** Saves the chosen size in .env, which the engine reads when it starts. Keys and other settings stay as they are. */
export function chooseAi(size, file = join(root, '.env')) {
  const own = ['OLLAMA_MODEL', 'OLLAMA_VISION_MODEL', 'OLLAMA_PLANNER_MODEL'];
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => !own.includes(line.split('=')[0].trim())) : [];
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  writeFileSync(file, `${[...lines, ...own.map((name) => `${name}=${AI_SIZES[size].model}`)].join('\n')}\n`, { mode: 0o600 });
}
// Uses the same settings and defaults as backend/app.py.
function modelNames() {
  const file = join(root, '.env');
  const saved = existsSync(file) ? Object.fromEntries([...readFileSync(file, 'utf8').matchAll(/^\s*(OLLAMA_\w+)\s*=\s*"?([^"\r\n#]*)/gm)].map((match) => [match[1], match[2].trim()])) : {};
  const setting = (name, fallback) => process.env[name] || saved[name] || fallback;
  const vision = setting('OLLAMA_VISION_MODEL', 'qwen3-vl:8b');
  return [...new Set([setting('OLLAMA_MODEL', 'qwen3-vl:8b'), vision, setting('OLLAMA_PLANNER_MODEL', vision)])];
}
async function modelReady(model) {
  try {
    const { models = [] } = await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) })).json();
    return models.some((item) => item.name === model || item.model === model);
  } catch (error) { return false; }
}
async function pullModel(model, say) {
  let response;
  try { response = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model }) }); }
  catch (error) { throw new Error('Ollama is not running. Install it from https://ollama.com/download, open it, then run setup again.'); }
  if (!response.ok) throw new Error(`Ollama could not download ${model} (${response.status}).`);
  let finished = false;
  for await (const line of createInterface({ input: Readable.fromWeb(response.body) })) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.error) throw new Error(event.error);
    finished = event.status === 'success';
    say(event.total ? `${((event.completed || 0) / 1e9).toFixed(1)} of ${(event.total / 1e9).toFixed(1)} GB` : event.status, event.total ? (event.completed || 0) / event.total : undefined);
  }
  if (!finished) throw new Error(`The download of ${model} stopped early. Run setup again to continue it.`);
}

let shown = '';
function report(event) {
  if (flags.has('--json')) { process.stdout.write(`${JSON.stringify(event)}\n`); return; }
  const line = event.state === 'working' ? '' : `${event.label}: ${event.state}${event.detail ? ` (${event.detail})` : ''}`;
  if (line && line !== shown) console.log(line);
  shown = line || shown;
}

async function main() {
  if (flags.has('--check')) {
    for (const step of STEPS) if (step.required && !await step.ready()) return 1;
    return 0;
  }
  let failed = 0;
  for (const step of STEPS) {
    const { id, label, required = false } = step;
    if (await step.ready()) { report({ id, label, state: 'ready' }); continue; }
    report({ id, label, state: 'installing' });
    let last = 0;
    const say = (detail, part) => {
      if (Date.now() - last < 200) return;
      last = Date.now();
      report({ id, label, state: 'working', detail: String(detail).slice(0, 200), part });
    };
    try { await step.install(say); report({ id, label, state: 'ready' }); }
    catch (error) {
      report({ id, label, state: 'failed', required, detail: error.message.slice(-1200) });
      if (required) return 1;
      failed++;
    }
  }
  if (!flags.has('--json')) console.log(failed ? 'FORM will run without the parts that failed. Run setup again to retry them.' : 'FORM is ready. Start it with npm run dev.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
