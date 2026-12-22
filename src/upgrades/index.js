// Lessons, quizzes, working animations, STEP import and sharing. main.js calls the hooks returned
// by install(); everything else, including the panels, lives in this folder.
import * as THREE from 'three';
import { Mechanism } from './mechanisms.js';
import { buildQuiz, buildStory, lessonParts, firstSentences } from './story.js';
import { isStepFile, openStepFile } from './step-file.js';
import { qrSvg, shareableFile, shareOnNetwork, stopSharing } from './share.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };

export function install(app) {
  const stage = document.querySelector('#experience');
  const mechanism = new Mechanism(app);
  let story = null;
  let focus = null; // { ids, tint }
  let playing = false; // the narrated walk-through is running
  let playTimer = 0;
  let lesson = null;
  let quiz = null;
  let sharing = '';

  // ---- Emphasis: fade everything except the parts being talked about.
  const plain = new Map();
  const ghosts = new Map();
  function clearFocus() {
    for (const [mesh, material] of plain) mesh.material = material;
    plain.clear();
    for (const material of ghosts.values()) material.dispose();
    ghosts.clear();
  }
  function applyFocus() {
    clearFocus();
    if (!focus?.ids.length) return;
    const wanted = new Set(focus.ids);
    const variant = (material, bright) => {
      const key = `${material.uuid}${bright}`;
      if (!ghosts.has(key)) {
        const next = material.clone();
        if (bright) { if (next.emissive) { next.emissive.setHex(focus.tint); next.emissiveIntensity = 0.35; } }
        else { next.transparent = true; next.opacity = (material.opacity ?? 1) * 0.12; next.depthWrite = false; }
        ghosts.set(key, next);
      }
      return ghosts.get(key);
    };
    for (const part of app.components) app.geometryById.get(part.id)?.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.isHologramShell) return;
      plain.set(mesh, mesh.material);
      const bright = wanted.has(part.id);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((item) => variant(item, bright)) : variant(mesh.material, bright);
    });
  }
  function emphasise(ids = [], tint = 0x1f6f9c) { focus = ids.length ? { ids, tint } : null; applyFocus(); }
  function setMoving(on) {
    clearFocus();
    if (on) mechanism.start(); else mechanism.rest();
    applyFocus();
  }
  /** Put the untouched model back for a moment, for saving and exporting. */
  function pause() {
    const moving = !!mechanism.rigs;
    clearFocus();
    mechanism.rest();
    return () => { if (moving) mechanism.start(); applyFocus(); };
  }

  // ---- "How it works"
  const isSpecial = () => { const info = app.info(); return !!(info?.sample === 'standard-v8' || info?.anatomy === 'human-heart'); };
  function getStory() {
    if (story) return story;
    if (isSpecial() || !app.components.length || (!app.info()?.assembly && app.info()?.generator !== 'source-assembly')) return story = [];
    return story = buildStory(app.info().name, app.components, mechanism.plan(), app.info().assembly?.kind === 'reference-anatomy');
  }
  const playButton = make('<button type="button" class="listen-button play-story-button"><span>Play all</span></button>');
  document.querySelector('#howPanel .how-actions').after(playButton);
  function setPlaying(on) {
    clearTimeout(playTimer);
    playing = on;
    playButton.querySelector('span').textContent = on ? 'Stop' : 'Play all';
    if (!on) app.stopSpeaking();
  }
  function narrate() {
    const step = app.guideSteps()[app.guideIndex()];
    if (playing && step) app.speak(`${step.title}. ${step.text}`);
  }
  playButton.addEventListener('click', () => {
    if (playing) { setPlaying(false); return; }
    setPlaying(true);
    if (!app.moving()) app.setMotion(true);
    app.showStep(0);
    narrate();
  });
  function guideStep(step) {
    playButton.hidden = app.guideSteps().length < 2;
    if (!getStory().length) return;
    document.querySelector('#howNote').textContent = app.info()?.assembly?.kind === 'reference-anatomy'
      ? 'Real anatomy shapes. The movement is a simple teaching animation, not a simulation.'
      : 'The order and movement are worked out from part names and shapes. They are illustrative, not a simulation.';
    emphasise(step?.parts || []);
  }
  function guideClosed() { if (playing) setPlaying(false); if (!lesson && !quiz) emphasise(); }
  function voiceEnded() {
    if (!playing) return;
    clearTimeout(playTimer);
    playTimer = setTimeout(() => {
      if (!playing) return;
      if (app.guideIndex() + 1 >= app.guideSteps().length) { setPlaying(false); emphasise(); return; }
      app.showStep(app.guideIndex() + 1);
      narrate();
    }, 500);
  }

  // ---- Lessons and quizzes
  const panel = make(`<aside class="lesson-panel hidden" id="lessonPanel" aria-label="Lesson">
    <div class="how-panel-top"><span id="lessonKicker">LESSON</span><button type="button" id="closeLesson" aria-label="Close lesson">×</button></div>
    <div class="how-progress"><span id="lessonCount"></span><div><i id="lessonBar"></i></div></div>
    <h2 id="lessonTitle" tabindex="-1"></h2><p id="lessonText" aria-live="polite"></p><ul id="lessonList" hidden></ul>
    <div class="lesson-actions" id="lessonActions"></div></aside>`);
  stage.append(panel);
  const $ = (id) => panel.querySelector(`#${id}`);
  const scoreKey = () => `form-quiz-${(app.info()?.name || 'model').toLowerCase()}`;
  const bestScore = () => { try { return Number(localStorage.getItem(scoreKey())) || 0; } catch (error) { return 0; } };
  function show({ kicker, count = '', progress = 0, title, text, list = [], actions = [] }) {
    $('lessonKicker').textContent = kicker;
    $('lessonCount').textContent = count;
    $('lessonBar').style.width = `${progress * 100}%`;
    $('lessonTitle').textContent = title;
    $('lessonText').textContent = text;
    $('lessonList').hidden = !list.length;
    $('lessonList').replaceChildren(...list.map((item) => Object.assign(document.createElement('li'), { textContent: item })));
    $('lessonActions').replaceChildren(...actions.map(([label, run, primary]) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
      button.classList.toggle('is-primary', !!primary);
      button.addEventListener('click', run);
      return button;
    }));
  }
  function closeLesson() {
    if (panel.classList.contains('hidden')) return;
    panel.classList.add('hidden');
    stage.classList.remove('is-learning');
    lesson = quiz = null;
    app.stopSpeaking();
    emphasise();
  }
  $('closeLesson').addEventListener('click', closeLesson);
  function openLessons() {
    if (!app.components.length) return;
    app.closePart();
    app.closeGuide();
    lesson = quiz = null;
    const parts = lessonParts(app.components, getStory());
    panel.classList.remove('hidden');
    stage.classList.add('is-learning');
    const best = bestScore();
    if (parts.length < 3) { show({ kicker: 'LESSON', title: 'Not enough parts for a lesson', text: 'Lessons need a model with at least three separate parts. Use Build separate parts to make one.', actions: [['Close', closeLesson, true]] }); return; }
    show({ kicker: 'LESSON', title: `Learn the ${app.info()?.name?.toLowerCase() || 'model'}`, text: `Go through ${parts.length} parts one at a time, then point at the right ones in a quiz.${best ? ` Your best quiz score is ${best}%.` : ''}`, actions: [['Start lesson', () => startLesson(parts), true], ['Skip to quiz', () => startQuiz(parts)]] });
    $('lessonTitle').focus({ preventScroll: true });
  }
  function startLesson(parts) {
    app.explode(true);
    lesson = { parts, at: 0, voice: true };
    lessonStep();
  }
  function lessonStep() {
    const { parts, at, voice } = lesson;
    const part = parts[at];
    const text = firstSentences(part.description || part.name, 260);
    emphasise([part.id]);
    show({
      kicker: 'LESSON', count: `${at + 1} / ${parts.length}`, progress: (at + 1) / parts.length, title: part.name, text,
      actions: [
        [at + 1 < parts.length ? 'Next part' : 'Start quiz', () => { if (at + 1 < parts.length) { lesson.at += 1; lessonStep(); } else startQuiz(parts); }, true],
        ...(at ? [['Back', () => { lesson.at -= 1; lessonStep(); }]] : []),
        [voice ? 'Voice on' : 'Voice off', () => { lesson.voice = !voice; app.stopSpeaking(); lessonStep(); }],
      ],
    });
    if (voice) app.speak(text.toLowerCase().includes(part.name.toLowerCase()) ? text : `${part.name}. ${text}`); else app.stopSpeaking();
  }
  function startQuiz(parts) {
    lesson = null;
    app.closePart();
    app.explode(true);
    quiz = { parts, questions: buildQuiz(parts), at: 0, tries: 0, right: 0, missed: [], open: true };
    ask();
  }
  function ask() {
    const { questions, at } = quiz;
    quiz.tries = 0;
    quiz.open = true;
    emphasise();
    show({ kicker: 'QUIZ', count: `${at + 1} / ${questions.length}`, progress: at / questions.length, title: questions[at].ask, text: 'Click the part in the model, or point and pinch in gesture mode. Drag to look around.', actions: [['Show me', () => answer(null)]] });
    app.speak(questions[at].ask);
  }
  function answer(id) {
    const question = quiz.questions[quiz.at];
    const correct = id === question.id;
    if (!correct && id && quiz.tries === 0) {
      quiz.tries = 1;
      const picked = app.components.find((part) => part.id === id)?.name || 'another part';
      emphasise([id], 0xa33b2f);
      $('lessonText').textContent = `That is the ${picked.toLowerCase()}. Try once more.`;
      setTimeout(() => { if (quiz?.open && quiz.tries === 1 && quiz.questions[quiz.at] === question) emphasise(); }, 1300);
      return;
    }
    quiz.open = false;
    if (correct && quiz.tries === 0) quiz.right += 1; else quiz.missed.push(question);
    emphasise([question.id], correct ? 0x1f8a55 : 0xb07a1e);
    const last = quiz.at + 1 >= quiz.questions.length;
    const part = app.components.find((item) => item.id === question.id);
    show({
      kicker: 'QUIZ', count: `${quiz.at + 1} / ${quiz.questions.length}`, progress: (quiz.at + 1) / quiz.questions.length,
      title: correct ? `Correct: ${question.name}` : `This is the ${question.name.toLowerCase()}`, text: firstSentences(part?.description || '', 200),
      actions: [[last ? 'See result' : 'Next question', () => { if (last) finish(); else { quiz.at += 1; ask(); } }, true]],
    });
    app.speak(correct ? 'Correct.' : `This is the ${question.name}.`);
  }
  function finish() {
    const { questions, right, missed, parts } = quiz;
    const percent = Math.round(right / questions.length * 100);
    try { if (percent > bestScore()) localStorage.setItem(scoreKey(), String(percent)); } catch (error) { /* the score is optional */ }
    const review = parts.filter((part) => missed.some((question) => question.id === part.id));
    quiz = null;
    emphasise();
    show({
      kicker: 'RESULT', count: `${percent}%`, progress: right / questions.length, title: `${right} of ${questions.length} right first time`,
      text: missed.length ? 'Look at these again:' : 'You know every part in this quiz.', list: missed.map((question) => question.name),
      actions: [...(review.length ? [['Review these', () => startLesson(review), true]] : []), ['Try again', () => startQuiz(parts), !review.length], ['Close', closeLesson]],
    });
  }
  /** Every way of opening a part comes through here first, so a quiz can take the answer. */
  function pick(id) {
    if (!quiz) return false;
    if (quiz.open) answer(id);
    return true;
  }

  // ---- Sharing and AR
  const dialog = make(`<dialog class="share-dialog" aria-labelledby="shareTitle">
    <button type="button" class="share-close" aria-label="Close">×</button><h2 id="shareTitle">Share this model</h2>
    <section><h3>On your phone, tablet or another computer</h3><p>Anyone on the same Wi-Fi can open it while FORM is running. On an iPhone or iPad, tap <b>View in your space</b> to place it on your desk.</p>
      <div class="share-link" hidden><div class="share-qr"></div><div><input readonly aria-label="Link to this model" /><button type="button" class="share-copy">Copy link</button><button type="button" class="share-stop">Stop sharing</button></div></div>
      <button type="button" class="share-start is-primary">Make a Wi-Fi link</button></section>
    <section><h3>Anywhere else</h3><p>Save one file and send it by email or chat. It opens in a web browser without FORM or the internet. AR needs the Wi-Fi link.</p><button type="button" class="share-file">Save shareable file</button></section>
    <p class="share-status" role="status"></p></dialog>`);
  document.body.append(dialog);
  const part = (name) => dialog.querySelector(name);
  const status = (text) => { part('.share-status').textContent = text; };
  const busy = async (button, run) => {
    button.disabled = true;
    try { await run(); } catch (error) { status(error.message || 'That did not work. Try again.'); } finally { button.disabled = false; }
  };
  function showLink(url) {
    sharing = url;
    part('.share-link').hidden = !url;
    part('.share-start').textContent = url ? 'Share the current model again' : 'Make a Wi-Fi link';
    if (!url) return;
    part('.share-link input').value = url;
    part('.share-qr').innerHTML = qrSvg(url);
  }
  function openShare() {
    if (!app.components.length) return;
    status('');
    dialog.showModal();
  }
  part('.share-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  part('.share-start').addEventListener('click', (event) => busy(event.currentTarget, async () => {
    const { url, ar } = await shareOnNetwork(app, status);
    showLink(url);
    status(ar ? 'Ready. Scan the code with your phone camera.' : 'Ready. This model could not be prepared for AR, but the 3D view works.');
  }));
  part('.share-stop').addEventListener('click', (event) => busy(event.currentTarget, async () => { await stopSharing(); showLink(''); status('Sharing stopped. Old links no longer work.'); }));
  part('.share-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(sharing); status('Link copied.'); } catch (error) { part('.share-link input').select(); status('Press Command or Ctrl and C to copy.'); }
  });
  part('.share-file').addEventListener('click', (event) => busy(event.currentTarget, async () => { status('Making the file…'); app.download(await shareableFile(app), app.fileName('html').replace(/\.html$/, '-3d.html')); status('Saved to your downloads.'); }));

  // ---- Buttons
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const learnButton = make(`<button class="control-button" id="learnButton" type="button" title="Lesson and quiz">${icon('M3 8l9-4 9 4-9 4-9-4Zm4 3v5c3 2.5 7 2.5 10 0v-5')}<span>Learn</span></button>`);
  const shareButton = make(`<button class="control-button" id="shareButton" type="button" title="Share this model or view it in AR">${icon('M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9')}<span>Share and AR</span></button>`);
  document.querySelector('#explodeButton').after(learnButton);
  document.querySelector('#saveModelButton').after(shareButton);
  learnButton.addEventListener('click', () => (panel.classList.contains('hidden') ? openLessons() : closeLesson()));
  shareButton.addEventListener('click', openShare);

  return {
    /** A new model has replaced the old one, whose meshes are already gone. */
    modelChanged(ready) {
      plain.clear();
      clearFocus();
      mechanism.forget();
      story = focus = null;
      if (playing) setPlaying(false);
      closeLesson();
      learnButton.disabled = shareButton.disabled = !ready;
    },
    guideSteps: () => { const steps = getStory(); return steps.length ? steps : null; },
    guideStep, guideClosed, voiceEnded, pick, pause, openLessons, closeLesson,
    learning: () => !panel.classList.contains('hidden'),
    setMotion: (on) => { if (!isSpecial()) setMoving(on && mechanism.plan().length > 0); },
    moves: () => !!mechanism.rigs?.length,
    tick: (delta, speed) => mechanism.tick(delta, speed),
    /** Returns true when the chosen files include a STEP file, which this handles from start to finish. */
    openFiles(files) {
      const file = files.find(isStepFile);
      if (!file) return false;
      app.toast(`Opening ${file.name}…`);
      openStepFile(app, file, (text, percent) => app.status(`Opening CAD file · ${percent}%`, text))
        .catch((error) => { app.status('CAD file not opened', error.message); app.toast(error.message, true); });
      return true;
    },
  };
}
