/** The sounds one object can make: a list to tap, waves on the part that makes the sound, and an honest label. */
import * as THREE from 'three';
import { sourceOf } from './where.js';

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const RINGS = 4;

export function installSounds(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/sounds/sounds.css' }));
  const list = element('div', { className: 'sound-list' });
  const note = element('p', { className: 'sound-note' });
  note.setAttribute('aria-live', 'polite');
  const close = element('button', { type: 'button', className: 'sound-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close the sounds');
  const board = element('section', { className: 'sound-board', hidden: true }, element('header', {}, element('strong', { textContent: 'Sounds' }), close), list, note);
  board.setAttribute('aria-label', 'Sounds of this object');
  app.stage.append(board);
  const shown = (on) => { if (board.hidden === !on) return; board.hidden = !on; if (on) app.opened(); app.refit(); };
  close.addEventListener('click', () => shown(false));

  let about = null; // the object the list belongs to
  let search = null; // its free recordings, asked for once
  let items = [];
  let playing = null;

  // ---- Waves
  const waves = new THREE.Group();
  waves.visible = false;
  waves.renderOrder = 20;
  const shape = new THREE.RingGeometry(0.965, 1, 72);
  for (let i = 0; i < RINGS; i += 1) {
    const ring = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    ring.renderOrder = 20;
    waves.add(ring);
  }
  app.scene.add(waves);
  const box = new THREE.Box3(), one = new THREE.Box3(), middle = new THREE.Vector3(), size = new THREE.Vector3();
  let ear = null, heard = null, samples = null, loud = 0, spread = 0;

  /** Listen to what is really playing, so the waves are as strong as the sound. */
  function listen(node, context) {
    ear = context.createAnalyser();
    ear.fftSize = 512;
    samples = new Uint8Array(ear.fftSize);
    node.connect(ear);
    heard = node;
  }
  function loudness() {
    if (!ear) return 0;
    ear.getByteTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) sum += ((value - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / samples.length) * 5);
  }

  function describe() {
    for (const item of items) { const on = item === playing; item.button.classList.toggle('is-playing', on); item.button.setAttribute('aria-pressed', on); }
    if (!playing) { note.textContent = items.length ? 'Tap a sound to hear it and see where it comes from.' : note.textContent; return; }
    const { ids, why } = playing.from, part = app.components.find(({ id }) => id === ids[0]);
    const where = part ? `It comes from the ${part.name.replace(/ \d+$/, '').toLowerCase()}. ` : 'FORM is not sure which part makes it, so the waves are around the whole object. ';
    note.textContent = where + why;
  }
  function show(item) {
    playing = item;
    ear = heard = null;
    loud = spread = 0;
    app.emphasise(item && !app.guiding() ? item.from.ids : []);
    describe();
  }

  function add(item) {
    item.from = sourceOf(item.label, app.components);
    if (!item.from.why && item.hint) item.from = sourceOf(item.hint, app.components);
    item.button = element('button', { type: 'button', className: 'sound-item' }, element('span', { textContent: item.label }), element('small', { textContent: item.credit }));
    item.button.addEventListener('click', () => { if (playing === item && app.isOn()) return app.stop(); item.play(); show(item); });
    items.push(item);
    list.append(item.button);
    return item;
  }

  function fresh() {
    if (about === app.info() && search) return;
    about = app.info();
    items = [];
    list.replaceChildren();
    note.textContent = '';
    playing = null;
    const { recipe, label, key } = app.made();
    if (recipe) add({ key: 'made', label: label[0].toUpperCase() + label.slice(1), hint: key, credit: 'Made by FORM', play: app.playMade });
    const name = about?.name || '', mine = about;
    search = app.silent() ? Promise.resolve({ found: [], busy: '' }) : app.find(name).then((result) => {
      if (mine !== app.info()) return { found: [], busy: '' };
      for (const sound of result.found) add({ key: sound.url, label: sound.label, hint: name, credit: `Real recording · ${sound.licence}${sound.artist ? ` · ${sound.artist}` : ''}`, play: () => app.playRecording(sound) });
      if (!items.length) note.textContent = result.busy || `FORM found no free recording of ${name.toLowerCase()}, so it stays quiet. Use More to add your own.`;
      describe();
      return result;
    });
  }

  return {
    hide: () => shown(false),
    /** Show the list. Its first recording is returned for an object FORM has no sound of its own for. */
    async open() { fresh(); if (!app.guiding()) shown(true); describe(); return search; },
    /** The sound button was used rather than the list. */
    started(key) { fresh(); show(items.find((item) => item.key === key) || null); },
    stopped() { if (playing) show(null); waves.visible = false; },
    forget() { about = search = playing = null; items = []; list.replaceChildren(); board.hidden = true; waves.visible = false; ear = null; },
    tick(delta) {
      const on = playing && app.isOn() && !app.busy();
      waves.visible = !!on;
      if (!on) return;
      if (!ear) app.hook(listen);
      loud = Math.max(loudness(), loud - delta * 1.6);
      box.makeEmpty();
      const ids = playing.from.ids.length ? playing.from.ids.slice(0, 1) : app.components.map(({ id }) => id);
      for (const id of ids) { const group = app.geometryById.get(id); if (group?.visible) box.union(one.setFromObject(group)); }
      if (box.isEmpty()) { waves.visible = false; return; }
      box.getCenter(middle); box.getSize(size);
      waves.position.copy(middle);
      waves.quaternion.copy(app.camera.quaternion);
      const start = Math.max(0.12, Math.min(size.length() * 0.3, 1.1)), reach = start + 1.1;
      spread = (spread + delta * 0.55) % 1;
      waves.children.forEach((ring, i) => {
        const far = (spread + i / RINGS) % 1;
        ring.scale.setScalar(start + (reach - start) * far);
        ring.material.opacity = (1 - far) * Math.min(1, far * 6) * (0.06 + loud * 0.75);
      });
    },
  };
}
