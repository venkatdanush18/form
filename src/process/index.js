// Things that happen, such as photosynthesis: what goes where, one step at a time, with the voice.
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { titled } from '../voices/sentences.js';
import { buildLook, loadOrgans } from './looks.js';
import { arrange, colourOf } from './places.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const COUNT = 34, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** app: speak, quiet, pauseSpeaking, opened, environment. */
export function installProcess(app) {
  document.head.append(make('<link rel="stylesheet" href="/src/process/process.css">'));
  const dialog = make(`<dialog class="flow-dialog" aria-labelledby="flowTitle"><canvas aria-label="The process in 3D. Drag to look around."></canvas><div class="flow-names" aria-hidden="true"></div>
    <header><small>HOW IT HAPPENS</small><h2 id="flowTitle"></h2></header><button type="button" class="flow-close" aria-label="Close">×</button>
    <section class="flow-words" tabindex="-1"><div class="flow-dots" role="group" aria-label="Steps"></div><h3></h3><p class="flow-text" aria-live="polite"></p><p class="flow-key"><i></i><span></span></p><p class="flow-quote"></p>
    <div class="flow-keys"><button type="button" data-do="back">Back</button><button type="button" class="is-main" data-do="play">Play all</button><button type="button" data-do="next">Next</button></div><small class="flow-source"></small></section></dialog>`);
  document.body.append(dialog);
  const $ = (query) => dialog.querySelector(query), canvas = $('canvas'), names = $('.flow-names');
  let stage = null, told = null, places = [], at = 0, playing = false, paused = false, frame = 0, before = 0, time = 0, path = null, flight = null, timer = 0;

  function setStage() {
    if (stage) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80), group = new THREE.Group(), controls = new OrbitControls(camera, canvas);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene.background = new THREE.Color(0x081b44);
    scene.fog = new THREE.Fog(0x081b44, 24, 60);
    scene.environment = app.environment();
    scene.environmentIntensity = 0.45;
    const sun = new THREE.DirectionalLight(0xfff2dc, 2.6), back = new THREE.DirectionalLight(0x6fa8ff, 1.6);
    sun.position.set(5, 9, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7 });
    back.position.set(-6, 3, -8);
    // Far specks give the empty space some depth when the camera moves.
    const specks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 1500 }, () => (Math.random() - 0.5) * 60), 3)), new THREE.PointsMaterial({ color: 0x8fb8ff, size: 0.05, transparent: true, opacity: 0.55 }));
    const flow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 18, 14), new THREE.MeshStandardMaterial({ roughness: 0.25, emissiveIntensity: 0.55 }), COUNT);
    flow.frustumCulled = false;
    scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x16325f, 1.1), sun, back, specks, group, flow);
    Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 4, maxDistance: 32 });
    controls.addEventListener('start', () => { flight = null; });
    stage = { renderer, scene, camera, group, flow, controls };
    new ResizeObserver(fit).observe(dialog);
  }
  function fit() {
    const { clientWidth: w, clientHeight: h } = dialog;
    if (!stage || !w || !h) return;
    stage.renderer.setSize(w, h, false);
    stage.camera.aspect = w / h;
    // The words cover the lower part, so the scene stands in the middle of what is left.
    stage.camera.setViewOffset(w, h, 0, Math.round(($('.flow-words').offsetHeight - 60) / 2), w, h);
    stage.camera.updateProjectionMatrix();
  }
  function clear() {
    stage.group.traverse((object) => { object.geometry?.dispose(); if (object.material) { object.material.map?.dispose(); object.material.dispose(); } });
    stage.group.clear();
    names.replaceChildren();
  }
  function setPlaces(organs) {
    clear();
    places = arrange(told.steps, told.line).map((place) => {
      const group = buildLook(place, organs), label = Object.assign(document.createElement('span'), { textContent: place.name });
      group.position.set(place.x, place.y, 0);
      group.userData.size = group.scale.clone();
      stage.group.add(group);
      names.append(label);
      return { ...place, group, label, at: group.position.clone(), strong: 1 };
    });
  }
  const find = (name) => places.find((place) => place.name.toLowerCase() === (name || '').toLowerCase());
  function look(points, near) {
    const box = new THREE.Box3().setFromPoints(points), middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    fit();
    const free = Math.max(0.3, 1 - ($('.flow-words').offsetHeight + 90) / dialog.clientHeight);
    const far = Math.max((size.x + near) / stage.camera.aspect, (size.y + near) / free) / (2 * Math.tan(THREE.MathUtils.degToRad(18)));
    const eye = middle.clone().add(new THREE.Vector3(0.18, 0.16, 1).normalize().multiplyScalar(Math.min(30, far)));
    if (still()) { stage.camera.position.copy(eye); stage.controls.target.copy(middle); flight = null; return; }
    flight = { from: stage.camera.position.clone(), look: stage.controls.target.clone(), eye, middle, time: 0 };
  }

  function show(index, aloud = playing) {
    clearTimeout(timer);
    at = Math.max(0, Math.min(told.steps.length - 1, index));
    const step = told.steps[at], from = find(step.from), to = find(step.to), colour = colourOf(step.moves || step.from);
    $('h3').textContent = `${at + 1}. ${step.title}`;
    $('.flow-text').textContent = step.text;
    $('.flow-quote').hidden = !step.source;
    $('.flow-quote').textContent = step.source ? `Backed up by: “${step.source.quote}”` : '';
    $('.flow-key').hidden = !step.moves;
    $('.flow-key i').style.background = `#${colour.toString(16).padStart(6, '0')}`;
    $('.flow-key span').textContent = to ? `${step.moves}: from ${step.from} to ${step.to}` : step.moves;
    [...$('.flow-dots').children].forEach((dot, i) => dot.setAttribute('aria-current', i === at ? 'step' : 'false'));
    $('[data-do=back]').disabled = at === 0;
    $('[data-do=next]').disabled = at === told.steps.length - 1;
    for (const place of places) place.wanted = place === from || place === to ? 1.12 : 0.8;
    for (const place of places) place.label.classList.toggle('is-on', place === from || place === to);
    if (to) {
      const middle = from.at.clone().add(to.at).multiplyScalar(0.5);
      middle.z += 1.1;
      middle.y += Math.abs(from.at.x - to.at.x) * 0.16;
      path = new THREE.QuadraticBezierCurve3(from.at, middle, to.at);
    } else path = { getPoint: (share, target) => target.set(Math.cos(share * 6.283) * 1.35, Math.sin(share * 18.85) * 0.22, Math.sin(share * 6.283) * 1.35).add(from.at) };
    stage.flow.material.color.set(colour);
    stage.flow.material.emissive.set(colour);
    look([from.at, (to || from).at], to ? 3.4 : 4.4);
    if (aloud) app.speak(titled(step.title, step.text)); else app.quiet();
  }
  function setPlaying(on) { playing = on; paused = false; $('[data-do=play]').textContent = on ? 'Pause' : 'Play all'; }

  const spot = new THREE.Vector3(), mark = new THREE.Matrix4(), turn = new THREE.Quaternion(), grow = new THREE.Vector3();
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const delta = Math.min(0.05, (now - before) / 1000 || 0);
    before = now;
    if (!paused) time += delta * (still() ? 0.35 : 1);
    for (const place of places) {
      place.strong += (place.wanted - place.strong) * Math.min(1, delta * 5);
      place.group.scale.copy(place.group.userData.size).multiplyScalar(place.strong);
      place.group.position.y = place.at.y + (still() ? 0 : Math.sin(time * 0.9 + place.x) * 0.05);
      place.group.userData.tick?.(time);
    }
    for (let i = 0; i < COUNT; i += 1) {
      const share = (time * 0.17 + i / COUNT) % 1, side = i * 2.39996, wide = 0.15 * Math.sin(share * Math.PI) + 0.02;
      path.getPoint(share, spot);
      spot.x += Math.cos(side) * wide; spot.y += Math.sin(side) * wide; spot.z += Math.sin(side * 1.7) * wide;
      grow.setScalar(Math.min(1, share * 7, (1 - share) * 7) * (0.8 + (i % 4) * 0.14));
      stage.flow.setMatrixAt(i, mark.compose(spot, turn, grow));
    }
    stage.flow.instanceMatrix.needsUpdate = true;
    if (flight) {
      flight.time = Math.min(1, flight.time + delta / 1.5);
      const ease = flight.time * flight.time * (3 - 2 * flight.time);
      stage.camera.position.lerpVectors(flight.from, flight.eye, ease);
      stage.controls.target.lerpVectors(flight.look, flight.middle, ease);
      if (flight.time === 1) flight = null;
    }
    stage.controls.update();
    stage.renderer.render(stage.scene, stage.camera);
    const { clientWidth: w, clientHeight: h } = dialog;
    for (const place of places) {
      spot.copy(place.at); spot.y -= 1.3; spot.project(stage.camera);
      place.label.style.transform = `translate(-50%, 0) translate(${(spot.x + 1) / 2 * w}px, ${(1 - spot.y) / 2 * h}px)`;
      place.label.hidden = spot.z > 1;
    }
  }

  function next() { if (at < told.steps.length - 1) show(at + 1); else { setPlaying(false); app.quiet(); } }
  dialog.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('.flow-close')) dialog.close();
    if (button.dataset.step) show(Number(button.dataset.step));
    if (button.dataset.do === 'back') show(at - 1);
    if (button.dataset.do === 'next') show(at + 1);
    if (button.dataset.do === 'play') {
      if (!playing) { setPlaying(true); show(at === told.steps.length - 1 ? 0 : at, true); return; }
      paused = app.pauseSpeaking();
      if (!paused && !app.talking()) { setPlaying(false); app.quiet(); return; }
      button.textContent = paused ? 'Go on' : 'Pause';
    }
  });
  dialog.addEventListener('keydown', (event) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (step && told) { event.preventDefault(); show(at + step); } });
  dialog.addEventListener('close', () => { cancelAnimationFrame(frame); clearTimeout(timer); setPlaying(false); app.quiet(); clear(); places = []; told = null; });

  return {
    isOpen: () => dialog.open,
    /** Reads the process and opens it. Throws words for the person when it cannot be told. */
    async open(name) {
      const response = await fetch(`/api/process?name=${encodeURIComponent(name.slice(0, 90))}`), data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not read about this just now.');
      told = data;
      places = arrange(data.steps, data.line);
      app.opened();
      setStage();
      $('h2').textContent = data.name;
      $('.flow-dots').replaceChildren(...data.steps.map((step, i) => { const dot = Object.assign(document.createElement('button'), { type: 'button', title: step.title }); dot.dataset.step = i; dot.setAttribute('aria-label', `Step ${i + 1}: ${step.title}`); return dot; }));
      const source = $('.flow-source'), link = Object.assign(document.createElement('a'), { href: data.source.url, target: '_blank', rel: 'noopener', textContent: data.source.title });
      source.replaceChildren(data.checked ? 'Read more: ' : 'Written by the local AI from ', link, data.checked ? ' (Wikipedia). The picture shows what goes where. It is not to scale.' : ' (Wikipedia, CC BY-SA 4.0). It can make mistakes, so read the sentence under each step. The shapes are symbols, not to scale.');
      if (places.some((place) => place.organ)) source.append(' Organs: BodyParts3D, © The Database Center for Life Science, CC BY 4.0, simplified.');
      setPlaces(places.some((place) => place.organ) ? await loadOrgans() : null);
      dialog.showModal();
      $('.flow-words').focus();
      fit();
      stage.camera.position.set(0, 1.5, 17);
      stage.controls.target.set(0, 0, 0);
      before = performance.now();
      show(0, false);
      frame = requestAnimationFrame(tick);
    },
    /** The voice has finished a step. True when this screen took it. */
    voiceEnded() { if (!dialog.open) return false; if (playing && !paused) timer = setTimeout(next, 700); return true; },
  };
}
