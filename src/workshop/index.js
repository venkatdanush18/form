// Design, test and print: choose a useful thing, set its sizes, load it until it gives way, save it for a 3D printer.
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { bounds, volume } from '../making/solid.js';
import { stl, threeMf } from '../making/threemf.js';
import { DESIGNS, starting } from './designs.js';
import { MATERIALS } from './strength.js';
import { changes, gearReport, kg, loadReport, mm, tipReport } from './words.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const COLOURS = { pla: 0x2f7df6, petg: 0x1fa3a3, abs: 0x4b5f86, pine: 0xd2a26a, aluminium: 0xc9d2dc, steel: 0x8d99a8 };
const CALM = new THREE.Color(0x2f7df6), WARM = new THREE.Color(0xffb020), HOT = new THREE.Color(0xe0262b);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function installWorkshop(app) {
  const dialog = make(`<dialog class="shop-dialog" aria-labelledby="shopTitle"><button type="button" class="shop-close" aria-label="Close">×</button>
    <div class="shop-view"><canvas aria-label="The design in 3D. Drag to turn it."></canvas><div class="shop-key" hidden><span>No strain</span><i></i><span>Breaking</span></div><small class="shop-scale"></small></div>
    <div class="shop-result" role="status"><div><h3></h3><p></p></div><ul></ul></div>
    <div class="shop-side"><h2 id="shopTitle">Design, test and print</h2><div class="shop-kinds" role="group" aria-label="What to make">${Object.entries(DESIGNS).map(([key, { name }]) => `<button type="button" data-kind="${key}">${name}</button>`).join('')}</div>
      <p class="shop-ask"></p><div class="shop-sizes"></div>
      <div class="shop-picks"><label>Material<select name="material">${Object.entries(MATERIALS).map(([key, { name }]) => `<option value="${key}">${name}</option>`).join('')}</select></label>
      <label data-only="load">Printed<select name="print"><option value="lying">Lying down</option><option value="standing">Standing up</option></select></label></div>
      <section class="shop-test"><label class="shop-load"><span></span><b></b><input type="range" name="load"></label><button type="button" class="is-main" data-do="more">Add weight until it gives way</button></section>
      <p class="shop-last" hidden></p>
      <div class="shop-save"><button type="button" data-do="3mf">Save for 3D printing (3MF)</button><button type="button" data-do="stl">Save STL</button></div>
      <small class="shop-note"></small></div></dialog>`);
  document.head.append(make('<link rel="stylesheet" href="/src/workshop/workshop.css">'));
  document.body.append(dialog);
  const $ = (query) => dialog.querySelector(query), canvas = $('canvas'), load = $('[name=load]'), material = $('[name=material]'), print = $('[name=print]');
  let kind = 'hook', sizes = starting(kind), parts = [], pieces = [], stage = null, frame = 0, ramp = 0, turn = 0, broke = 0, last = null, before = 0;

  function setStage() {
    if (stage) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 1, 6000), group = new THREE.Group(), props = new THREE.Group();
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    camera.up.set(0, 0, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.6;
    const fill = new THREE.DirectionalLight(0xbcd6ff, 1.1);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6f8fc4, 1.7), sun, sun.target, fill, group, props);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.enablePan = false;
    stage = { renderer, scene, camera, group, props, sun, fill, controls, watch: new ResizeObserver(fit) };
    stage.watch.observe(canvas.parentElement);
  }
  function fit() {
    if (!stage) return;
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h) return;
    stage.renderer.setSize(w, h, false);
    stage.camera.aspect = w / h;
    stage.camera.updateProjectionMatrix();
  }
  const empty = (group) => { group.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); }); group.clear(); };
  const solid = (geometry, colour, more = {}) => { const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.5, metalness: 0, ...more })); mesh.castShadow = mesh.receiveShadow = true; return mesh; };

  /** Make the solids again and look at them from the same side. */
  function rebuild(look) {
    broke = 0;
    parts = DESIGNS[kind].build(sizes);
    empty(stage.group);
    pieces = parts.map((part) => {
      const { points, faces } = part.mesh, rest = new Float32Array(faces.length * 3);
      for (let i = 0; i < faces.length; i += 1) for (let axis = 0; axis < 3; axis += 1) rest[i * 3 + axis] = points[faces[i] * 3 + axis] - (part.centre?.[axis] || 0);
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(rest.length).fill(1), 3));
      geometry.computeVertexNormals();
      const metal = ['aluminium', 'steel'].includes(material.value), mesh = solid(geometry, part.bends ? 0xffffff : COLOURS[material.value], { vertexColors: true, side: THREE.DoubleSide, flatShading: true, metalness: metal ? 0.55 : 0, roughness: metal ? 0.36 : 0.5 });
      if (part.centre) mesh.position.set(...part.centre, 0);
      stage.group.add(mesh);
      return { part, mesh, rest };
    });
    surroundings();
    if (look) aim();
    settle();
  }

  function aim() {
    const all = new THREE.Box3().setFromObject(stage.group).union(new THREE.Box3().setFromObject(stage.props.userData.near || stage.group));
    if (kind === 'hook') all.expandByPoint(new THREE.Vector3(sizes.reach, 0, -70));
    const middle = all.getCenter(new THREE.Vector3()), far = all.getSize(new THREE.Vector3()).length() * 1.75 * Math.max(1, 1.15 / stage.camera.aspect);
    stage.controls.target.copy(middle);
    stage.camera.position.copy(middle).add(new THREE.Vector3(...(DESIGNS[kind].turns ? [-0.15, -0.75, 1] : DESIGNS[kind].tips ? [-1, -0.85, 0.5] : [0.62, -1, 0.42])).normalize().multiplyScalar(far));
    stage.controls.minDistance = far * 0.35;
    stage.controls.maxDistance = far * 2;
    const reach = far * 0.5, { sun } = stage;
    sun.position.copy(middle).add(new THREE.Vector3(0.5, -0.7, 1.1).multiplyScalar(far * 0.7));
    sun.target.position.copy(middle);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: far * 2 });
    sun.shadow.camera.updateProjectionMatrix();
    stage.fill.position.copy(middle).add(new THREE.Vector3(-1, -0.6, 0.3).multiplyScalar(far));
  }

  /** The wall, the posts, the phone and the weight: what the design is used with. */
  function surroundings() {
    const { props } = stage, design = DESIGNS[kind], near = new THREE.Group();
    empty(props);
    props.add(near);
    props.userData = { near };
    const box = (w, d, h, x, y, z, colour, to = props, more) => { const mesh = solid(new THREE.BoxGeometry(w, d, h), colour, more); mesh.position.set(x, y, z); to.add(mesh); return mesh; };
    if (kind === 'hook' || kind === 'bracket') { const tall = bounds(parts[0].mesh.points).high[2]; box(6, sizes.wide * 2 + 70, tall + 60, -(kind === 'hook' ? 5 : sizes.thick) - 3, 0, tall / 2, 0xe9eef6); }
    if (kind === 'bridge') for (const side of [-1, 1]) box(24, sizes.wide + 14, 46, side * (sizes.span / 2 + 12), 0, -23, 0xb9c6da);
    if (design.beam) {
      const weight = new THREE.Group(), cast = solid(new THREE.CylinderGeometry(1, 1, 1, 48).rotateX(Math.PI / 2), 0x39465e, { metalness: 0.5, roughness: 0.42 }), line = solid(new THREE.CylinderGeometry(0.7, 0.7, 1, 12).rotateX(Math.PI / 2), 0x39465e);
      weight.add(cast, line);
      props.userData.weight = Object.assign(weight, { cast, line });
      props.add(weight);
    }
    if (design.tips) {
      const phone = new THREE.Group(), tall = Number(load.value) || 150, body = box(9, Math.min(76, tall * 0.5), tall, 0, 0, 0, 0x111c33, phone, { roughness: 0.25 }), glass = box(0.6, Math.min(70, tall * 0.46), tall - 7, 0, 0, 0, 0x7db4ff, phone, { roughness: 0.15, emissive: 0x2c5fae, emissiveIntensity: 0.35 });
      const { a, f } = design.tip(sizes);
      for (const [mesh, off] of [[body, -4.5], [glass, -9.2]]) mesh.position.set(f + Math.cos(a) * tall / 2 + Math.sin(a) * off, 0, sizes.thick + Math.sin(a) * tall / 2 - Math.cos(a) * off), mesh.rotation.y = Math.PI / 2 - a;
      near.add(phone);
      box(260, 190, 4, 40, 0, -2.05, 0xdde6f3);
    }
    if (kind === 'bridge' || kind === 'hook' || kind === 'bracket') near.add(new THREE.Object3D());
  }

  /** Show the shape under the load. The bend is drawn larger than it is, by a number the page states. */
  function draw() {
    const design = DESIGNS[kind];
    if (!design.beam) return;
    const beam = design.beam(sizes), { result } = loadReport(kind, sizes, material.value, print.value, Number(load.value)), { line, limit, worst, newtons } = result, stuff = MATERIALS[material.value];
    const ease = result.failed ? Math.min(1, broke) ** 2 : 0, most = Math.abs(line.at(-1).sag * limit / worst.stress), grow = Math.max(1, Math.min(50, Math.round(beam.length * 0.14 / most)));
    const push = result.failed ? limit / worst.stress : newtons, dx = beam.length / (line.length - 1);
    const at = (x) => { const i = Math.min(line.length - 2, Math.max(0, Math.floor(x / dx))), f = Math.max(0, x / dx - i), a = line[i], b = line[i + 1]; return { sag: a.sag + (b.sag - a.sag) * f, stress: a.stress + (b.stress - a.stress) * Math.min(1, f) }; };
    const end = line.at(-1).sag, snap = stuff.breaks, angle = ease * 0.9, hinge = beam.half ? beam.length : worst.x, level = parts.at(-1).name === 'Beam' ? sizes.tall / 2 : bounds(parts.find((part) => part.bends).mesh.points).low[2] + sizes.thick / 2;
    const place = (x, y, z, middle = x) => {
      const side = beam.half ? Math.sign(middle) || 1 : 1, along = beam.half ? Math.abs(x) : x, sag = (beam.half ? at(along).sag - end : -at(along).sag) * push * grow;
      if (!angle) return [x, y, z + sag];
      if (!snap) return [x, y, z + sag - ease * 0.45 * (beam.half ? Math.max(0, beam.length - along) : Math.max(0, x - hinge))]; // metal folds, it does not come apart
      // A broken bridge swings down from its posts, a broken arm from the spot where it gave way.
      if (beam.half) { const from = side * beam.length, dxs = x - from, turnBy = angle * 0.6; return [from + dxs * Math.cos(turnBy) - side * z * Math.sin(turnBy), y, sag * (1 - ease) + z * Math.cos(turnBy) + side * dxs * Math.sin(turnBy)]; }
      if (middle <= hinge && hinge > 0.5) return [x, y, z + sag];
      const dxs = x - hinge, dz = z - level; return [hinge + dxs * Math.cos(angle) + dz * Math.sin(angle), y, level + dz * Math.cos(angle) - dxs * Math.sin(angle) + sag - (snap && hinge < 1 ? ease * 34 : 0)];
    };
    const tint = new THREE.Color();
    for (const { part, mesh, rest } of pieces) {
      if (!part.bends) continue;
      const { position, color } = mesh.geometry.attributes;
      for (let i = 0; i < rest.length; i += 9) {
        const middle = (rest[i] + rest[i + 3] + rest[i + 6]) / 3;
        for (let k = i; k < i + 9; k += 3) {
          position.array.set(place(rest[k], rest[k + 1], rest[k + 2], middle), k);
          const share = Math.min(1, at(beam.half ? Math.abs(rest[k]) : Math.max(0, rest[k])).stress * push / limit);
          if (Number(load.value)) (share < 0.5 ? tint.copy(CALM).lerp(WARM, share * 2) : tint.copy(WARM).lerp(HOT, share * 2 - 1)).toArray(color.array, k);
          else tint.set(COLOURS[material.value]).toArray(color.array, k);
        }
      }
      position.needsUpdate = color.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
    }
    const { weight } = stage.props.userData, kilograms = Number(load.value), spot = place(...beam.spot, beam.spot[0] || 0.01), r = Math.min(beam.length * 0.32, Math.cbrt(Math.max(0.05, kilograms)) * 5.2), hangs = kind === 'hook', drop = result.failed ? ease * 60 : 0;
    weight.visible = kilograms > 0;
    weight.cast.scale.set(r, r, r * 1.3);
    weight.line.visible = hangs && !result.failed;
    if (hangs) { const string = sizes.thick + 34; weight.position.set(spot[0], 0, spot[2] - drop); weight.line.scale.set(1, 1, string); weight.line.position.z = -string / 2; weight.cast.position.z = -string - r * 0.65; }
    else { weight.position.set(spot[0], 0, spot[2] - (beam.half ? 0 : drop)); weight.cast.position.z = r * 0.65; }
    $('.shop-scale').textContent = kilograms && !result.failed && grow > 1 ? `The bend is drawn ${grow} times bigger than it is` : '';
  }

  function settle() {
    const design = DESIGNS[kind], value = Number(load.value), stuff = MATERIALS[material.value];
    const said = design.beam ? loadReport(kind, sizes, material.value, print.value, value) : design.tips ? tipReport(sizes, value) : gearReport(sizes, value);
    $('.shop-load b').textContent = design.beam ? kg(value) : design.tips ? `${value} mm` : `${value} a minute`;
    $('.shop-result').dataset.state = said.state;
    $('.shop-result h3').textContent = said.title;
    $('.shop-result p').textContent = said.text;
    $('.shop-result ul').replaceChildren(...(said.state === 'failed' && design.beam ? changes(kind, sizes, material.value, print.value).slice(0, 3) : []).map((text) => { const li = document.createElement('li'); li.textContent = text; return li; }));
    $('.shop-key').hidden = !design.beam || !value;
    const grams = parts.reduce((sum, { mesh }) => sum + volume(mesh), 0) / 1000 * stuff.weight;
    $('.shop-note').textContent = `${mm(grams).replace(' mm', ' g')} of ${stuff.printed ? stuff.name : stuff.name.toLowerCase()} when solid. ${design.beam ? 'Worked out with handbook values and the beam formulas taught at school. Screws, small faults and heat are left out, so test a real one before you trust it, and never hang a person from it.' : 'Worked out from the shapes and weights alone.'}`;
    dialog.querySelector('[data-only=load]').hidden = !design.beam || !stuff.printed;
    const saves = $('.shop-save');
    saves.hidden = !stuff.printed;
    if (said.state === 'failed' && design.beam && !ramp) remember(said.result, grams);
    draw();
    return said;
  }
  function remember(result, grams) {
    const key = JSON.stringify([kind, sizes, material.value, print.value]), line = $('.shop-last');
    if (last?.key === key) return;
    if (last?.kind === kind) {
      const better = result.most / last.most;
      line.textContent = `Your design before held ${kg(last.most)} with ${Math.round(last.grams)} g. This one holds ${kg(result.most)} with ${Math.round(grams)} g${better > 1.02 && grams <= last.grams * 1.02 ? ': stronger, and no heavier. That is good engineering.' : '.'}`;
      line.hidden = false;
    }
    last = { key, kind, most: result.most, grams };
  }

  function choose(next) {
    kind = next;
    sizes = starting(kind);
    ramp = turn = 0;
    const design = DESIGNS[kind];
    dialog.querySelectorAll('[data-kind]').forEach((button) => button.setAttribute('aria-pressed', button.dataset.kind === kind));
    $('.shop-ask').textContent = design.ask;
    $('.shop-last').hidden = true;
    $('.shop-sizes').replaceChildren(...design.sizes.map(({ key, name, low, high, value, step, unit }) => {
      const row = make('<label><span></span><b></b><input type="range"></label>'), input = row.querySelector('input'), show = () => { row.querySelector('b').textContent = `${input.value}${unit === 'mm' ? ' mm' : unit ? ` ${unit}`.replace(' °', '°') : ''}`; };
      row.querySelector('span').textContent = name;
      Object.assign(input, { min: low, max: high, step, value });
      show();
      input.addEventListener('input', () => { ramp = 0; sizes[key] = Number(input.value); show(); rebuild(false); label(); });
      return row;
    }));
    $('.shop-load span').textContent = design.beam ? `Load ${design.load}` : design.tips ? 'Height of the phone' : 'Turns of the first gear';
    Object.assign(load, design.beam ? { min: 0, max: design.most, step: 0.1, value: 0 } : design.tips ? { min: 100, max: 280, step: 5, value: 150 } : { min: 0, max: 60, step: 1, value: 12 });
    load.value = design.beam ? 0 : design.tips ? 150 : 12;
    $('[data-do=more]').hidden = !design.beam;
    rebuild(true);
    label();
  }
  function label() { $('[data-do=more]').textContent = ramp ? 'Stop' : Number(load.value) ? 'Take the weight off and start again' : 'Add weight until it gives way'; }

  function tick(now) {
    frame = dialog.open ? requestAnimationFrame(tick) : 0;
    const past = Math.min(0.05, (now - before) / 1000 || 0), design = DESIGNS[kind];
    before = now;
    if (ramp) {
      const { result } = loadReport(kind, sizes, material.value, print.value, Number(load.value)), next = ramp + result.most * past / 4;
      load.max = Math.max(design.most, Math.ceil(result.most * 1.15));
      ramp = next;
      load.value = next > result.most ? Math.ceil(result.most * 10 + 0.5) / 10 : Math.max(0.1, next);
      if (Number(load.value) > result.most) { ramp = 0; label(); }
      settle();
    }
    if (design.beam && broke < 1 && $('.shop-result').dataset.state === 'failed') { broke = still() ? 1 : broke + past * 1.8; draw(); }
    if (design.turns && !still()) { turn += past * Number(load.value) / 60 * 2 * Math.PI; for (const { part, mesh } of pieces) mesh.rotation.z = turn * part.speed; }
    if (design.tips) {
      const down = $('.shop-result').dataset.state === 'failed';
      turn = Math.max(0, Math.min(1, turn + (down ? 1 : -3) * past * 1.6));
      const { end } = design.tip(sizes), angle = turn ** 2 * 0.95;
      for (const thing of [stage.group, stage.props.userData.near]) { thing.rotation.y = angle; thing.position.set(end - end * Math.cos(angle), 0, end * Math.sin(angle)); }
    } else if (stage.group.rotation.y) { stage.group.rotation.y = 0; stage.group.position.set(0, 0, 0); }
    stage.controls.update();
    stage.renderer.render(stage.scene, stage.camera);
  }

  /** On the bed the way the test took it: lying keeps the layers along the arm. */
  function save(type) {
    const design = DESIGNS[kind], standing = design.beam && print.value === 'standing', side = ['hook', 'bracket', 'stand'].includes(kind);
    const lay = standing ? ([x, y, z]) => [-z, y, x] : side ? ([x, y, z]) => [x, -z, y] : (point) => point;
    const ready = parts.map(({ name, mesh }) => { const points = new Float64Array(mesh.points.length); for (let i = 0; i < points.length; i += 3) points.set(lay(mesh.points.subarray(i, i + 3)), i); return { name, mesh: { points, faces: mesh.faces }, colour: 0 }; });
    const boxes = ready.map(({ mesh }) => bounds(mesh.points)), low = [0, 1, 2].map((axis) => Math.min(...boxes.map((box) => box.low[axis]))), high = [0, 1, 2].map((axis) => Math.max(...boxes.map((box) => box.high[axis])));
    for (const { mesh } of ready) for (let i = 0; i < mesh.points.length; i += 1) mesh.points[i] += i % 3 === 2 ? -low[2] : 128 - (low[i % 3] + high[i % 3]) / 2;
    const about = Object.entries(sizes).map(([key, value]) => { const item = design.sizes.find((one) => one.key === key); return `${item.name}: ${value} ${item.unit}`.trim(); }).join(', ');
    const bytes = type === 'stl' ? stl(ready) : threeMf({ name: design.name, parts: ready, colours: [new THREE.Color(COLOURS[material.value]).convertLinearToSRGB().toArray().map((value) => value * 255)], together: !design.turns, note: `${design.name} designed in FORM. ${about}. Material: ${MATERIALS[material.value].name}.` });
    app.download(new Blob([bytes], { type: type === 'stl' ? 'model/stl' : 'model/3mf' }), `form-${design.name.toLowerCase().replaceAll(' ', '-')}.${type}`);
    const big = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
    $('.shop-note').textContent = `Saved, ${[0, 1, 2].map((axis) => mm(high[axis] - low[axis])).join(' × ')}. ${big > 180 ? 'It is longer than the bed of a small printer, so check that it fits. ' : ''}Print it solid (100 % infill) to match the test.${kind === 'bracket' || (kind === 'bridge' && sizes.web < 100) || kind === 'hook' ? ' Turn on supports in your slicer.' : ''}`;
  }

  function open() {
    app.opened?.();
    dialog.showModal();
    setStage();
    fit();
    choose(kind);
    before = performance.now();
    if (!frame) frame = requestAnimationFrame(tick);
  }
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    frame = ramp = 0;
    if (!stage) return;
    empty(stage.group); empty(stage.props);
    stage.renderer.setSize(1, 1, false);
  });
  load.addEventListener('input', () => { ramp = 0; if (DESIGNS[kind].tips) surroundings(); if (settle().state !== 'failed') broke = 0; draw(); label(); });
  material.addEventListener('change', () => { ramp = 0; rebuild(false); label(); });
  print.addEventListener('change', () => { ramp = 0; rebuild(false); label(); });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('.shop-close')) { dialog.close(); return; }
    const { kind: next, do: act } = event.target.closest('button')?.dataset || {};
    if (next) choose(next);
    if (act === '3mf' || act === 'stl') save(act);
    if (act === 'more') {
      if (ramp) ramp = 0; else if (Number(load.value)) { load.value = 0; broke = 0; settle(); } else { broke = 0; ramp = 1e-6; }
      label();
    }
  });
  const link = make('<button type="button" id="sidebarWorkshopButton" class="sidebar-nav-button"><span class="sidebar-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v14M4 9h13v3H4M17 12v3m-2.5 0h5v4h-5z"/></svg></span><span>Design, test, print</span></button>');
  document.querySelector('#sidebarCreateButton').after(link);
  const home = make('<button type="button" id="homeWorkshopButton">Design and test</button>');
  document.querySelector('.look-hello-actions')?.append(home);
  link.addEventListener('click', open);
  home.addEventListener('click', open);
  return { open };
}
