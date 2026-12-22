/** Two models side by side, at their true sizes, with the parts they share and what sets them apart. */
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { length, matchParts, timesBigger } from './match.js';

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
const COLOURS = [0x1463e0, 0xe0672f];

export function installCompare(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/compare/compare.css' }));
  const open = element('button', { type: 'button', className: 'control-button', id: 'compareButton', title: 'See this model next to another one', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h6v12H4zM14 9h6v9h-6zM12 3v18"/></svg><span>Compare</span>' });
  document.querySelector('#shareButton')?.after(open);
  let canvas = element('canvas');
  const names = element('div', { className: 'compare-names' }), stage = element('div', { className: 'compare-stage' }, canvas, names);
  const side = element('div', { className: 'compare-side' });
  side.setAttribute('aria-live', 'polite');
  const close = element('button', { type: 'button', className: 'compare-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close');
  const dialog = element('dialog', { className: 'compare-dialog' }, stage, side, close);
  dialog.setAttribute('aria-label', 'Compare two models');
  document.body.append(dialog);
  let view = null, models = [], trueSize = true, job = '', asking = null;

  const button = (textContent, onclick, className = '') => element('button', { type: 'button', textContent, onclick, className });
  const small = (textContent) => element('small', { textContent });

  // ---- The picture. It is drawn only when something changed.
  function start() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1000), controls = new OrbitControls(camera, canvas);
    scene.environment = app.environment;
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(3, 6, 5);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb6d8, 1.6), sun);
    let waiting = 0;
    const draw = () => { waiting = 0; renderer.render(scene, camera); label(); };
    const ask = () => { waiting ||= requestAnimationFrame(draw); };
    controls.addEventListener('change', ask);
    const watch = new ResizeObserver(() => { const { width, height } = stage.getBoundingClientRect(); if (!width) return; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); fit(); });
    view = { renderer, scene, camera, controls, ask, stop() { cancelAnimationFrame(waiting); watch.disconnect(); controls.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
    watch.observe(stage);
  }

  function clear(model) {
    model.holder.removeFromParent();
    model.root.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      for (const material of [object.userData.own || object.material].flat()) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); material.dispose(); }
    });
  }

  /** source: { blob, info, manifest }. The file is in metres when FORM knows the size. */
  async function add(source, index) {
    const gltf = await app.read(await source.blob.arrayBuffer());
    const root = gltf.scene, box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
    if (box.isEmpty()) throw new Error('That model has nothing to show.');
    const parts = (source.manifest?.parts || []).map((part, i) => ({ id: part.id || `part-${i}`, name: part.given_name || part.mesh_name, description: part.summary || part.role || '' }));
    const nodes = new Map();
    try { app.bind(root, source.manifest.parts).forEach(({ node }, i) => nodes.set(parts[i].id, node)); } catch (error) { /* the models can still be seen side by side */ }
    const unit = source.info?.assembly ? source.info.metresPerUnit || 1 : 0, holder = new THREE.Group();
    root.position.sub(new THREE.Vector3(box.min.x + size.x / 2, box.min.y, box.min.z + size.z / 2));
    holder.add(root);
    models[index] = { source, root, holder, size, parts, nodes, metres: unit ? size.clone().multiplyScalar(unit) : null, name: source.info?.name || 'Model' };
    view.scene.add(holder);
  }

  /** A size the local AI only guessed is never used to say which one is larger. */
  const sure = (model) => !!model.metres && !/local (model|AI)/.test(model.source.info.assembly.overall || '');
  const estimate = (model) => !!model.metres && /estimated by the local AI/.test(model.source.info.assembly.overall || '');

  function arrange() {
    const known = models.every(sure);
    const longest = (size) => Math.max(size.x, size.y, size.z);
    for (const model of models) model.scale = known && trueSize ? longest(model.metres) / longest(model.size) : 1 / longest(model.size);
    const whole = Math.max(...models.map((model) => longest(model.size) * model.scale));
    for (const model of models) model.holder.scale.setScalar(model.scale / whole);
    const [a, b] = models, wide = (model) => model.size.x * model.scale / whole, gap = 0.14, total = wide(a) + wide(b) + gap;
    a.holder.position.x = -total / 2 + wide(a) / 2;
    b.holder.position.x = total / 2 - wide(b) / 2;
    fit();
  }

  function fit() {
    if (!view || models.length < 2) return;
    const box = new THREE.Box3();
    for (const model of models) box.expandByObject(model.holder);
    const ball = box.getBoundingSphere(new THREE.Sphere()), { camera, controls } = view;
    const half = THREE.MathUtils.degToRad(camera.fov / 2), away = ball.radius / Math.sin(Math.min(half, Math.atan(Math.tan(half) * camera.aspect))) * 1.05;
    controls.target.copy(ball.center);
    camera.position.copy(ball.center).add(new THREE.Vector3(0.35, 0.32, 1).normalize().multiplyScalar(away));
    camera.near = away / 100; camera.far = away * 20;
    camera.updateProjectionMatrix();
    controls.update();
    view.ask();
  }

  /** Each name stays under its model. */
  function label() {
    const at = new THREE.Vector3(), { width, height } = stage.getBoundingClientRect();
    [...names.children].forEach((name, i) => {
      at.set(0, 0, models[i].size.z / 2).applyMatrix4(models[i].holder.matrixWorld).project(view.camera);
      name.style.transform = `translate(${(at.x + 1) / 2 * width}px, ${Math.min(height - 46, (1 - at.y) / 2 * height + 12)}px) translateX(-50%)`;
    });
  }

  /** The chosen parts keep their colour and the rest goes pale. The same kind of part has the same colour in both. */
  function light(idsA = [], idsB = [], colour = COLOURS[0]) {
    [idsA, idsB].forEach((ids, i) => {
      const model = models[i], chosen = new Set();
      for (const id of ids) model.nodes.get(id)?.traverse((object) => chosen.add(object));
      model.root.traverse((object) => {
        if (!object.isMesh) return;
        const own = object.userData.own ||= object.material;
        if (object.material !== own) [object.material].flat().forEach((material) => material.dispose());
        if (!idsA.length && !idsB.length) { object.material = own; return; }
        const change = (material) => { const next = material.clone(); if (chosen.has(object)) { next.emissive?.setHex(colour); next.emissiveIntensity = 0.75; } else { next.transparent = true; next.opacity = 0.16; next.depthWrite = false; } return next; };
        object.material = Array.isArray(own) ? own.map(change) : change(own);
      });
    });
    view.ask();
  }

  // ---- Choosing the other model
  async function show() {
    if (!app.info()) return;
    app.opened();
    dialog.showModal();
    choose();
  }

  async function choose(problem = '') {
    drop();
    dialog.classList.add('is-choosing');
    const here = app.info().name, saved = await app.saved().catch(() => []);
    const list = element('div', { className: 'compare-list' }), seen = new Set();
    for (const record of saved) {
      const key = `${record.name} ${record.partCount}`.toLowerCase();
      if (seen.has(key) || record.id === app.savedId()) continue;
      seen.add(key);
      list.append(button(record.name, async () => { side.replaceChildren(small('Opening both models…')); await both(async () => ({ blob: await app.savedFile(record.id), info: record.projectInfo, manifest: record.manifest })); }));
    }
    const input = element('input', { type: 'text', maxLength: 90, placeholder: 'Name another object' });
    input.setAttribute('aria-label', 'Name another object');
    const form = element('form', {}, input, element('button', { type: 'submit', textContent: 'Build and compare', className: 'is-main' }));
    form.addEventListener('submit', (event) => { event.preventDefault(); const name = input.value.trim(); if (name.length > 1) build(name); });
    side.replaceChildren(element('h2', { textContent: `Compare the ${here.toLowerCase()} with…` }), problem ? element('p', { className: 'is-unsure', textContent: problem }) : '', form, list.children.length ? element('p', { textContent: 'Or one you saved' }) : '', list);
    input.focus();
  }

  async function build(name) {
    const said = element('p', { textContent: 'Looking for a model…' }), mine = asking = new AbortController();
    const post = async (style, pick = '') => {
      const form = new FormData();
      form.set('name', name); form.set('style', style); if (pick) form.set('pick', pick);
      let state = await fetch('/api/assembly', { method: 'POST', body: form, signal: mine.signal }).then((response) => response.json().then((data) => { if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not start.'); return data; }));
      job = state.id;
      while (['queued', 'running'].includes(state.state)) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        state = await fetch(`/api/assembly/${state.id}`, { signal: mine.signal }).then((response) => response.json());
        said.textContent = state.detail || 'Working…';
      }
      if (state.state !== 'done') throw new Error(state.error || 'FORM could not build it.');
      return state;
    };
    side.replaceChildren(element('h2', { textContent: `Building ${name}` }), said, small('This usually takes 1 to 3 minutes the first time.'), button('Stop', () => { stopJob(); choose(); }));
    try {
      const found = (await post('find')).result || {};
      if (found.none) throw new Error(`FORM found no realistic model of ${name}. Try another name.`);
      let pick = found.options?.[0]?.uid || '';
      if (!found.skip && !found.sure && found.options?.length > 1) pick = await pictures(name, found.options, mine);
      side.replaceChildren(element('h2', { textContent: `Building ${name}` }), said, button('Stop', () => { stopJob(); choose(); }));
      const { id } = await post('real', found.skip || found.own_layout ? '' : pick);
      job = '';
      await both(async () => {
        const [blob, manifest] = await Promise.all([fetch(`/api/assembly/${id}/model.glb`).then((response) => response.blob()), fetch(`/api/assembly/${id}/manifest.json`).then((response) => response.json())]);
        return { blob, manifest, info: { name: manifest.object.name, assembly: manifest.object.assembly, metresPerUnit: manifest.object.metres_per_unit } };
      });
    } catch (error) { if (error.name !== 'AbortError' && !mine.signal.aborted) choose(error.message); }
  }

  const pictures = (name, options, mine) => new Promise((resolve, reject) => {
    mine.signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
    side.replaceChildren(element('h2', { textContent: `Which ${name} is right?` }), element('div', { className: 'compare-pictures' }, ...options.slice(0, 6).map((item) => {
      const picture = element('button', { type: 'button', onclick: () => resolve(item.uid) }, item.picture ? element('img', { src: item.picture, alt: '' }) : null, element('span', { textContent: item.name }));
      return picture;
    })), button('Back', () => { stopJob(); choose(); }));
  });

  function stopJob() { asking?.abort(); asking = null; if (job) fetch(`/api/assembly/${job}/cancel`, { method: 'POST' }).catch(() => {}); job = ''; }

  async function both(second) {
    try {
      const other = await second();
      drop();
      dialog.classList.remove('is-choosing');
      start();
      await add({ blob: await app.blob(), info: app.info(), manifest: app.manifest() }, 0);
      await add(other, 1);
      if (!dialog.open) { drop(); return; }
      trueSize = models.every(sure);
      arrange();
      report();
    } catch (error) { if (dialog.open) choose(error.message || 'These two could not be opened together.'); }
  }

  // ---- What sets them apart
  function report() {
    const [a, b] = models, known = models.every(sure), { both: shared, onlyA, onlyB } = matchParts(a.parts, b.parts);
    names.replaceChildren(...models.map((model) => element('span', { textContent: model.name })));
    const table = element('table'), row = (kind, cells) => element('tr', {}, ...cells.map((cell) => element(kind, { textContent: cell })));
    table.append(row('th', ['', a.name, b.name]));
    for (const [what, axis] of [['Width', 'x'], ['Height', 'y'], ['Depth', 'z']]) table.append(row('td', [what, ...models.map((model) => (sure(model) ? length(model.metres[axis]) : estimate(model) ? `about ${length(model.metres[axis])}` : 'not known'))]));
    table.append(row('td', ['How the size is known', ...models.map(({ metres, source }) => (!metres ? 'this file does not say' : estimate({ metres, source }) ? 'an estimate by the AI, so check it' : !sure({ metres, source }) ? 'only guessed by the AI, so not shown' : source.info.assembly.overall || (source.info.assembly.kind === 'reference-anatomy' ? 'measured on real anatomy' : 'a typical size, from FORM’s own plan')))]));
    table.append(row('td', ['Separate parts in the model', a.parts.length, b.parts.length]));
    const larger = known && timesBigger(Math.max(...a.metres), Math.max(...b.metres));
    const rows = [element('h2', { textContent: `${a.name} and ${b.name}` })];
    if (known) {
      const swap = button('', () => { trueSize = !trueSize; name(); arrange(); }), name = () => { swap.textContent = trueSize ? 'Show them equally large' : 'Show their true sizes'; };
      name();
      rows.push(element('p', { textContent: larger ? `The ${(larger.first ? a : b).name.toLowerCase()} is about ${larger.times} times as large.` : 'They are about the same size.' }), swap);
    } else rows.push(small('FORM has no source for the real size of both, so they are shown equally large.'));
    rows.push(table);
    const chips = (list, colour) => {
      const set = element('div', { className: 'compare-chips' });
      for (const item of list.slice(0, 14)) {
        const chip = button(item.name, () => { const on = chip.getAttribute('aria-pressed') !== 'true'; side.querySelectorAll('.compare-chips [aria-pressed]').forEach((other) => other.setAttribute('aria-pressed', 'false')); chip.setAttribute('aria-pressed', String(on)); if (on) light(item.a || [], item.b || [], colour); else light(); });
        chip.setAttribute('aria-pressed', 'false');
        set.append(chip);
      }
      return set;
    };
    if (shared.length) rows.push(element('h3', { textContent: 'Both have' }), chips(shared, COLOURS[0]));
    if (onlyA.length) rows.push(element('h3', { textContent: `Named only in the ${a.name.toLowerCase()}` }), chips(onlyA.map((group) => ({ name: group.name, a: group.ids })), COLOURS[1]));
    if (onlyB.length) rows.push(element('h3', { textContent: `Named only in the ${b.name.toLowerCase()}` }), chips(onlyB.map((group) => ({ name: group.name, b: group.ids })), COLOURS[1]));
    rows.push(small(shared.length + onlyA.length + onlyB.length ? 'Only names FORM is sure of are listed. A part can be there without a sure name.' : 'FORM is not sure of the part names of these models, so it does not compare their parts.'));
    const explain = element('div', { className: 'compare-explain' });
    explain.append(button('Explain the differences', () => differences(explain), 'is-main'));
    rows.push(explain, button('Compare with another', () => choose()));
    side.replaceChildren(...rows);
    side.scrollTop = 0;
  }

  async function differences(place) {
    const mine = asking = new AbortController(), [a, b] = models.map((model) => model.name);
    place.replaceChildren(small('Reading about both on this computer. This can take up to a minute.'));
    try {
      const response = await fetch('/api/compare', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: mine.signal, body: JSON.stringify({ a: a.slice(0, 90), b: b.slice(0, 90) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not compare them. Try again.');
      const table = element('table', {}, element('tr', {}, ...['', a, b].map((textContent) => element('th', { textContent }))), ...data.rows.map((row) => element('tr', {}, ...[row.what, row.a, row.b].map((textContent) => element('td', { textContent })))));
      place.replaceChildren(element('h3', { textContent: 'How they are alike' }), element('p', { textContent: data.alike }), element('h3', { textContent: 'What is different' }), table,
        element('small', {}, 'Written by the AI on this computer from public articles, so check what matters. ', ...data.sources.flatMap((source) => [element('a', { href: source.url, target: '_blank', rel: 'noreferrer', textContent: source.title }), ' '])),
        button('Listen', () => app.speak(`${data.alike} ${data.rows.map((row) => `${row.what}. ${a}: ${row.a} ${b}: ${row.b}`).join(' ')}`)));
    } catch (error) { if (error.name !== 'AbortError') place.replaceChildren(small(error.message), button('Try again', () => differences(place))); }
  }

  function drop() {
    stopJob();
    models.filter(Boolean).forEach(clear);
    models = [];
    names.replaceChildren();
    if (!view) return;
    view.stop();
    view = null;
    const fresh = element('canvas'); // a canvas whose drawing was stopped cannot start again
    canvas.replaceWith(fresh);
    canvas = fresh;
  }

  open.addEventListener('click', show);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { app.quiet(); drop(); side.replaceChildren(); });
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  return { model(ready) { open.disabled = !ready; if (dialog.open) dialog.close(); } };
}
