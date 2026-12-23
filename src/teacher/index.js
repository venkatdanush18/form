// The teacher: explanations at three levels, a camera that goes to the parts being explained, names on
// parts, seeing inside, moving blood, and sounds that belong to the object. upgrades/index.js uses it.
import * as THREE from 'three';
import { Look, hiddenParts } from './look.js';
import { Labels } from './labels.js';
import { BloodFlow, beatPhase } from './flow.js';
import { heartSteps, isHeart } from './heart.js';
import { ANY_MACHINE, ObjectSound, soundFor } from './sound.js';
import { writtenLesson } from './lessons.js';
import { Pass, chain } from './pass.js';
import { dateQuestion } from './progress.js';
import { isGuess, isUnknown } from './names.js';
import { Subject, list, watchLine } from './subject.js';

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
  const pass = new Pass(app);
  const subject = new Subject(app);
  let startedHere = false; // the guide started the model, so it stops it again
  const isOpen = () => !panel.classList.contains('hidden');
  const heart = () => isHeart(app.components);
  let level = recall('form-level', 'school');
  if (!LEVELS.some(([key]) => key === level)) level = 'school';
  let pace = Number(recall('form-pace', '1')) === 0.75 ? 0.75 : 1;
  let lesson = null; // { state, steps, sources }
  let lessonTimer = 0;
  let base = null; // the heart lesson, once worked out
  let clock = 0;
  let flight = null;
  let home = null;
  let nearest = null; // how close the camera could go before a lesson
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
    for (const node of stage.querySelectorAll('.how-panel, .part-panel, .parts-drawer, .lesson-panel, .gesture-hud, .gesture-brightness, .app-sidebar')) {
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
  const floor = () => (stage.clientWidth < 760 && isOpen() ? stage.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 24 : Number(stage.dataset.namesEnd) || 0);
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
    if (next) setLevel(next);
  });
  function setLevel(next) {
    if (next === level) return;
    level = next;
    remember('form-level', level);
    showLevel();
    const talking = app.talking();
    app.stopSpeaking();
    app.showStep(app.guideIndex());
    if (talking) app.narrate();
  }
  const pauseButton = voiceBar.querySelector('[data-voice=pause]');
  voiceBar.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.voice === 'pause') pauseButton.textContent = app.pauseSpeaking() ? 'Resume' : 'Pause';
    if (button.dataset.voice === 'repeat') { pauseButton.textContent = 'Pause'; app.narrate(); }
    if (button.dataset.voice === 'slow') {
      pace = pace === 1 ? 0.75 : 1;
      remember('form-pace', String(pace));
      showPace();
    }
  });
  function showPace() {
    const button = voiceBar.querySelector('[data-voice=slow]');
    button.classList.toggle('active', pace !== 1);
    button.setAttribute('aria-pressed', String(pace !== 1));
    app.setVoicePace(pace);
  }
  showPace();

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
  /** Names that are only guesses stay hidden until they are asked for, and then carry a question mark. */
  function toggleLabels() {
    const guessed = app.components.filter(isGuess).length;
    if (labels.on && guessed && !labels.guesses) { labels.guesses = true; app.toast(`${guessed} guessed names shown with a question mark. They may be wrong.`); return; }
    labels.set(!labels.on);
    labels.guesses = false;
    showLabels();
    const sure = app.components.some((part) => !isGuess(part) && !isUnknown(part));
    app.toast(!labels.on ? 'Part names off. Point at a part to see its name.' : guessed ? `${sure ? 'Certain part names on' : 'No part name is certain here'}. Press Labels again to see the guesses.` : 'Main part names on');
  }
  function toggleInside() { const open = insideBar.classList.toggle('hidden'); insideButton.setAttribute('aria-expanded', String(!open)); if (!open && look.inside === 'solid') setInside('glass'); }
  showLabels();
  labelButton.addEventListener('click', toggleLabels);
  insideButton.addEventListener('click', toggleInside);
  setInside('solid', false);

  // ---- Lessons
  const V8 = [
    ['Intake', 'Air and fuel enter the cylinders as the piston moves down.', /intake manifold|piston/i], ['Compression', 'The piston moves up and compresses the mixture before ignition.', /piston/i],
    ['Power', 'Combustion pushes the piston down and turns the crankshaft.', /piston|crankshaft/i], ['Exhaust', 'The piston moves up again and pushes exhaust gas out of the cylinder.', /piston|exhaust/i],
  ];
  const v8Steps = () => V8.map(([title, text, pattern]) => ({ title, text, parts: app.components.filter((part) => pattern.test(part.name)).map((part) => part.id) }));
  const inLevel = (step) => ({ ...step, text: step[level] || step.text });
  let ownLesson; // the hand-written lesson for the open model: undefined until looked for, null when there is none
  const written = () => (ownLesson === undefined ? (ownLesson = app.components.length ? writtenLesson(app.info()?.name || '', app.components, app.info()?.assembly?.kind === 'artist-model') : undefined) : ownLesson);
  /** Written steps for the open model, or null when the simpler built-in explanation should be used. */
  function steps() {
    if (app.info()?.sample === 'standard-v8') return v8Steps();
    if (subject.touring) return subject.tour.steps.map((step) => ({ ...inLevel(step), tour: true, question: step.timeline ? (subject.dated ??= dateQuestion(subject.tour.timeline) || false) : undefined }));
    if (heart()) return (base ||= heartSteps(app.components)).map(inLevel);
    if (written()) return written().steps.map(inLevel);
    return lesson?.steps?.length ? lesson.steps.map(inLevel) : null;
  }
  const askLesson = (saved) => fetch('/api/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved, name: app.info().name.slice(0, 90), complete: !!app.info().assembly && app.info().assembly.kind === 'cad-assembly', parts: app.components.filter((part) => !isUnknown(part) && !isGuess(part)).slice(0, 60).map((part) => ({ name: part.name.slice(0, 90), role: String(part.description || '').slice(0, 300) })) }) });
  const finished = (data) => {
    const idOf = new Map(app.components.map((part) => [part.name, part.id]));
    return { ...data, state: 'done', steps: data.steps.map((step) => ({ ...step, text: step.school, parts: step.parts.map((name) => idOf.get(name)).filter(Boolean) })) };
  };
  /** The lesson that comes with a ready object. It needs no AI and no internet. */
  async function readyLesson() {
    const id = app.info()?.assembly?.lesson;
    if (!id) return null;
    const response = await fetch(`/library/${id}/lesson.json`).catch(() => null), data = response?.ok ? await response.json().catch(() => null) : null;
    return data?.steps?.length ? { ...finished(data), ready: true } : null;
  }
  /** Opens the lesson that was written for this object before, if there is one. It never starts the AI. True when it was found. */
  async function openSavedLesson() {
    if (lesson || heart() || subject.touring || written() || !app.info()?.assembly) return false;
    const model = app.components[0]?.id, name = app.info().name;
    try {
      const ready = await readyLesson();
      if (ready && !lesson && app.components[0]?.id === model) { lesson = ready; return true; }
      const response = await askLesson(true), job = response.ok ? await response.json() : null;
      if (job?.state !== 'done' || lesson || app.components[0]?.id !== model || app.info()?.name !== name) return false;
      lesson = finished(job.lesson);
      return true;
    } catch { return false; }
  }
  async function writeLesson() {
    // A failed lesson may be asked for again, for example after Ollama was started.
    if ((lesson && lesson.state !== 'failed') || heart() || subject.touring || written() || !app.info()?.assembly) return;
    const mine = lesson = { state: 'running' };
    const read = async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.detail || 'The teacher is not available.'); return data; };
    try {
      const ready = await readyLesson();
      let job = ready ? { state: 'done' } : await read(await askLesson(false));
      while (job.state === 'running' && lesson === mine) {
        await new Promise((resolve) => { lessonTimer = setTimeout(resolve, 2500); });
        job = await read(await fetch(`/api/lesson/${job.id}`, { cache: 'no-store' }));
      }
      if (lesson !== mine) return;
      if (job.state !== 'done') throw new Error(job.error || 'The lesson could not be written.');
      Object.assign(mine, ready || finished(job.lesson));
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
    if (step?.tour) { note.replaceChildren(...(subject.data.corrected ? [`You typed “${subject.data.typed}”. `] : []), 'In the words of ', link(step.source), step.guess ? '. FORM only guessed which part of the model this is, so it does not point at one.' : step.parts.length ? '. The shape of the model is not from this article.' : '.'); note.classList.remove('is-unsure'); return; }
    if (app.info()?.sample) return;
    if (step?.written && step.missing.length) {
      note.replaceChildren(`This model has no separate ${list(step.missing.map((name) => name.toLowerCase())).replace(/ and (?=[^,]*$)/, ' or ')} that FORM can point at. Read more: `, link(written().source), '. ');
      if (document.querySelector('#schematicButton')) {
        const inner = Object.assign(document.createElement('button'), { type: 'button', className: 'note-retry', textContent: 'Build the parts inside' });
        inner.addEventListener('click', () => { const { name } = app.info(); document.querySelector('#createObjectButton').click(); document.querySelector('#projectNameInput').value = name; document.querySelector('#projectBriefInput').value = ''; document.querySelector('#schematicButton').click(); });
        note.append(inner);
      }
      note.classList.remove('is-unsure');
      return;
    }
    if (step?.written) { note.replaceChildren('Written by hand for this model. Read more: ', link(written().source), '. The dots and the movement are drawings of the explanation, not a simulation.'); note.classList.remove('is-unsure'); return; }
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
    const unseen = step.missing?.length ? `FORM is not sure which part of this model is the ${list(step.missing.map((name) => name.toLowerCase()))}, so it does not point at one. ` : '';
    if (step.source && lesson.ready) note.replaceChildren(unseen, 'Checked against ', link(step.source), `: “${step.source.quote}”`);
    else if (lesson.ready) note.textContent = `${unseen}Not checked: no source was found for this step.`;
    else if (step.source) note.replaceChildren(unseen, 'Written by the local AI. Closest sentence FORM found, in ', link(step.source), `: “${step.source.quote}”`);
    else note.textContent = unseen + 'Not sure: written by the local AI, and FORM found no matching sentence in the articles it read. Check this step before relying on it.';
    note.classList.toggle('is-unsure', !step.source);
  }

  // ---- Camera
  function fly(ids) {
    const all = app.bounds();
    if (all.isEmpty()) return;
    const whole = all.getSize(new THREE.Vector3()).length();
    const box = ids?.length ? boxOf(ids) : all;
    if (box.isEmpty()) return;
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), whole * (ids?.length && !app.info()?.sample && !heart() ? 0.17 : 0.6)) * (ids?.length ? 1.25 : 1);
    const target = box.getCenter(new THREE.Vector3());
    const direction = app.camera.position.clone().sub(app.controls.target).normalize();
    // Look a little from the side the parts are on, so they are not behind the rest.
    const outward = target.clone().sub(all.getCenter(new THREE.Vector3()));
    if (outward.length() > whole * 0.08) direction.addScaledVector(outward.normalize(), 0.55).normalize();
    direction.y = THREE.MathUtils.clamp(direction.y, -0.35, 0.75);
    direction.normalize();
    // Small parts deep inside a big machine need a closer look than people can normally go.
    nearest ??= app.controls.minDistance;
    app.controls.minDistance = ids?.length ? nearest * 0.3 : nearest;
    const distance = Math.min(app.controls.maxDistance, Math.max(app.controls.minDistance, size / (2 * Math.tan(THREE.MathUtils.degToRad(app.camera.fov / 2))) * 1.35 / Math.min(1, app.camera.aspect * 0.8)));
    // Leave room for the panel, at the left or, on a phone, at the bottom.
    if (stage.clientWidth < 760) { if (isOpen()) target.y -= distance * 0.16; }
    else if (stage.clientWidth > 900 && !stage.classList.contains('is-story')) target.addScaledVector(new THREE.Vector3().crossVectors(app.camera.up, direction).normalize(), -distance * 0.1);
    flight = { from: app.camera.position.clone(), to: target.clone().addScaledVector(direction, distance), look: app.controls.target.clone(), target, at: 0 };
  }
  app.controls.addEventListener('start', () => { flight = null; });

  /** The level buttons only make sense for a step that is written at all three levels. */
  const showLevels = (step) => { levelBar.hidden = !step?.expert; };
  const extra = make('<div class="how-extra" hidden></div>');
  document.querySelector('#howStepText').after(extra);
  const storyBar = make('<div class="teach-row story-bar" role="group" aria-label="What to learn about" hidden><button type="button" data-story="works">How it works</button><button type="button" data-story="place">History and place</button></div>');
  document.querySelector('#howStepTitle').before(storyBar);
  storyBar.addEventListener('click', (event) => {
    const next = event.target.closest('button')?.dataset.story;
    if (!next || (next === 'place') === subject.story) return;
    subject.story = next === 'place';
    app.stopSpeaking();
    app.showStep(0);
  });
  const panelTitle = panel.querySelector('.how-panel-top span'), openButton = document.querySelector('#howButton span'), sideButton = document.querySelector('#sidebarGuideButton > span:last-child');
  function showKind() {
    const exploring = subject.touring;
    panelTitle.lastChild.textContent = exploring ? 'EXPLORE THIS PLACE' : 'HOW IT WORKS';
    openButton.textContent = sideButton.textContent = subject.tour && !subject.data.works ? 'Explore' : 'How it works';
    storyBar.hidden = !subject.choice;
    storyBar.querySelectorAll('button').forEach((button) => { const on = (button.dataset.story === 'place') === subject.story; button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); });
  }
  /** Facts for a place, or what to look for while something works. */
  function writeExtra(step) {
    showKind();
    const parts = app.components.filter((part) => step.parts?.includes(part.id));
    const facts = step.tour && app.guideIndex() === 0 ? subject.tour.facts : [];
    const line = step.tour || heart() || app.info()?.sample ? '' : watchLine(step.written ? parts.filter((part) => mechanism.plan().some((item) => item.id === part.id)) : parts, mechanism.plan(), pass.carries);
    extra.replaceChildren(...(facts.length ? [make('<dl></dl>')] : []), ...(line ? [Object.assign(document.createElement('p'), { textContent: line })] : []));
    for (const fact of facts) extra.firstChild.append(Object.assign(document.createElement('dt'), { textContent: fact.label }), Object.assign(document.createElement('dd'), { textContent: fact.value }));
    extra.hidden = !extra.childElementCount;
  }
  /** Wind and moving air, seen only where it is certain which way it goes. */
  function airThrough(ids) {
    const name = app.info()?.name || '', first = app.components.find((part) => part.id === ids[0]);
    const motion = first && /\b(blades?|fan|propellers?|rotor blades?)$/i.test(first.name) && mechanism.plan().find((item) => item.id === first.id && item.kind === 'spin');
    if (!motion) return null;
    const wind = /wind (turbine|mill)|windmill/i.test(name), blows = /\bfan\b|propeller|drone|helicopter/i.test(name);
    if (!wind && !blows) return null;
    const centre = boxOf([first.id]).getCenter(new THREE.Vector3()), middle = app.bounds().getCenter(new THREE.Vector3());
    // The blades are at the front, so the rest of the machine is behind them.
    const front = motion.axis === 1 ? 1 : Math.sign(centre.getComponent(motion.axis) - middle.getComponent(motion.axis)) || 1;
    return { axis: motion.axis, towards: motion.axis === 1 ? -1 : wind ? -front : front, out: !wind, what: wind ? 'wind' : 'air', colour: '#c9f1ff' };
  }
  function showPassing(step) {
    pass.clear();
    const plan = app.info()?.sample ? [] : mechanism.plan();
    if (step.tour) return;
    const none = step.dots === false;
    if (app.canMove() && !app.moving()) { startedHere = true; app.setMotion(true); }
    if (none || (!plan.length && !step.path) || app.info()?.sample) return;
    const name = new Map(app.components.map((part) => [part.id, part.name]));
    const ids = step.path || chain(app.guideSteps(), app.guideIndex(), (id) => name.get(id));
    const air = airThrough(ids);
    if (ids.length > 1 || air) pass.show(ids, boxOf, new Set(plan.filter((item) => item.kind !== 'glow').map((item) => item.id)), air, step.carry);
  }
  function guideStep(step) {
    if (!step) return;
    home ||= { position: app.camera.position.clone(), target: app.controls.target.clone() };
    if (heart()) {
      if (!app.moving()) app.setMotion(true);
      flow.show(step.flow);
      if (look.inside === 'solid' && !chosenInside) setInside('glass', false);
      look.focus = step.parts.length ? { ids: step.parts, tint: 0x000000, keep: 0.08 } : null;
      look.apply();
    } else {
      look.emphasise(step.parts || [], { keep: 0.16 });
      showPassing(step);
    }
    writeExtra(step);
    labels.focus = step.parts?.length ? step.parts : null;
    fly(step.parts);
    writeNote(step);
    pauseButton.textContent = 'Pause';
  }
  function guideClosed() {
    if (!home) return;
    labels.focus = null;
    flow.show(null);
    pass.clear();
    if (nearest != null) { app.controls.minDistance = nearest; nearest = null; }
    if (startedHere) { startedHere = false; app.setMotion(false); }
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
    motionBar.querySelector('p').textContent = subject.place && !mechanism.plan().length ? 'A place has no parts that run. Press Explore to learn about it.' : mechanism.note();
    stepButton.hidden = !(sound && rhythm() && mechanism.machine.slower > 1.05);
    stepButton.textContent = inStep ? 'Sound: in step with the picture' : 'Sound: real speed';
    stepButton.setAttribute('aria-pressed', String(inStep));
  }
  let noteAt = Infinity;
  app.noteTop = () => noteAt;
  const measureNote = () => { const box = motionBar.getBoundingClientRect(); noteAt = box.height && getComputedStyle(motionBar).visibility !== 'hidden' ? box.top - stage.getBoundingClientRect().top : Infinity; };
  stepButton.addEventListener('click', () => { inStep = !inStep; writeMotion(); });
  let anyMachine = false;
  const describe = () => {
    if (anyMachine) return ANY_MACHINE;
    const own = soundFor(mechanism.kind(), app.components.map((part) => part.name));
    if (own.key !== 'unknown') return own;
    // "Royal Enfield Classic" says nothing, but its article calls it a motorcycle.
    const said = subject.data?.description ? soundFor(subject.data.description) : own;
    return said.recipe ? { ...said, label: `${said.label}, the sound of its kind` } : own;
  };
  function startSound(context, output) { const { recipe } = describe(); if (!recipe) return null; sound = new ObjectSound(context, recipe, output); mechanism.plan(); writeMotion(); return sound; }

  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, select, dialog, [role=dialog]') || !app.components.length) return;
    if (event.key.toLowerCase() === 'n') toggleLabels();
    if (event.key.toLowerCase() === 'i') toggleInside();
  });

  return {
    look, labels, flow, steps, subject, setLevel, level: () => level, guideStep, guideClosed, showLevels, writeLesson, openSavedLesson, describe, startSound, setInside, fly, boxOf, flying: () => !!flight,
    /** The lesson as written, for quizzes and other tools. */
    lesson: () => lesson,
    boxOf, isHeart: heart, measured: () => app.measured(),
    /** The articles behind the steps that are shown now. */
    sources() {
      const list = heart() || !written() || subject.touring ? (steps() || []).map((step) => step.source) : [written().source];
      return [...new Map(list.filter((source) => source?.title).map((source) => [source.title, source])).values()];
    },
    useAnyMachine() { return anyMachine = true; },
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
    pause() { look.clear(); pass.clear(); const mesh = flow.mesh; mesh?.parent?.remove(mesh); return () => { if (mesh && flow.mesh === mesh) app.modelRoot.add(mesh); look.apply(); }; },
    modelChanged(ready, known) {
      anyMachine = false;
      clearTimeout(lessonTimer);
      flow.remove();
      flow.show(null);
      pass.clear();
      startedHere = false;
      subject.forget();
      if (ready) subject.read().then(() => { showKind(); known?.(); writeMotion(); if (isOpen()) app.showStep(0); });
      else showKind();
      look.forget();
      look.flowing = false;
      labels.forget();
      labels.guesses = false;
      if (nearest != null) { app.controls.minDistance = nearest; nearest = null; }
      lesson = base = flight = home = null;
      ownLesson = undefined;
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
      labels.score = (part) => (isGuess(part) ? -9 : 0) + (key.test(part.name) ? 1 : 0) - (/cavity|branch of|cusp|leaflet/i.test(part.name) ? 0.8 : 0) + (size.get(part.id) || 0) / largest - (look.inside === 'solid' && hidden.has(part.id) ? 1.5 : 0);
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
      pass.tick(delta);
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
