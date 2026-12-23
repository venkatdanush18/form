// Lessons, quizzes, working animations, STEP import and sharing. main.js calls the hooks returned
// by install(); everything else, including the panels, lives in this folder.
import { installTeacher } from '../teacher/index.js';
import { installLearning } from '../teacher/learning.js';
import { installExplore } from '../explore/index.js';
import { titled } from '../voices/sentences.js';
import { installPrint } from '../making/print.js';
import { Mechanism } from './mechanisms.js';
import { buildQuiz, buildStory, lessonParts, firstSentences } from './story.js';
import { isStepFile, openStepFile } from './step-file.js';
import { qrSvg, shareableFile, shareOnNetwork, stopSharing } from './share.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };

export function install(app) {
  const stage = document.querySelector('#experience');
  const mechanism = new Mechanism(app);
  let story = null;
  let playing = false; // the narrated walk-through is running
  let playTimer = 0;
  let lesson = null;
  let quiz = null;
  let sharing = '';

  const teacher = installTeacher(app, mechanism);
  const { look } = teacher;
  const printing = installPrint(app);
  app.testing = () => !!quiz || learning.asking();
  app.canMove = () => isSpecial() || mechanism.plan().length > 0;
  const emphasise = (ids = [], tint = 0x1f6f9c) => look.emphasise(ids, { tint });
  function setMoving(on) {
    look.clear();
    teacher.beforeMotion(on);
    if (on) mechanism.start(); else mechanism.rest();
    look.apply();
  }
  /** Put the untouched model back for a moment, for saving and exporting. */
  function pause() {
    const moving = !!mechanism.rigs;
    const resume = teacher.pause();
    mechanism.rest();
    const carryOn = app.restArtistClips?.();
    return () => { carryOn?.(); if (moving) mechanism.start(); resume(); };
  }

  // ---- "How it works"
  const isSpecial = () => { const info = app.info(); return !!(info?.sample === 'standard-v8' || info?.anatomy === 'human-heart'); };
  function getStory() {
    const written = app.info()?.anatomy === 'human-heart' ? null : teacher.steps();
    if (written) return written;
    if (story) return story;
    if (isSpecial() || !app.components.length || (!app.info()?.assembly && app.info()?.generator !== 'source-assembly')) return story = [];
    story = buildStory(app.info().name, app.components, mechanism.plan(), app.info().assembly?.kind === 'reference-anatomy');
    // Too few certain part names to explain it from the model, so the local teacher writes about the real object instead.
    if (!story.length && app.info().assembly) story = [{ title: `The ${app.info().name.toLowerCase()}`, text: 'FORM is not sure what enough of these parts are called, so it is writing a lesson about the real object from public articles. This takes a minute or two on this computer.', parts: [] }];
    return story;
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
    if (step) app.speak(titled(step.title, step.text));
  }
  app.narrate = narrate;
  playButton.addEventListener('click', () => {
    if (playing) { setPlaying(false); return; }
    setPlaying(true);
    if (!app.moving()) app.setMotion(true);
    app.showStep(0);
    narrate();
  });
  function guideStep(step) {
    playButton.hidden = app.guideSteps().length < 2;
    teacher.showLevels(step);
    if (!getStory().length) return;
    teacher.writeLesson(); // first, so the note can say that a lesson is being written
    teacher.guideStep(step);
    learning.step(step);
  }
  function guideClosed() { if (playing) setPlaying(false); if (!lesson && !quiz) emphasise(); teacher.guideClosed(); }
  function voiceEnded() {
    if (explore.voiceEnded() || !playing) return;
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
    <h2 id="lessonTitle" tabindex="-1"></h2><p id="lessonText" aria-live="polite"></p><ul id="lessonList" hidden></ul><div id="lessonExtra"></div>
    <div class="lesson-actions" id="lessonActions"></div></aside>`);
  stage.append(panel);
  const $ = (id) => panel.querySelector(`#${id}`);
  const scoreKey = () => `form-quiz-${(app.info()?.name || 'model').toLowerCase()}`;
  const bestScore = () => { try { return Number(localStorage.getItem(scoreKey())) || 0; } catch (error) { return 0; } };
  function show({ kicker, count = '', progress = 0, title, text, list = [], actions = [], extra = null }) {
    $('lessonKicker').textContent = kicker;
    $('lessonCount').textContent = count;
    $('lessonBar').style.width = `${progress * 100}%`;
    $('lessonTitle').textContent = title;
    $('lessonText').textContent = text;
    $('lessonList').hidden = !list.length;
    $('lessonList').replaceChildren(...list.map((item) => Object.assign(document.createElement('li'), { textContent: item })));
    $('lessonExtra').replaceChildren(...(extra ? [extra] : []));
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
    learning.stop();
    app.stopSpeaking();
    emphasise();
  }
  $('closeLesson').addEventListener('click', closeLesson);
  function openPanel() {
    app.closePart();
    app.closeGuide();
    lesson = quiz = null;
    panel.classList.remove('hidden');
    stage.classList.add('is-learning');
  }
  const learning = installLearning(app, { level: teacher.level, setLevel: teacher.setLevel, steps: () => getStory(), openSaved: teacher.openSavedLesson }, {
    open: openPanel, show, close: closeLesson, point: (ids) => { emphasise(ids, 0x2f86ff); teacher.fly(ids); },
    /** Words and buttons under the answers. */
    say(text, buttons) { const said = Object.assign(document.createElement('div'), { className: 'lesson-said' }); said.append(Object.assign(document.createElement('p'), { textContent: text })); $('lessonExtra').append(said); $('lessonActions').replaceChildren(...buttons); buttons[0]?.focus({ preventScroll: true }); },
  });
  const explore = installExplore(app, teacher, getStory);
  function openLessons() {
    if (!app.components.length) return;
    openPanel();
    const parts = lessonParts(app.components, getStory());
    const mine = learning.start(parts.length < 3 ? [] : [['Learn the parts', () => startLesson(parts)], ['Find the parts', () => startQuiz(parts)]]);
    if (mine) { show(mine); $('lessonTitle').focus({ preventScroll: true }); return; }
    const best = bestScore();
    if (parts.length < 3) { show({ kicker: 'LESSON', title: `Learn the ${app.info()?.name?.toLowerCase() || 'model'}`, text: 'FORM is not sure what most of these parts are called, so it does not test you on them. It can still explain how the real object works.', actions: [['How it works', () => { closeLesson(); if (document.querySelector('#howPanel').classList.contains('hidden')) document.querySelector('#howButton').click(); }, true], ['Close', closeLesson]] }); return; }
    show({ kicker: 'LESSON', title: `Learn the ${app.info()?.name?.toLowerCase() || 'model'}`, text: `Go through ${parts.length} parts one at a time, then point at the right ones in a quiz.${best ? ` Your best quiz score is ${best}%.` : ''}`, actions: [['Start lesson', () => startLesson(parts), true], ['Skip to quiz', () => startQuiz(parts)]] });
    $('lessonTitle').focus({ preventScroll: true });
  }
  /** A review covers only the missed parts, so its score is not saved as a best score. */
  function startLesson(parts, review = false) {
    learning.leave();
    app.explode(true);
    lesson = { parts, at: 0, voice: true, review };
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
        [at + 1 < parts.length ? 'Next part' : 'Start quiz', () => { if (at + 1 < parts.length) { lesson.at += 1; lessonStep(); } else startQuiz(parts, lesson.review); }, true],
        ...(at ? [['Back', () => { lesson.at -= 1; lessonStep(); }]] : []),
        [voice ? 'Voice on' : 'Voice off', () => { lesson.voice = !voice; app.stopSpeaking(); lessonStep(); }],
      ],
    });
    if (voice) app.speak(text.toLowerCase().includes(part.name.toLowerCase()) ? text : `${part.name}. ${text}`); else app.stopSpeaking();
  }
  function startQuiz(parts, review = false) {
    learning.leave();
    lesson = null;
    app.closePart();
    app.explode(true);
    quiz = { parts, questions: buildQuiz(learning.order(parts)), at: 0, tries: 0, right: 0, missed: [], open: true, review };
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
    learning.part(question.name, correct && quiz.tries === 0);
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
    const { questions, right, missed, parts, review: partial } = quiz;
    const percent = Math.round(right / questions.length * 100);
    try { if (!partial && percent > bestScore()) localStorage.setItem(scoreKey(), String(percent)); } catch (error) { /* the score is optional */ }
    const review = parts.filter((part) => missed.some((question) => question.id === part.id));
    quiz = null;
    emphasise();
    show({
      kicker: 'RESULT', count: `${percent}%`, progress: right / questions.length, title: `${right} of ${questions.length} right first time`,
      text: missed.length ? 'Look at these again:' : 'You know every part in this quiz.', list: missed.map((question) => question.name),
      actions: [...(review.length ? [['Review these', () => startLesson(review, true), true]] : []), ['Try again', () => startQuiz(parts, partial), !review.length], ['Close', closeLesson]],
    });
  }
  /** Every way of opening a part comes through here first, so a quiz can take the answer. */
  function pick(id) {
    // A click on the part would open its card, with its name, while the question is still waiting.
    if (!quiz) { const waiting = learning.asking(); if (waiting) app.toast('Answer the question first, then open the part.'); return waiting; }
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
    progress: learning.progress,
    /** A new model has replaced the old one, whose meshes are already gone. */
    modelChanged(ready) {
      mechanism.forget();
      explore.modelChanged(ready);
      teacher.modelChanged(ready, () => explore.known());
      printing.modelChanged(ready);
      story = null;
      if (playing) setPlaying(false);
      closeLesson();
      learnButton.disabled = shareButton.disabled = !ready;
    },
    guideSteps: () => { const steps = getStory(); return steps.length ? steps : null; },
    guideStep, guideClosed, voiceEnded, pick, pause, openLessons, closeLesson,
    setMotion: (on) => { if (!isSpecial()) setMoving(on && mechanism.plan().length > 0); teacher.motionChanged(on); },
    canMove: () => app.canMove(),
    movingParts: () => (isSpecial() ? [] : mechanism.plan().map((motion) => motion.id)),
    /** These parts stay where they are while the others go on. */
    hold: (ids) => { mechanism.held = new Set(ids); },
    moves: () => !!mechanism.rigs?.length,
    setClock: (time) => { mechanism.time = time; },
    /** Someone walks through the model, or a story moves the camera. */
    exploring: () => explore.walking() || explore.telling(), walking: explore.walking,
    teacher, learning: () => !panel.classList.contains('hidden'),
    teaching: () => !document.querySelector('#howPanel').classList.contains('hidden') && getStory().length > 0,
    motionNote: () => (isSpecial() || !app.components.length ? '' : mechanism.note()),
    tick: (delta, speed) => { mechanism.advance(delta, speed, app.moving()); mechanism.tick(); teacher.tick(delta, speed); explore.tick(delta); },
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
