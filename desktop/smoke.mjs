// Installs and uses the packed app the way a person would: open a ready object, get the tools, build a
// parts diagram, an organ, and a realistic model, close. Needs internet. Run: node smoke.mjs <path to FORM> [results folder]
// FORM_DATA_DIR keeps it away from a real FORM installation.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';

const [executablePath, output = 'smoke-results'] = process.argv.slice(2);
const results = resolve(output);
mkdirSync(results, { recursive: true });
const data = process.env.FORM_DATA_DIR || mkdtempSync(join(tmpdir(), 'form-smoke-'));
const started = Date.now();
const log = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0)}s ${text}`);
const launch = () => electron.launch({ executablePath, env: { ...process.env, FORM_DATA_DIR: data, FORM_PORT: process.env.FORM_PORT || '41790' }, timeout: 90000 });
let app = await launch();
app.process().stderr.on('data', (chunk) => process.stderr.write(chunk));
let url = '';
try {
  let window = await app.firstWindow();
  let studio = null;
  const update = existsSync(join(data, 'setup-done'));
  if (update) {
    // After an update, setup runs and FORM opens without anyone pressing a button.
    window = window.url().startsWith('http') ? window : await app.waitForEvent('window', { timeout: 1500000 });
    await window.waitForURL(/^http/, { timeout: 60000 });
    log('the update finished by itself');
  } else {
    // A new user has FORM at once, with ready objects and without any download.
    await window.waitForURL(/^http/, { timeout: 60000 });
    studio = window;
    await studio.click('[data-do="ready"]');
    await studio.click('.library-card >> text=Jet engine');
    await studio.waitForFunction(() => /jet engine/i.test(document.querySelector('#sceneTitle').textContent), null, { timeout: 60000 });
    log('a ready object opened before any download');
    await studio.screenshot({ path: join(results, '0-first-start.png') });
    const asked = app.waitForEvent('window', { timeout: 30000 });
    await studio.evaluate(() => { window.formDesktop.tools(); });
    window = await asked;
    await window.waitForSelector('#go');
    log('setup window is open');
    await window.screenshot({ path: join(results, '1-setup.png') });
    await window.check('input[name=ai][value=none]'); // the test must not download an AI
    await window.click('#go');
    await window.waitForFunction(() => !document.getElementById('go').disabled, null, { timeout: 1500000 });
    log(`setup finished:\n${await window.innerText('#steps')}`);
    await window.screenshot({ path: join(results, '2-setup-done.png') });
    assert.equal(await window.innerText('#go'), 'Restart FORM');
    assert.equal(await window.locator('.step.failed').count(), 0, 'every step should install');
    // The button restarts FORM as a new process that this test could not follow, so the test restarts it.
    await app.close();
    app = await launch();
    window = await app.firstWindow();
    await window.waitForURL(/^http/, { timeout: 60000 });
  }
  await window.waitForLoadState('load');
  url = new URL(window.url()).origin;
  log(`FORM is open at ${url}`);
  const problems = [];
  window.on('pageerror', (error) => problems.push(error.message));
  const health = await window.evaluate(async () => (await fetch('/api/health')).json());
  assert.ok(health.assembly, JSON.stringify(health));
  assert.equal(health.assembly.ready, true, health.assembly.message);
  assert.ok(!/missing/i.test(health.assembly.message), health.assembly.message);
  assert.equal(await window.evaluate(() => typeof window.webkitSpeechRecognition), 'undefined');
  log('the engine is ready');
  for (const [name, style, expected] of [['desk fan', 'schematic', 'cad-assembly'], ['human heart', 'real', 'reference-anatomy'], ['tajmahal', 'real', 'artist-model']]) {
    const job = await window.evaluate(async ([subject, kind]) => {
      const form = new FormData();
      form.set('name', subject);
      form.set('style', kind);
      let view = await (await fetch('/api/assembly', { method: 'POST', body: form })).json();
      for (let attempt = 0; attempt < 600 && ['queued', 'running'].includes(view.state); attempt++) {
        await new Promise((next) => setTimeout(next, 1000));
        view = await (await fetch(`/api/assembly/${view.id}`)).json();
      }
      const model = view.state === 'done' ? await (await fetch(`/api/assembly/${view.id}/model.glb`)).arrayBuffer() : new ArrayBuffer(0);
      const made = view.state === 'done' ? (await (await fetch(`/api/assembly/${view.id}/manifest.json`)).json()).object.assembly.kind : '';
      return { made, state: view.state, error: view.error, detail: view.detail, bytes: model.byteLength, start: new TextDecoder().decode(model.slice(0, 4)) };
    }, [name, style]);
    assert.equal(job.state, 'done', `${name} (${style}): ${job.error || job.detail || JSON.stringify(job)}`);
    assert.equal(job.start, 'glTF');
    assert.equal(job.made, expected, `${name} should not fall back to another kind of model`);
    log(`built ${name} (${style}): ${(job.bytes / 1e6).toFixed(1)} MB`);
  }
  await window.screenshot({ path: join(results, '3-form.png') });
  assert.deepEqual(problems, []);
} finally {
  await app.close().catch(() => {});
  try { writeFileSync(join(results, 'form.log'), readFileSync(join(data, 'form.log'))); } catch (error) { /* it never started */ }
}
await new Promise((next) => setTimeout(next, 4000));
const engine = /backend proxy: (http:\/\/[^/]+)/.exec(readFileSync(join(data, 'form.log'), 'utf8'))[1];
for (const place of [url, engine]) assert.equal(await fetch(place).then(() => 'running', () => 'stopped'), 'stopped', `${place} should stop with the app`);
log('FORM closed cleanly');
