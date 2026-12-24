// The new look: a bright room with the object's name behind it, buttons in a ring on the floor around it,
// one switch for Real, Hologram and Both, a home screen, and a short guide for new people.
// It moves FORM's existing buttons and panels to new places, so everything they do stays the same.
import * as THREE from 'three';
import { Views } from './views.js';
import { lines, spoken } from './names.js';
import { ringLayout } from './ring.js';
import { Cover } from './cover.js';
import { installHome } from './home.js';
import { installGuide } from './guide.js';
import { installForge, playTitles } from './scenes.js';
import { Place, PLACES } from './place.js';
import { Buttons } from './buttons.js';
import { installLight } from './light.js';
import { play, ready, setSound, soundOn } from './score.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const RING = ['partsButton', 'explodeButton', 'insideButton', 'labelsButton', 'howButton', 'learnButton', 'motionButton', 'voiceModeButton', 'gestureButton'];
const LEFT = '.parts-drawer', RIGHT = '.how-panel, .lesson-panel, .part-panel, .gesture-hud, :is(.doubt-board, .sound-board):not([hidden])';

export function installLook(app) {
  const stage = document.querySelector('#experience'), $ = (id) => document.getElementById(id);
  document.body.classList.add('look');
  const views = new Views({ scene: app.scene, camera: app.camera, renderer: app.renderer, root: app.root, bounds: app.bounds });

  // ---- The room
  const room = make('<div class="look-room" aria-hidden="true"><div class="look-day"></div><div class="look-night"></div><div class="look-sun"></div><div class="look-dark"></div><div class="look-name"></div><svg class="look-ellipse"><ellipse/></svg></div>');
  const line = make('<div class="look-line" role="slider" tabindex="0" aria-label="Where Real ends and Hologram begins" aria-valuemin="10" aria-valuemax="90" hidden><i></i></div>');
  stage.prepend(room);
  stage.append(line, make('<div class="look-film" aria-hidden="true"></div>'));
  // Light and dark mode. FORM starts like the computer, until someone chooses.
  const nightTime = matchMedia('(prefers-color-scheme: dark)');
  let mode = nightTime.matches ? 'dark' : 'light';
  try { mode = { dark: 'dark', light: 'light' }[localStorage.getItem('form-mode')] || mode; } catch { /* private window */ }
  const modeButton = make('<button type="button" class="look-round look-mode" id="modeButton"></button>');
  function showMode() {
    document.body.classList.toggle('mode-dark', mode === 'dark');
    const next = mode === 'dark' ? 'Light mode' : 'Dark mode';
    modeButton.innerHTML = icon(mode === 'dark' ? 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8' : 'M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2');
    modeButton.title = next;
    modeButton.setAttribute('aria-label', next);
  }
  let chosen = null; // the light a person chose
  function useLight(light) {
    chosen = light.key ? light : null;
    app.chooseLight?.(chosen);
    views.cinema.grade(light.film);
    views.shade(light.shade);
    if (light.mode && light.mode !== mode) setMode(light.mode);
    else { world?.setMode(mode, chosen); app.light?.(null); }
  }
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    world?.setMode(mode, chosen);
    document.body.classList.remove('has-real'); // painted buttons until those for the new light are ready, so their words stay readable
    dressButtons();
    app.light?.(null); // the object gets its light again, from the new time of day
    showMode();
  }
  modeButton.addEventListener('click', () => { setMode(mode === 'dark' ? 'light' : 'dark'); try { localStorage.setItem('form-mode', mode); } catch { /* private window */ } });
  nightTime.addEventListener('change', () => { let chosen = null; try { chosen = localStorage.getItem('form-mode'); } catch { /* private window */ } if (!chosen) setMode(nightTime.matches ? 'dark' : 'light'); });
  showMode();
  // The place behind the object. Without it, the painted room is still there.
  let world = null;
  const buttons = new Buttons();
  const usePlace = () => !!world?.around && !document.body.classList.contains('has-space');
  const leavePlace = () => { world?.canvas.remove(); world = views.world = null; document.body.classList.remove('has-place'); app.light?.(null); };
  try {
    world = views.world = new Place(Object.keys(PLACES)[0], mode);
    room.querySelector('.look-day').append(world.canvas);
    document.body.classList.add('has-place');
    world.canvas.addEventListener('webglcontextlost', leavePlace);
    world.loaded.then(() => { setTimeout(() => { if (!open && !before) views.warm().catch(() => {}); }, 2500); return dressButtons(); }).catch(leavePlace);
  } catch { leavePlace(); }
  /** The buttons are made of the same light as the place. Without it, the painted buttons stay. */
  async function dressButtons() {
    if (!world?.around) return;
    const wanted = mode, looks = await buttons.make(wanted, world.around).catch(() => null);
    if (!looks || wanted !== mode) return;
    for (const [name, picture] of Object.entries(looks)) document.body.style.setProperty(`--real-${name}`, picture);
    document.body.classList.add('has-real');
  }
  const worldView = () => ({ ...area, centre: views.centre, floor: views.floor.position.y, size: (views.radius || 6.5) / 1.9, open: (open || views.cover.on) && views.radius > 0 });
  const giant = room.querySelector('.look-name'), ellipse = room.querySelector('ellipse');

  // ---- Top: menu, search and the switch
  const menuButton = make(`<button type="button" class="look-round" id="lookMenuButton" aria-label="Menu" title="Menu" aria-expanded="false">${icon('M4 7h16M4 12h16M4 17h16')}</button>`);
  const search = make(`<form class="look-search" id="formSearch" role="search">
    <div class="look-search-box">${icon('M10.8 4a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6m5 11.8L21 21')}<input id="formSearchInput" type="search" maxlength="90" autocomplete="off" placeholder="Name anything" aria-label="Name anything"><button type="button" class="look-search-more" id="formSearchMore" title="Add a photo or a description">Add details</button><button type="submit" class="look-go" aria-label="Create it">${icon('M5 12h14m-6-6 6 6-6 6')}</button></div>
    <div id="formSuggestions"></div></form>`);
  const toggle = make(`<div class="look-switch" id="viewSwitch" role="group" aria-label="How the object is shown">${[['real', 'Real'], ['hologram', 'Hologram'], ['both', 'Both']].map(([key, name]) => `<button type="button" data-view="${key}" aria-pressed="${key === 'real'}">${name}</button>`).join('')}</div>`);
  const topbar = document.querySelector('.topbar');
  topbar.prepend(menuButton);
  topbar.append(search);
  topbar.querySelector('.top-actions').prepend(toggle);
  topbar.querySelector('.top-actions').append(modeButton);

  // ---- Top left: who made the model, how sure FORM is, and a way to say it is wrong
  const facts = make('<div class="look-facts"><span id="formTrust"></span><span id="formWrongObject"></span></div>');
  document.querySelector('.scene-heading').append(facts);
  facts.after(...[document.querySelector('.motion-note'), document.querySelector('.dock-footer')].filter(Boolean));
  facts.querySelector('#formWrongObject').append($('anotherModelButton'));
  $('anotherModelButton').querySelector('span').textContent = 'Wrong object?';
  document.querySelector('#partPanel .part-system-label').after(make('<div id="formNamePart"></div>'));

  // ---- The ring
  const ring = make('<div class="look-ring" role="toolbar" aria-label="Tools"></div>');
  stage.append(ring);
  const canHear = !!(window.SpeechRecognition || window.webkitSpeechRecognition); // the Mac and Windows apps have no speech recognition yet
  $('voiceModeButton').hidden = !canHear;
  const discs = RING.map($).filter((button) => button && !button.hidden);
  for (const button of discs) {
    button.classList.remove('primary', 'top-button', 'guide-button');
    button.classList.add('control-button', 'look-disc');
    ring.append(button);
  }
  const hand = $('gestureButton');
  hand.querySelector('.hand-icon').outerHTML = icon('M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5v-1a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L3.8 14a1.6 1.6 0 0 1 2.6-1.8L8 14');
  // Short names, so that they fit under a round button.
  const short = { gestureButton: 'Hands', howButton: 'How it works' };
  for (const [id, name] of Object.entries(short)) $(id).querySelector('span').textContent = name;
  const extras = make('<div class="look-extras"></div>');
  stage.append(extras);
  extras.append($('explainerVideoButton'), document.querySelector('.control-more'));
  useLight(installLight(extras, icon, useLight).light);
  // Buttons that do not help yet stay out of sight. Remove a line here when its feature works.
  $('generateReferenceImageButton').hidden = true; // uses a paid image service, and FORM should cost nothing
  $('localFallbackButton').hidden = document.querySelector('.local-preview-note').hidden = true; // a rougher copy of Parts diagram
  $('xrayButton').hidden = true; // does the same as See-through under Inside; the X key still works
  $('checkHunyuanButton').hidden = true; // does the same as Check, just above it
  const video = $('explainerVideoButton').querySelector('span');
  const shorten = () => { if (video.textContent === 'Make explainer video') video.textContent = 'Make video'; };
  shorten();
  new MutationObserver(shorten).observe(video, { childList: true });

  // ---- Menu
  const sidebar = document.querySelector('.app-sidebar');
  const setMenu = (open) => { document.body.classList.toggle('menu-open', open); menuButton.setAttribute('aria-expanded', String(open)); };
  menuButton.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  sidebar.addEventListener('click', (event) => { if (event.target.closest('button')) setMenu(false); });
  document.addEventListener('pointerdown', (event) => { if (!event.target.closest('.app-sidebar, #lookMenuButton')) setMenu(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && document.body.classList.contains('menu-open')) { event.stopImmediatePropagation(); setMenu(false); menuButton.focus(); } }, true);

  // ---- Search
  const words = search.querySelector('input');
  const create = (name, build) => {
    app.newObject();
    $('projectNameInput').value = name;
    if (build) $('generateObjectButton').click(); else $('projectBriefInput').focus();
  };
  search.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = words.value.trim();
    if (!name) { words.focus(); return; }
    words.blur();
    create(name, true);
  });
  $('formSearchMore').addEventListener('click', () => create(words.value.trim(), false));

  // A build that stops says why near the end of a long window, so bring that line into view.
  const reason = $('referenceStatus');
  new MutationObserver(() => { if (reason.classList.contains('is-error')) reason.scrollIntoView({ block: 'center' }); }).observe(reason, { attributes: true, attributeFilter: ['class'], childList: true });

  // ---- The name behind the object
  let open = false;
  function writeName() {
    const name = open ? spoken($('sceneTitle').textContent, app.info()?.name) : 'FORM';
    giant.replaceChildren(...lines(name).map((text) => Object.assign(document.createElement('span'), { textContent: text })));
    $('anotherModelButton').hidden = !app.info()?.assembly || !!app.info().assembly.design; // nothing was matched for a sample or an opened file
    if (open) words.value = '';
    words.placeholder = open ? name : 'Name anything';
    fitName();
  }
  function fitName() {
    giant.style.fontSize = '100px';
    const wide = Math.max(1, ...[...giant.children].map((row) => row.offsetWidth)), rows = giant.children.length;
    const { height } = area, width = plan?.free || area.width;
    const size = Math.min(open ? 285 : 430, (width * (open ? 0.92 : 0.86)) / wide * 100, height * (rows > 1 ? 0.21 : open ? 0.34 : 0.44));
    giant.style.fontSize = `${Math.max(44, size)}px`;
  }
  new MutationObserver(writeName).observe($('sceneTitle'), { childList: true, characterData: true, subtree: true });

  // ---- Places
  let area = { width: 1, height: 1 }, plan = null, shift = { x: 0, y: 0 }, wanted = { x: 0, y: 0 }, settle = 0;
  const taken = (selector) => Math.max(0, ...[...stage.querySelectorAll(selector)].filter((node) => !node.classList.contains('hidden') && getComputedStyle(node).display !== 'none').map((node) => node.offsetWidth + 40));
  function place() {
    area = { width: stage.clientWidth || 1, height: stage.clientHeight || 1 };
    plan = ringLayout({ ...area, left: taken(LEFT), right: taken(RIGHT), count: discs.length });
    stage.classList.toggle('look-flat', plan.flat);
    ring.style.left = plan.flat && area.width >= 900 ? `${taken(LEFT)}px` : '';
    discs.forEach((button, i) => {
      const spot = plan.discs[i];
      button.style.cssText = spot ? `left:${spot.x}px;top:${spot.y}px;--disc:${spot.size}px` : '';
    });
    for (const [key, value] of Object.entries({ cx: plan.cx, cy: plan.cy, rx: plan.rx, ry: plan.ry })) ellipse.setAttribute(key, value);
    // Part names stay above the buttons at the back of the ring.
    stage.dataset.namesEnd = plan.flat ? 150 : Math.round(area.height - Math.min(...plan.discs.map((spot) => spot.y - spot.size / 2)) + 8);
    giant.style.left = `${plan.cx}px`;
    fitName();
    aim();
  }
  /** Stand the object on the ring. The person can still turn, zoom and move it from there. */
  function aim() {
    const { width, height } = area, { camera } = app;
    wanted = { x: 0, y: 0 };
    if (app.centred() || !open || !plan) return;
    const box = app.bounds();
    if (box.isEmpty()) return;
    const view = camera.view;
    camera.view = null;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const at = (x, y, z) => (1 - new THREE.Vector3(x, y, z).project(camera).y) / 2 * height;
    const centre = box.getCenter(new THREE.Vector3()), foot = at(centre.x, box.min.y, centre.z);
    const top = Math.min(at(box.min.x, box.max.y, box.min.z), at(box.max.x, box.max.y, box.min.z), at(centre.x, box.max.y, centre.z));
    const low = Math.max(...[box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => at(x, box.min.y, z))));
    const down = app.inPart() ? 0 : Math.min(plan.cy - foot, plan.cy + plan.ry * 0.5 - low);
    camera.view = view;
    camera.updateProjectionMatrix();
    wanted.x = plan.cx - width / 2;
    wanted.y = Math.min(height * 0.2, Math.max(down, Math.min(0, 104 - top), -height * 0.16));
  }
  // A new object is shown by a slow camera move, like the start of a scene. Any touch gives the camera back.
  let opening = null;
  const OPENING = 3.4, slow = matchMedia('(prefers-reduced-motion: reduce)');
  function startOpening() {
    opening = null;
    if (slow.matches) return;
    const { camera, controls } = app, away = camera.position.clone().sub(controls.target);
    opening = { time: 0, end: new THREE.Spherical().setFromVector3(away), target: controls.target.clone(), last: camera.position.clone() };
  }
  function moveOpening(delta) {
    const { camera, controls } = app;
    // Someone else moved the camera, so the scene is over.
    if (camera.position.distanceTo(opening.last) > 0.002 || controls.target.distanceTo(opening.target) > 0.002) { opening = null; return; }
    opening.time = Math.min(1, opening.time + delta / OPENING);
    const left = (1 - opening.time) ** 3, { end } = opening;
    camera.position.setFromSpherical(new THREE.Spherical(end.radius * (1 - 0.3 * left), Math.min(1.5, end.phi + 0.2 * left), end.theta - 0.75 * left)).add(controls.target);
    camera.lookAt(controls.target);
    opening.last.copy(camera.position);
    if (opening.time === 1) opening = null;
  }
  for (const kind of ['pointerdown', 'wheel', 'keydown']) stage.addEventListener(kind, () => { if (views.cover.showing) stage.style.removeProperty('--cover'); if (views.cover.held && glide) { glide.time = 1; moveGlide(0); } opening = null; glide = null; views.hurry(); }, { capture: true, passive: true });

  // When FORM points the camera somewhere new, it travels there in one smooth move.
  let glide = null;
  const lastEye = new THREE.Vector3(), lastTarget = new THREE.Vector3();
  function startGlide(seconds = 0.95) {
    const { camera, controls } = app;
    if (slow.matches || fresh || !open || camera.position.distanceTo(lastEye) < 0.01) { glide = null; return; }
    const from = new THREE.Spherical().setFromVector3(lastEye.clone().sub(lastTarget)), to = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (from.theta - to.theta > Math.PI) from.theta -= 2 * Math.PI;
    if (to.theta - from.theta > Math.PI) from.theta += 2 * Math.PI;
    glide = { time: 0, seconds, from, to, start: lastTarget.clone(), end: controls.target.clone(), eye: camera.position.clone() };
  }
  function moveGlide(delta) {
    const { camera, controls } = app;
    if (glide.last && camera.position.distanceTo(glide.last) > 0.002) { glide = null; return; }
    glide.time = Math.min(1, glide.time + delta / glide.seconds);
    const k = glide.time * glide.time * (3 - 2 * glide.time), { from, to } = glide, mix = (a, b) => a + (b - a) * k;
    controls.target.lerpVectors(glide.start, glide.end, k);
    camera.position.setFromSpherical(new THREE.Spherical(mix(from.radius, to.radius), mix(from.phi, to.phi), mix(from.theta, to.theta))).add(controls.target);
    camera.lookAt(controls.target);
    glide.last = camera.position.clone();
    if (glide.time === 1) glide = null;
  }
  /** A place is seen from a person's height, so that its horizon is in the picture. */
  function lower() {
    const { camera, controls } = app, seen = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    seen.phi = Math.max(seen.phi, world.about.phi ?? 1.43);
    camera.position.setFromSpherical(seen).add(controls.target);
    camera.lookAt(controls.target);
  }
  /** The object's name arrives like a film title. */
  function showTitle() { stage.classList.remove('is-revealed', 'is-starting'); void giant.offsetWidth; stage.classList.add('is-revealed'); }

  // While an object is made: the warehouse with its lights low, and something under a cloth.
  let before = null;
  function setCover(on, progress) {
    const { camera, controls } = app, { cover } = views;
    cover.progress = progress;
    if (on === !!before) return;
    if (on) {
      before = { eye: camera.position.clone(), target: controls.target.clone(), enabled: controls.enabled };
      opening = glide = null;
      controls.enabled = false;
      controls.target.set(0, -0.12, 0);
      camera.position.setFromSpherical(new THREE.Spherical(9.6, 1.42, 0.698)).add(controls.target);
      camera.lookAt(controls.target);
      views.ground(Cover.room());
      cover.wait();
      return;
    }
    if (!fresh && cover.phase === 'waiting') { // nothing was made, so everything goes back to how it was
      cover.end();
      controls.target.copy(before.target);
      camera.position.copy(before.eye);
      controls.enabled = before.enabled;
      if (open) views.ground(); else views.radius = 0;
      aim();
    }
    before = null;
  }

  let fresh = false, starting = false; // starting: the object is ready, and the cloth waits for the graphics chip
  function follow(delta) {
    views.plain = app.centred();
    views.calm = !app.apart() && !app.inPart() && !app.studying();
    if (fresh) settle = 1;
    if (settle > 0 && (settle -= 1) === 0 && (fresh || !before)) {
      if (!app.apart()) views.ground();
      if (fresh && usePlace()) lower();
      aim();
      if (fresh) {
        fresh = false; glide = opening = null;
        const covered = views.cover.on && !slow.matches;
        stage.style.setProperty('--cover', covered ? '2s' : '0s');
        stage.classList.toggle('is-starting', covered);
        views.reveal();
        if (covered) {
          // The camera goes on from where it stood, measured from the floor under the object.
          const unit = views.radius / 1.9 / 3.4, low = views.floor.position.y, shift = (at) => at.set(at.x * unit + views.centre.x, (at.y + 1.02) * unit + low, at.z * unit + views.centre.z);
          shift(lastEye); shift(lastTarget);
          startGlide(1.5);
          ready();
          starting = true;
        } else { startOpening(); play('reveal'); showTitle(); }
      } else startGlide();
    }
    const { held } = views.cover;
    if (starting && !held) { starting = false; if (views.cover.showing && views.cover.on) play('cover'); showTitle(); }
    if (opening) moveOpening(delta); else if (glide) moveGlide(held ? 0 : delta);
    lastEye.copy(app.camera.position);
    lastTarget.copy(app.controls.target);
    const goal = before ? { x: area.width >= 900 ? -190 : 0, y: -area.height * 0.03 } : app.centred() ? { x: 0, y: 0 } : wanted, speed = held ? 0 : Math.min(1, delta * 7);
    shift = { x: shift.x + (goal.x - shift.x) * speed, y: shift.y + (goal.y - shift.y) * speed };
    const { camera } = app, x = -shift.x, y = -shift.y, now = camera.view;
    if (!now || now.fullWidth !== area.width || now.fullHeight !== area.height || Math.abs(now.offsetX - x) > 0.05 || Math.abs(now.offsetY - y) > 0.05) camera.setViewOffset(area.width, area.height, x, y, area.width, area.height);
  }
  new ResizeObserver(place).observe(stage);
  const watch = new MutationObserver(() => requestAnimationFrame(place));
  for (const node of stage.querySelectorAll(`${LEFT}, ${RIGHT}`)) watch.observe(node, { attributes: true, attributeFilter: ['class'] });

  // ---- Real, Hologram, Both
  let shownSplit = -1;
  function drawLine(split) {
    if (split === shownSplit) return;
    shownSplit = split;
    stage.style.setProperty('--split', `${split * 100}%`);
    const between = split > 0.001 && split < 0.999;
    line.hidden = !between;
    line.classList.toggle('is-moving', views.view !== 'both');
    if (between) line.setAttribute('aria-valuenow', String(Math.round(split * 100)));
  }
  const setHalf = (value) => { views.half = Math.min(0.9, Math.max(0.1, value)); };
  line.addEventListener('pointerdown', (event) => { if (views.view === 'both') { line.setPointerCapture(event.pointerId); event.preventDefault(); } });
  line.addEventListener('pointermove', (event) => { if (line.hasPointerCapture(event.pointerId)) { const box = stage.getBoundingClientRect(); setHalf((event.clientX - box.left) / box.width); views.split = views.half; } });
  line.addEventListener('keydown', (event) => { const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key]; if (step) { event.preventDefault(); setHalf(views.half + step); } });
  toggle.addEventListener('click', (event) => { const next = event.target.closest('button')?.dataset.view; if (next) app.setView(next); });
  function setView(view) {
    views.set(view);
    stage.dataset.view = views.view;
    for (const button of toggle.children) button.setAttribute('aria-pressed', String(button.dataset.view === views.view));
  }
  setView('real');

  const home = installHome({ stage, create: (name) => { if (!app.ready?.(name)) create(name, true); }, ready: () => app.browse(), openFile: () => $('modelFileInput').click(), showGuide: () => guide.start() });
  const guide = installGuide({ stage, sample: app.sample, isOpen: () => open, isShowing: () => fresh || views.cover.showing });
  sidebar.querySelector('#aboutButton').before(make(`<button type="button" id="guideAgainButton" class="sidebar-nav-button"><span class="sidebar-nav-icon">${icon('M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18')}</span><span>Show me how</span></button>`));
  $('guideAgainButton').addEventListener('click', () => guide.start());
  $('guideAgainButton').after(make(`<button type="button" id="filmSoundButton" class="sidebar-nav-button"><span class="sidebar-nav-icon">${icon('M4 10v4h3l5 4V6l-5 4H4Zm12-1a5 5 0 0 1 0 6')}</span><span></span></button>`));
  const tell = () => { $('filmSoundButton').lastElementChild.textContent = `Film sounds: ${soundOn() ? 'on' : 'off'}`; $('filmSoundButton').setAttribute('aria-pressed', soundOn()); };
  $('filmSoundButton').addEventListener('click', () => { setSound(!soundOn()); tell(); play('reveal'); });
  tell();
  installForge(stage, setCover);
  requestAnimationFrame(() => { if (!open) playTitles(stage); });

  return {
    /** A panel on the right was opened or closed. */
    refit: () => requestAnimationFrame(place),
    setView, view: () => views.view, paint(context, width, height) { if (usePlace() && views.split > 0) world.render(app.camera, worldView(), true); views.paint(context, width, height, usePlace() ? world.canvas : null); }, home,
    /** Everything right of this part of the width is the dark room. */
    nightFrom: () => views.split,
    /** The camera was pointed somewhere new. */
    framed() { settle = 2; },
    modelChanged(ready) { open = fresh = ready; views.surfaces.living = !!app.info()?.anatomy; views.forget(); settle = 2; writeName(); $('exportStepButton').hidden = !app.info()?.assembly?.step; home.show(!ready); if (ready) guide.modelReady(); },
    /** How much the look may cost: 0 and 1 are the full film look, 2 is a light one, 3 is the lightest. */
    setQuality(level) { views.quality = level; if (world) world.quality = level; },
    /** True while the look itself moves something. */
    moving: () => fresh || settle > 0 || !!opening || !!glide || views.busy,
    /** True while a new object is being shown. Heavy work can wait for the end of it. */
    showing: () => fresh || views.cover.showing,
    render(delta) { follow(delta); views.placed = usePlace(); document.body.classList.toggle('has-place', !!world && !document.body.classList.contains('has-space')); app.light?.(views.placed ? world : null, views.cover.lit); if (world) world.lit = views.cover.lit; if (views.placed && views.split > 0) world.render(app.camera, worldView()); drawLine(views.render(delta)); },
  };
}
