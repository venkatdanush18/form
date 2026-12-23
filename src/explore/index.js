// Walk inside a place, and a guided story with a voice and a moving camera.
import * as THREE from 'three';
import { Walk } from './walk.js';
import { titled } from '../voices/sentences.js';
import { sayTime, storyPlan } from './story-plan.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

/** teacher: subject, fly, labels. getSteps(): the steps of the open lesson or tour. */
export function installExplore(app, teacher, getSteps) {
  const stage = document.querySelector('#experience');
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/src/explore/explore.css' }));
  const walk = new Walk(app);
  const line = make('<div class="story-line hidden" role="region" aria-label="What is being said"><p class="story-title"></p><p class="story-text" aria-live="polite"></p><div class="story-track"><i></i></div></div>');
  const bar = make(`<div class="walk-bar hidden" role="group" aria-label="Walking"><p></p>
    <div class="walk-keys"><button type="button" data-go="turnLeft" aria-label="Turn left">↶</button><button type="button" data-go="forward" aria-label="Walk forward">↑</button><button type="button" data-go="back" aria-label="Walk back">↓</button><button type="button" data-go="turnRight" aria-label="Turn right">↷</button>
    <button type="button" class="walk-tell">Tell me more</button><button type="button" class="walk-leave">Leave</button></div></div>`);
  const stop = make('<div class="story-bar-bottom hidden"><button type="button" data-story-go="back">Back</button><button type="button" data-story-go="pause">Pause</button><button type="button" data-story-go="next">Next</button><button type="button" data-story-go="stop">Stop story</button></div>');
  const pins = make('<div class="walk-pins hidden"></div>');
  stage.append(pins, line, bar, stop);
  let telling = -1;

  function say(title, text, share = null) {
    line.classList.remove('hidden');
    line.querySelector('.story-title').textContent = title;
    line.querySelector('.story-text').textContent = text;
    line.querySelector('.story-track').hidden = share == null;
    if (share != null) line.querySelector('i').style.width = `${share * 100}%`;
  }
  const quiet = () => { line.classList.add('hidden'); app.stopSpeaking(); };

  // ---- Walking
  const isPlace = () => teacher.subject.place && app.components.length > 0;
  const walkButton = make(`<button class="control-button hidden" id="walkButton" type="button" title="Walk through this place at eye level">${icon('M13 4.5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0M11 8l-3 2v4m3-6 1 5-3 8m3-8 3 3v5m-3-13 2 3 3 1')}<span>Walk</span></button>`);
  const storyButton = make(`<button class="control-button" id="storyButton" type="button" title="A guided story with a voice">${icon('M5 4h14v12H9l-4 4zM10 8l4 2.5-4 2.5z')}<span>Story</span></button>`);
  document.querySelector('#insideButton').after(walkButton, storyButton);

  const told = () => (teacher.subject.tour?.steps || []).filter((step) => step.text || step.school);
  const textOf = (step) => step[teacher.level()] || step.school || step.text;
  function startWalk() {
    stopStory();
    app.closePart();
    app.closeGuide();
    app.setMotion(false);
    if (app.apart() > 0.01) app.explode(false);
    if (!walk.start()) return;
    telling = -1;
    stage.classList.add('is-walking');
    bar.classList.remove('hidden');
    walkButton.classList.add('active');
    const kind = app.info()?.assembly?.kind, inner = app.info()?.assembly?.interior;
    bar.querySelector('p').textContent = `${walk.known ? 'Eye level, 1.6 metres.' : 'The real size is not known, so the eye level is a guess.'} W A S D or the arrows to walk, drag to look, double-click a floor to go there.${inner === true || kind === 'reference-anatomy' ? '' : kind === 'artist-model' ? ' Nobody has said whether this model has a real inside, so do not trust what you see in there.' : ' The rooms inside are not modelled.'}`;
    drawPins();
    bar.querySelector('.walk-tell').hidden = !told().length;
  }
  function leaveWalk() {
    if (!walk.on) return;
    walk.stop();
    stage.classList.remove('is-walking');
    bar.classList.add('hidden');
    pins.classList.add('hidden');
    walkButton.classList.remove('active');
    quiet();
  }
  walk.leave = leaveWalk;
  walkButton.addEventListener('click', () => (walk.on ? leaveWalk() : startWalk()));
  bar.querySelector('.walk-leave').addEventListener('click', leaveWalk);
  bar.querySelector('.walk-tell').addEventListener('click', () => tell((telling + 1) % told().length));
  for (const button of bar.querySelectorAll('[data-go]')) {
    const { go } = button.dataset;
    button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); walk.held.add(go); });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(end, () => walk.held.delete(go));
  }
  function tell(index) {
    telling = index;
    const step = told()[index], text = textOf(step);
    say(step.title, text, (index + 1) / told().length);
    app.speak(titled(step.title, text));
  }
  /** One point to press on each part the source says something about. */
  function drawPins() {
    pins.replaceChildren();
    told().forEach((step, index) => {
      if (!step.parts?.length) return;
      const box = teacher.boxOf(step.parts), pin = make('<button type="button">i</button>');
      pin.title = step.title;
      pin.setAttribute('aria-label', `About the ${step.title.toLowerCase()}`);
      pin.addEventListener('click', () => tell(index));
      pin.at = box.getCenter(new THREE.Vector3());
      pins.append(pin);
    });
    pins.classList.toggle('hidden', !pins.childElementCount);
  }
  function placePins() {
    const at = new THREE.Vector3(), { clientWidth: width, clientHeight: height } = stage;
    for (const pin of pins.children) {
      at.copy(pin.at).project(app.camera);
      const seen = at.z < 1 && Math.abs(at.x) < 0.97 && Math.abs(at.y) < 0.9;
      pin.style.display = seen ? '' : 'none';
      if (seen) pin.style.transform = `translate(${(at.x + 1) / 2 * width - 14}px, ${(1 - at.y) / 2 * height - 14}px)`;
    }
  }

  // ---- Story
  let story = null, timer = 0;
  function startStory() {
    if (!app.components.length) return;
    leaveWalk();
    app.closePart();
    const steps = getSteps();
    if (!steps.length) { app.toast('There is no story for this model yet.', true); return; }
    story = { plan: storyPlan(app.info().name, teacher.subject.data, steps), at: 0, paused: false };
    if (document.querySelector('#howPanel').classList.contains('hidden')) document.querySelector('#howButton').click();
    stage.classList.add('is-story');
    stop.classList.remove('hidden');
    storyButton.classList.add('active');
    tellPart();
  }
  function tellPart() {
    clearTimeout(timer);
    const { plan, at } = story, part = plan[at];
    if (part.step != null) app.showStep(part.step); else teacher.fly(null);
    say(part.title, part.text, (at + 1) / plan.length);
    app.speak(titled(part.title, part.text));
    // When no voice can be played, there is still time to read.
    story.wait = sayTime(`${part.title}. ${part.text}`) * 1.6 + 6;
  }
  function moveOn(by) {
    if (!story) return;
    const next = story.at + by;
    if (next >= story.plan.length) { stopStory(); app.toast('That was the story. Press Check yourself to see what you remember.'); return; }
    story.at = Math.max(0, next);
    story.paused = false;
    stop.querySelector('[data-story-go=pause]').textContent = 'Pause';
    tellPart();
  }
  function stopStory() {
    if (!story) return;
    clearTimeout(timer);
    story = null;
    stage.classList.remove('is-story');
    stop.classList.add('hidden');
    storyButton.classList.remove('active');
    quiet();
  }
  storyButton.addEventListener('click', () => (story ? stopStory() : startStory()));
  stop.addEventListener('click', (event) => {
    const go = event.target.closest('button')?.dataset.storyGo;
    if (go === 'stop') stopStory();
    if (go === 'next') moveOn(1);
    if (go === 'back') moveOn(-1);
    if (go === 'pause') { story.paused = app.pauseSpeaking(); event.target.textContent = story.paused ? 'Resume' : 'Pause'; }
  });
  addEventListener('keydown', (event) => { if (event.key === 'Escape' && story) { event.stopImmediatePropagation(); stopStory(); } }, true);

  const turn = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  return {
    walking: () => walk.on,
    telling: () => !!story,
    /** The voice has finished a sentence. Returns true when the story took it. */
    voiceEnded() {
      if (!story) return false;
      if (!story.paused) { clearTimeout(timer); timer = setTimeout(() => moveOn(1), 700); }
      return true;
    },
    modelChanged(ready) { leaveWalk(); stopStory(); storyButton.disabled = !ready; walkButton.classList.add('hidden'); },
    /** What the object is has become known. */
    known() { walkButton.classList.toggle('hidden', !isPlace()); },
    leave() { leaveWalk(); stopStory(); },
    tick(delta) {
      walk.tick(delta);
      if (walk.on) placePins();
      if (!story || story.paused) return;
      // A slow turn around what is being explained, so its depth can be seen.
      if (!teacher.flying()) app.camera.position.copy(turn.copy(app.camera.position).sub(app.controls.target).applyAxisAngle(UP, delta * 0.045).add(app.controls.target));
      story.wait -= delta;
      if (story.wait < 0 && !app.talking()) moveOn(1);
    },
  };
}
