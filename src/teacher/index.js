// The teacher: explanations at three levels, a camera that goes to the parts being explained, names on
// parts, seeing inside, moving blood, and sounds that belong to the object. upgrades/index.js uses it.
import { unsure } from '../upgrades/story.js';
import * as THREE from 'three';
import { Look, hiddenParts } from './look.js';
import { Labels } from './labels.js';
import { BloodFlow, beatPhase } from './flow.js';
import { heartSteps, isHeart } from './heart.js';
import { ObjectSound, soundFor } from './sound.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const LEVELS = [['simple', 'Simple'], ['school', 'School'], ['expert', 'Expert']];
const remember = (key, value) => { try { localStorage.setItem(key, value); } catch (error) { /* the setting is optional */ } };
const recall = (key, otherwise) => { try { return localStorage.getItem(key) || otherwise; } catch (error) { return otherwise; } };

export function installTeacher(app, mechanism) {
  const stage = document.querySelector('#experience');
  const panel = document.querySelector('#howPanel');
  const look = new Look(app);
  const labels = new Labels(app, stage);
  const flow = new BloodFlow(app);
  const isOpen = () => !panel.classList.contains('hidden');
  const heart = () => isHeart(app.components);
  let level = recall('form-level', 'school');
  if (!LEVELS.some(([key]) => key === level)) level = 'school';
  let pace = 1;
  let lesson = null; // { state, steps, sources }
  let lessonTimer = 0;
  let base = null; // the heart lesson, once worked out
  let clock = 0;
  let flight = null;
  let home = null;
  let sound = null;
  let chosenInside = false;

  app.measured = () => app.components.map((part) => {
    const box = boxOf([part.id]);
    return { id: part.id, name: part.name, center: box.getCenter(new THREE.Vector3()).toArray(), size: box.getSize(new THREE.Vector3()).toArray() };
  });
  app.bounds = () => app.components.reduce((box, part) => (app.geometryById.get(part.id)?.visible ? box.union(boxOf([part.id])) : box), new THREE.Box3());
  function boxOf(ids) {
    const box = new THREE.Box3();
    for (const id of ids) app.geometryById.get(id)?.traverse((mesh) => { if (mesh.isMesh && !mesh.userData.isHologramShell && !mesh.userData.formHelper) { if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox(); mesh.updateWorldMatrix(true, false); box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)); } });
    return box;
  }
  app.screenBox = (width, height) => {
    const box = app.bounds(), corner = new THREE.Vector3(), result = { left: width, right: 0, top: height, bottom: 0 };
    if (box.isEmpty()) return { left: width / 2, right: width / 2, top: height / 2, bottom: height / 2 };
    for (let i = 0; i < 8; i += 1) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(app.camera);
      const x = (corner.x + 1) / 2 * width, y = (1 - corner.y) / 2 * height;
      result.left = Math.min(result.left, x); result.right = Math.max(result.right, x); result.top = Math.min(result.top, y); result.bottom = Math.max(result.bottom, y);
    }
    return { left: Math.max(0, result.left), right: Math.min(width, result.right), top: Math.max(0, result.top), bottom: Math.min(height, result.bottom) };
  };
  // Room taken by the panels at each side, so labels stay clear of them.
  const edge = (side) => {
    const all = stage.getBoundingClientRect();
    let taken = 14;
    if (all.width < 760) return taken;
    for (const node of stage.querySelectorAll('.how-panel, .part-panel, .parts-drawer, .lesson-panel, .gesture-hud, .app-sidebar')) {
      const box = node.getBoundingClientRect();
      if (!box.width || node.classList.contains('hidden') || getComputedStyle(node).visibility === 'hidden') continue;
      if (side === 'left' && box.left + box.width / 2 < all.left + all.width / 2) taken = Math.max(taken, box.right - all.left + 14);
      if (side === 'right' && box.left + box.width / 2 >= all.left + all.width / 2) taken = Math.max(taken, all.right - box.left + 14);
    }
    return taken;
  };
  // The object's title fills the top left corner until a panel opens.
  const heading = document.querySelector('.scene-heading');
  const headingEdge = () => (heading && getComputedStyle(heading).opacity > 0.3 ? heading.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 22 : 0);
  /** On a phone the panel covers the bottom half, so labels stop above it. */
  const floor = () => (stage.clientWidth < 760 && isOpen() ? stage.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 24 : 0);
  app.bottomEdge = () => edges[3];
  let edges = [14, 14, 0, 0], edgesAt = 0;
  app.headingEdge = () => edges[2];
  app.leftEdge = () => edges[0];
  app.rightEdge = () => edges[1];

  app.isCut = (point) => look.inside === 'cut' && look.plane.distanceToPoint(point) < 0;

  labels.seeThrough = () => look.inside === 'glass' || !!app.xray?.();

  // ---- Panel controls
  const levelBar = make(`<div class="teach-row" role="group" aria-label="How detailed the explanation is">${LEVELS.map(([key, name]) => `<button type="button" data-level="${key}">${name}</button>`).join('')}</div>`);
  const voiceBar = make('<div class="teach-row" role="group" aria-label="Voice controls"><button type="button" data-voice="pause">Pause</button><button type="button" data-voice="repeat">Repeat</button><button type="button" data-voice="slow" aria-pressed="false">Slower</button></div>');
  document.querySelector('#howStepTitle').before(levelBar);
  document.querySelector('#howPanel .how-actions').after(voiceBar);
  const showLevel = () => levelBar.querySelectorAll('button').forEach((button) => { const on = button.dataset.level === level; button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); });
  showLevel();
  levelBar.addEventListener('click', (event) => {
    const next = event.target.closest('button')?.dataset.level;
    if (!next || next === level) return;
    level = next;
    remember('form-level', level);
    showLevel();
    const talking = app.talking();
    app.stopSpeaking();
    app.showStep(app.guideIndex());
    if (talking) app.narrate();
  });
  const pauseButton = voiceBar.querySelector('[data-voice=pause]');
  voiceBar.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.voice === 'pause') pauseButton.textContent = app.pauseSpeaking() ? 'Resume' : 'Pause';
    if (button.dataset.voice === 'repeat') { pauseButton.textContent = 'Pause'; app.narrate(); }
    if (button.dataset.voice === 'slow') {
      pace = pace === 1 ? 0.75 : 1;
      button.classList.toggle('active', pace !== 1);
      button.setAttribute('aria-pressed', String(pace !== 1));
      app.setVoicePace(pace);
    }
  });

  // ---- See inside
  const insideBar = make(`<div class="inside-bar hidden" role="group" aria-label="See inside">
    <button type="button" data-inside="solid">Solid</button><button type="button" data-inside="glass">See-through</button><button type="button" data-inside="cut">Cut open</button>
    <label hidden><span>Depth</span><input type="range" min="2" max="98" value="50" aria-label="Where to cut"></label><button type="button" data-turn hidden>Turn cut</button></div>`);
  stage.append(insideBar);
  function setInside(mode, chosen = true) {
    chosenInside = chosen;
    look.setInside(mode);
    flow.planes = mode === 'cut' ? [look.plane] : null;
    insideBar.querySelectorAll('[data-inside]').forEach((button) => { const on = button.dataset.inside === mode; button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); });
    insideBar.querySelector('label').hidden = insideBar.querySelector('[data-turn]').hidden = mode !== 'cut';
    insideButton.classList.toggle('active', mode !== 'solid');
  }
  insideBar.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.inside) setInside(button.dataset.inside);
    else if (button) look.turnCut();
  });
  const depth = insideBar.querySelector('input');
  depth.addEventListener('input', () => look.setCut(depth.value / 100));

  const labelButton = make(`<button class="control-button" id="labelsButton" type="button" title="Show or hide part names (N)">${icon('M4 5h10l6 7-6 7H4zM8.5 12h.01')}<span>Labels</span></button>`);
  const insideButton = make(`<button class="control-button" id="insideButton" type="button" title="See inside (I)" aria-expanded="false">${icon('M12 3a9 9 0 1 0 0 18zM12 3v18M12 3a9 9 0 0 1 0 18')}<span>Inside</span></button>`);
  document.querySelector('#explodeButton').after(labelButton, insideButton);
  const showLabels = () => { labelButton.classList.toggle('active', labels.on); labelButton.setAttribute('aria-pressed', String(labels.on)); };
  function toggleLabels() { labels.set(!labels.on); showLabels(); app.toast(labels.on ? 'Part names on' : 'Part names off'); }
  function toggleInside() { const open = insideBar.classList.toggle('hidden'); insideButton.setAttribute('aria-expanded', String(!open)); if (!open && look.inside === 'solid') setInside('glass'); }
  showLabels();
  labelButton.addEventListener('click', toggleLabels);
  insideButton.addEventListener('click', toggleInside);
  setInside('solid', false);

  // ---- Lessons
  const inLevel = (step) => ({ ...step, text: step[level] || step.text });
  /** Written steps for the open model, or null when the simpler built-in explanation should be used. */
  function steps() {
    if (heart()) return (base ||= heartSteps(app.components)).map(inLevel);
    return lesson?.steps?.length ? lesson.steps.map(inLevel) : null;
  }
  async function writeLesson() {
    // A failed lesson may be asked for again, for example after Ollama was started.
    if ((lesson && lesson.state !== 'failed') || heart() || !app.info()?.assembly || app.components.length < 3) return;
    const mine = lesson = { state: 'running' };
    const read = async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.detail || 'The teacher is not available.'); return data; };
    try {
      let job = await read(await fetch('/api/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: app.info().name.slice(0, 90), parts: app.components.filter((part) => !/^Unidentified part\b/.test(part.name)).slice(0, 60).map((part) => ({ name: part.name.slice(0, 90), role: String(part.description || '').slice(0, 300) })) }) }));
      while (job.state === 'running' && lesson === mine) {
        await new Promise((resolve) => { lessonTimer = setTimeout(resolve, 2500); });
        job = await read(await fetch(`/api/lesson/${job.id}`, { cache: 'no-store' }));
      }
      if (lesson !== mine) return;
      if (job.state !== 'done') throw new Error(job.error || 'The lesson could not be written.');
      const idOf = new Map(app.components.filter((part) => !unsure(part)).map((part) => [part.name, part.id]));
      Object.assign(mine, job.lesson, { state: 'done', steps: job.lesson.steps.map((step) => ({ ...step, text: step.school, parts: step.parts.map((name) => idOf.get(name)).filter(Boolean) })) });
    } catch (error) {
      if (lesson !== mine) return;
      mine.state = 'failed';
      mine.error = error.message;
    }
    if (!isOpen()) return;
    if (mine.state === 'done') { if (!app.talking()) app.showStep(0); } else writeNote(app.guideSteps()[app.guideIndex()]);
  }

  const note = document.querySelector('#howNote');
  function writeNote(step) {
    const link = (source) => Object.assign(document.createElement('a'), { href: source.url, textContent: source.title, target: '_blank', rel: 'noreferrer' });
    if (heart()) { note.replaceChildren('Checked against: ', link(step.source), '. The shapes are real anatomy. The movement of blood is a teaching animation, not a simulation, and not medical advice.'); return; }
    if (!lesson?.steps?.length) {
      note.textContent = lesson?.state === 'running' ? 'Writing a fuller lesson from public articles. This takes a minute or two on this computer. Until then, this order is worked out from part names.'
        : `The order and movement are worked out from part names and shapes, so check them.${lesson?.state === 'failed' ? ' A fuller lesson could not be written. ' : ''}`;
      if (lesson?.state === 'failed') {
        const again = Object.assign(document.createElement('button'), { type: 'button', className: 'note-retry', textContent: 'Try again' });
        again.addEventListener('click', () => { writeLesson(); writeNote(step); });
        note.append(again);
      }
      return;
    }
    if (step.source) note.replaceChildren('Written by the local AI. Closest sentence FORM found, in ', link(step.source), `: “${step.source.quote}”`);
    else note.textContent = 'Not sure: written by the local AI, and FORM found no matching sentence in the articles it read. Check this step before relying on it.';
    note.classList.toggle('is-unsure', !step.source);
  }

  // ---- Camera
  function fly(ids) {
    const all = app.bounds();
    if (all.isEmpty()) return;
    const whole = all.getSize(new THREE.Vector3()).length();
    const box = ids?.length ? boxOf(ids) : all;
    if (box.isEmpty()) return;
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), whole * 0.6);
    const target = box.getCenter(new THREE.Vector3());
    const direction = app.camera.position.clone().sub(app.controls.target).normalize();
    // Look a little from the side the parts are on, so they are not behind the rest.
    const outward = target.clone().sub(all.getCenter(new THREE.Vector3()));
    if (outward.length() > whole * 0.08) direction.addScaledVector(outward.normalize(), 0.55).normalize();
    direction.y = THREE.MathUtils.clamp(direction.y, -0.35, 0.75);
    direction.normalize();
    const distance = Math.min(app.controls.maxDistance, Math.max(app.controls.minDistance, size / (2 * Math.tan(THREE.MathUtils.degToRad(app.camera.fov / 2))) * 1.35 / Math.min(1, app.camera.aspect * 0.8)));
    // Leave room for the panel, at the left or, on a phone, at the bottom.
    if (stage.clientWidth < 760) { if (isOpen()) target.y -= distance * 0.16; }
    else if (stage.clientWidth > 900) target.addScaledVector(new THREE.Vector3().crossVectors(app.camera.up, direction).normalize(), -distance * 0.1);
    flight = { from: app.camera.position.clone(), to: target.clone().addScaledVector(direction, distance), look: app.controls.target.clone(), target, at: 0 };
  }
  app.controls.addEventListener('start', () => { flight = null; });

  /** The level buttons only make sense for a step that is written at all three levels. */
  const showLevels = (step) => { levelBar.hidden = !step?.expert; };
  function guideStep(step) {
    if (!step) return;
    home ||= { position: app.camera.position.clone(), target: app.controls.target.clone() };
    if (heart()) {
      if (!app.moving()) app.setMotion(true);
      flow.show(step.flow);
      if (look.inside === 'solid' && !chosenInside) setInside('glass', false);
      look.focus = step.parts.length ? { ids: step.parts, tint: 0x000000, keep: 0.08 } : null;
      look.apply();
    } else look.emphasise(step.parts || [], { keep: 0.16 });
    labels.focus = step.parts?.length ? step.parts : null;
    fly(step.parts);
    writeNote(step);
    pauseButton.textContent = 'Pause';
  }
  function guideClosed() {
    if (!home) return;
    labels.focus = null;
    flow.show(null);
    if (!chosenInside && !app.moving()) setInside('solid', false);
    flight = { from: app.camera.position.clone(), to: home.position, look: app.controls.target.clone(), target: home.target, at: 0 };
    home = null;
  }

  // ---- Sound
  let inStep = false;
  /** Sounds in one turn of the main part, or in one second for a clock. */
  function rhythm() {
    const { machine, pistons } = mechanism;
    if (machine.clock) return mechanism.motions?.some((motion) => motion.period === 2) ? 1 : 2;
    return machine.engine ? (pistons || machine.engine) / 2 : machine.per || 0; // a four-stroke cylinder fires every second turn
  }
  const motionBar = document.createElement('div');
  motionBar.className = 'motion-note hidden';
  motionBar.innerHTML = '<p role="status"></p><button type="button" hidden></button>';
  document.querySelector('#experience').append(motionBar);
  const stepButton = motionBar.querySelector('button');
  function writeMotion() {
    const on = app.moving() && !!app.info() && app.info().sample !== 'standard-v8';
    motionBar.classList.toggle('hidden', !on);
    if (!on) return;
    motionBar.querySelector('p').textContent = mechanism.note();
    stepButton.hidden = !(sound && rhythm() && mechanism.machine.slower > 1.05);
    stepButton.textContent = inStep ? 'Sound: in step with the picture' : 'Sound: real speed';
    stepButton.setAttribute('aria-pressed', String(inStep));
  }
  let noteAt = Infinity;
  app.noteTop = () => noteAt;
  const measureNote = () => { const box = motionBar.getBoundingClientRect(); noteAt = box.height && getComputedStyle(motionBar).visibility !== 'hidden' ? box.top - stage.getBoundingClientRect().top : Infinity; };
  stepButton.addEventListener('click', () => { inStep = !inStep; writeMotion(); });
  const describe = () => soundFor(app.info()?.name || '', app.components.map((part) => part.name));
  function startSound(context, output) { const { recipe } = describe(); if (!recipe) return null; sound = new ObjectSound(context, recipe, output); mechanism.plan(); writeMotion(); return sound; }

  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, select, dialog, [role=dialog]') || !app.components.length) return;
    if (event.key.toLowerCase() === 'n') toggleLabels();
    if (event.key.toLowerCase() === 'i') toggleInside();
  });

  return {
    look, labels, flow, steps, guideStep, guideClosed, showLevels, writeLesson, describe, startSound, setInside, fly,
    /** The lesson as written, for quizzes and other tools. */
    lesson: () => lesson,
    dropSound() { sound = null; writeMotion(); },
    motionChanged: () => writeMotion(),
    beforeMotion(on) {
      if (!heart()) return;
      if (on && !flow.mesh) flow.build();
      look.flowing = on && !!flow.mesh;
      if (on && look.inside === 'solid' && !chosenInside) setInside('glass', false);
      if (!on && !isOpen() && !chosenInside) setInside('solid', false);
    },
    /** Take away everything that is not part of the model, for saving and exporting. */
    pause() { look.clear(); const mesh = flow.mesh; mesh?.parent?.remove(mesh); return () => { if (mesh && flow.mesh === mesh) app.modelRoot.add(mesh); look.apply(); }; },
    modelChanged(ready) {
      clearTimeout(lessonTimer);
      flow.remove();
      flow.show(null);
      look.forget();
      look.flowing = false;
      labels.forget();
      lesson = base = flight = home = null;
      note.classList.remove('is-unsure');
      setInside('solid', false);
      depth.value = 50;
      insideBar.classList.add('hidden');
      insideButton.setAttribute('aria-expanded', 'false');
      labelButton.disabled = insideButton.disabled = !ready;
      const shells = ready ? app.measured() : [];
      const size = new Map(shells.map((part) => [part.id, Math.hypot(...part.size)]));
      const largest = Math.max(1e-6, ...size.values());
      const hidden = hiddenParts(shells);
      // Which names to show when they do not all fit: the parts a lesson is about, then the biggest.
      const key = /atrium|ventricle|aorta|vena cava|pulmonary (trunk|artery|vein)|tricuspid|mitral/i;
      labels.score = (part) => (key.test(part.name) ? 1 : 0) - (/cavity|branch of|cusp|leaflet/i.test(part.name) ? 0.8 : 0) + (size.get(part.id) || 0) / largest - (look.inside === 'solid' && hidden.has(part.id) ? 1.5 : 0);
    },
    /** A click on the part that was cut away should reach the part behind it. */
    cutAway: app.isCut,
    tick(delta, speed) {
      clock += delta * speed;
      const time = mechanism.rigs ? mechanism.time : clock;
      const { machine } = mechanism;
      if (flow.mesh) { flow.mesh.visible = app.moving() && app.apart() < 0.02 && !app.inPart(); if (flow.mesh.visible) flow.tick(delta * speed, time); }
      // Strokes, blades and ticks are heard as they happen on screen. When the picture is slowed down so it
      // can be seen, the sound stays at its real speed unless the person asks for both in step.
      const per = rhythm();
      const ticking = machine.clock;
      const locked = !!per && (ticking || inStep || machine.slower <= 1.05);
      sound?.tick(speed, beatPhase(time), time, app.talking(), {
        count: ticking ? time * per : mechanism.turns * per, rate: ticking ? per : machine.real * per, locked,
        slowed: inStep && machine.slower > 1.05, level: mechanism.rigs?.length ? mechanism.level : mechanism.motions?.length ? 0 : 1,
      });
      if (flight) {
        flight.at = Math.min(1, flight.at + delta / 1.1);
        const eased = flight.at * flight.at * (3 - 2 * flight.at);
        app.camera.position.lerpVectors(flight.from, flight.to, eased);
        app.controls.target.lerpVectors(flight.look, flight.target, eased);
        if (flight.at === 1) flight = null;
      }
      if (performance.now() - edgesAt > 300) { edgesAt = performance.now(); edges = [edge('left'), edge('right'), headingEdge(), floor()]; measureNote(); }
      labels.tick(app.testing?.());
    },
  };
}
