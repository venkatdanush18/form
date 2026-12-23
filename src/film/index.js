// "Make video": a short story film about the open object, made on this computer from FORM's own animation.
// story -> voice -> music -> pictures -> one MP4 file. Nothing is uploaded, and it can be stopped at any moment.
import { aboutPlace, screenplay, surpriseIn } from './script.js';
import { BEAT, readingTime, timeline } from './timeline.js';
import { cuts, landings } from './shots.js';
import { Stage } from './stage.js';
import { credits } from './credits.js';
import { drawCaption, drawCredits } from './captions.js';
import { decoder, score, spokenPart } from './score.js';
import { ruleFor } from '../whatif/rules.js';
import { grouped } from '../teacher/names.js';
import { SQUEEZE } from '../teacher/flow.js';
import { ready as voicesReady, voiceName, wav } from '../voices/index.js';

const RATE = 30;
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
/** Lets the page breathe between two pictures. A timer would stop in a hidden window, a message does not. */
const breathe = () => new Promise((resolve) => {
  if (!document.hidden) { setTimeout(resolve, 4); return; }
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});
const ease = (x) => { const at = Math.min(1, Math.max(0, x)); return at * at * (3 - 2 * at); };

/** Everything FORM can say about the open object, or null when it has too little to tell a true story. */
export async function storyOf(app, tell, stopped) {
  const { teacher } = app, info = app.info();
  while (teacher.subject.state === 'reading' && !stopped()) await new Promise((resolve) => setTimeout(resolve, 200));
  await teacher.openSavedLesson();
  if (!teacher.steps() && info.assembly) {
    tell('Writing the story from public articles. This takes a minute or two…');
    teacher.writeLesson();
    while (teacher.lesson()?.state === 'running' && !stopped()) await new Promise((resolve) => setTimeout(resolve, 400));
  }
  if (stopped()) return null;
  const told = teacher.steps(), kind = teacher.subject.touring ? 'place' : 'machine', heart = teacher.isHeart();
  // Without a lesson, the order worked out from part names still tells something, but no line without a part.
  const steps = (told || (app.guideSteps() || []).filter((step) => step.parts?.length))
    .filter((step) => !step.timeline && !/^The article FORM read/.test(step.text)) // notes for a reader, not for a listener
    .map((step) => (kind === 'place' ? { ...step, text: aboutPlace(step.text), simple: step.simple && aboutPlace(step.simple) } : step)).filter((step) => step.simple || step.text)
    .map((step) => ({ ...step, sure: told ? step.tour || step.written || heart || !!info.sample || !!step.source : true }));
  const rule = kind === 'machine' && !heart ? ruleFor(info.name) : null;
  const { person, figure, height } = await someone(app, kind, heart), { named, star } = mainParts(app, steps), apart = canOpen(app, kind, heart);
  const play = screenplay({ person, title: kind === 'place' ? placeName(teacher.subject) : '', named: heart ? [] : named, count: app.components.length, apart, find: (pattern) => app.components.filter((part) => pattern.test(part.name)).map((part) => part.id), name: info.name, kind, heart, moves: app.canMove(), steps, law: rule && { law: rule.law, source: rule.source }, fact: rule || heart ? null : surpriseIn(steps), sources: teacher.sources() });
  if (play && !heart && star.length) play.scenes[0].parts = star;
  return play && { ...play, kind, heart, figure, height, apart, person, guessed: !told };
}

/**
 * named: up to five parts worth a close-up, in the order of the lesson. Parts that move, that the lesson talks about
 * and that are large come first, and only names FORM is sure of are used. star: the part that opens the film.
 */
function mainParts(app, steps) {
  const moving = new Set(app.movingParts()), sizes = new Map(app.measured().map((part) => [part.id, Math.hypot(...part.size)])), largest = Math.max(...sizes.values(), 1e-6);
  const about = steps.map((step) => step.parts || []), list = [...grouped(app.components).values()].filter((group) => !group.guess && group.name.length < 34 && /[a-z]/i.test(group.name)).map(({ name, ids }) => {
    const told = about.filter((parts) => parts.some((id) => ids.includes(id))).length, size = Math.max(...ids.map((id) => sizes.get(id) || 0)) / largest;
    return { name, ids, told, first: about.findIndex((parts) => parts.some((id) => ids.includes(id))), size, worth: (ids.some((id) => moving.has(id)) ? 1.4 : 0) + Math.min(told, 3) * 0.6 + size };
  });
  const star = list.filter((group) => group.size > 0.25 && (group.size < 0.95 || group.ids.some((id) => moving.has(id)))).sort((a, b) => b.worth + b.size - a.worth - a.size)[0];
  return { star: star?.ids || [], named: list.filter((group) => group.told).sort((a, b) => b.worth - a.worth).slice(0, 5).sort((a, b) => a.first - b.first) };
}

/** Buildings and organs stay whole. Everything else that FORM has as separate solids can come apart and go together again. */
const canOpen = (app, kind, heart) => !heart && kind !== 'place' && app.components.length > 2 && !!app.info().assembly && app.info().assembly.kind !== 'reference-anatomy' && app.components.some((part) => part.explode?.length() > 0);

/** A person in the picture: around an organ, or beside an object whose size does not come from a guess of the local AI. */
async function someone(app, kind, heart) {
  const { assembly, name } = app.info(), organ = assembly?.kind === 'reference-anatomy';
  const height = kind === 'place' && Number(app.teacher.subject.tour?.facts?.find((fact) => /^height$/i.test(fact.label))?.value.match(/^([\d.,]+) ?(?:m|metres?|meters?)\b/)?.[1].replace(/,/g, ''));
  const sized = height > 0 || !organ && app.metre() > 0 && !/local model/i.test(assembly.overall || '') && (assembly.planned_by === 'FORM blueprint' || assembly.sized_from_sources > 0 || assembly.kind === 'maker-cad');
  if (!organ && !sized) return { person: null, figure: null };
  try {
    const response = await fetch(`/api/figure?name=${encodeURIComponent(organ ? (heart ? 'heart' : name) : '')}`), figure = response.ok ? await response.json() : null;
    if (!figure || (organ && !figure.place)) return { person: null, figure: null };
    return { person: organ ? 'inside' : 'beside', figure, height: height || 0 };
  } catch (error) { return { person: null, figure: null }; }
}

/** The name as people say it: "the Taj Mahal", but "Hoover Dam" when its article does not begin with "The". */
function placeName({ data }) {
  return /^the /i.test(data.summary || '') && !/^the /i.test(data.name) ? `the ${data.name}` : data.name;
}

/** On the way from a small view to a large one. The middle moves only as fast as the view grows, so the subject stays in the picture. */
function between({ from, to }, zoom) {
  const radius = from.radius * (to.radius / from.radius) ** zoom, share = Math.abs(to.radius - from.radius) < 1e-6 ? zoom : (radius - from.radius) / (to.radius - from.radius);
  return { radius, centre: from.centre.clone().lerp(to.centre, share) };
}

// Without a part to point at, the camera still explores: it rises along the front, stands back, or passes close by.
const ROAM = [{ size: 0.62, from: -0.3, to: 0.35 }, { size: 1, from: 0, to: 0 }, { size: 0.5, from: 0.45, to: 0.1 }, { size: 0.8, from: 0.15, to: -0.05 }];

/** Which parts are lit, and what is see-through, in one shot. */
function dress(app, story, cut) {
  const { look, flow } = app.teacher, { shot } = cut, ids = cut.parts || shot.parts || [];
  const lit = shot.id === 'step' || shot.id === 'parts';
  const inside = story.heart ? (['parts', 'join', 'step', 'turn', 'end'].includes(shot.id) ? 'glass' : 'solid') : 'solid';
  look.flowing = story.heart && inside === 'glass';
  look.focus = lit && ids.length && story.kind !== 'place' && ids.length < app.components.length ? { ids, tint: story.heart ? 0 : 0x050505, keep: story.heart ? 0.08 : shot.id === 'parts' ? 0.22 : 0.13 } : null;
  look.setInside(inside);
  look.apply();
  if (story.heart) flow.show(shot.flow === 'all' ? null : shot.flow || null);
}

export async function film(app, { tell, progress, preview, signal, height = 1080 }) {
  const stopped = () => signal.aborted, check = () => { if (stopped()) throw new DOMException('Stopped', 'AbortError'); };
  tell('Writing the story…');
  const info = app.info(), story = await storyOf(app, tell, stopped);
  check();
  if (!story) throw new Error('FORM does not know enough about this object yet to tell a true story. Open “How it works” first, or build a model with named parts.');

  // ---- Voice and music
  const lines = story.scenes.flatMap((scene) => scene.say), decode = decoder();
  let voices = null;
  if (voicesReady()) {
    voices = [];
    for (const [i, line] of lines.entries()) {
      tell(`${voiceName()} is reading line ${i + 1} of ${lines.length}…`);
      voices.push(spokenPart(await decode(await (await wav(line, signal)).arrayBuffer())));
      check();
      progress((i + 1) / lines.length * 0.2);
    }
  }
  const plan = timeline(story.scenes, voices ? voices.map((voice) => voice.length) : lines.map(readingTime));
  tell('Writing the music…');
  const positions = cuts(plan.shots), joining = story.apart && plan.shots.find((shot) => shot.id === 'join');
  // The inner parts go in first, as they would in a workshop.
  const arrivals = new Map(joining ? [...app.components].sort((a, b) => a.explode.length() - b.explode.length()).map((part, i, all) => [part.id, landings(joining, all.length)[i]]) : []);
  const sound = await score({ ...plan, voices, recipe: app.teacher.describe().recipe, clicks: [...arrivals.values()], cutsAt: positions.filter((cut) => cut.parts && cut.second).map((cut) => cut.from) });
  check();
  progress(0.24);

  // ---- The file
  const { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec } = await import('/vendor/mediabunny/mediabunny.min.js');
  const width = Math.round(height * 16 / 9), bitrate = height > 800 ? 4e6 : 2.5e6;
  const picture = await getFirstEncodableVideoCodec(['avc'], { width, height, quality: new Quality({ bitrate }) });
  const track = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: sound.sampleRate, quality: new Quality({ bitrate: 192000 }) });
  if (!picture || !track) throw new Error('This browser cannot write MP4 files. Please use the FORM app or Chrome.');
  check();

  const release = app.borrow();
  let stage = null, output = null;
  try {
    stage = new Stage(app, { width, height, floats: story.heart });
    const { whole } = stage, front = app.front(), end = plan.shots.at(-1), last = end.lines.at(-1).to + 0.35, notes = credits(info, story, !!voices);
    const seen = story.figure && stage.addFigure(story.figure, { metre: story.person !== 'beside' ? 0 : story.height ? stage.tall / story.height : app.metre(), front });
    let opened = whole;
    if (story.apart) { app.move(0, 1); app.modelRoot.updateMatrixWorld(true); opened = stage.sphere(null); app.move(0, 0); app.modelRoot.updateMatrixWorld(true); }
    if (story.heart) app.setClock(SQUEEZE[0] * BEAT); // the first knock of every heartbeat lands on the music
    output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const pictures = new CanvasSource(stage.canvas, { codec: picture, quality: new Quality({ bitrate }) }), track_ = new AudioBufferSource({ codec: track, quality: new Quality({ bitrate: 192000 }) });
    output.addVideoTrack(pictures, { frameRate: RATE });
    output.addAudioTrack(track_);
    output.setMetadataTags({ title: `${info.name}: a story film`, comment: notes.join(' ') });
    await output.start();
    await track_.add(sound);
    track_.close();
    const frames = Math.round(plan.length * RATE);
    let cut = null, subject = whole, roamed = 0;
    for (let i = 0; i < frames; i += 1) {
      check();
      const time = i / RATE, now = positions.findLast((item) => time >= item.from - 1e-6) || positions[0], { shot } = now;
      let open = 0, apart = 0;
      if (story.apart && shot.id === 'dive') open = apart = ease((time - shot.from - 0.3) / Math.max(1.4, (shot.to - shot.from) * 0.5));
      else if (story.apart && shot.id === 'parts') open = apart = 1;
      else if (now.shot === joining) { open = 1 - ease((time - shot.from - 0.6) / (shot.to - shot.from - 1)); apart = (part) => 1 - ease((time - arrivals.get(part.id) + 0.7) / 0.7); }
      stage.open = open > 0;
      stage.sink((opened.low - whole.low) * open);
      app.move(shot.still ? 0 : 1 / RATE, apart);
      if (now !== cut) {
        cut = now;
        dress(app, story, cut);
        const ids = cut.parts || (shot.id === 'step' || shot.id === 'hook' ? shot.parts : null);
        app.modelRoot.updateMatrixWorld(true);
        subject = ids?.length ? stage.sphere(ids, whole.radius * (story.kind === 'place' ? 0.42 : cut.parts ? 0.045 : 0.16)) : whole;
        subject = { ...subject, roam: shot.id === 'step' && !shot.parts?.length && !story.heart ? ROAM[roamed++ % ROAM.length] : null, radius: Math.min(subject.radius * (shot.id === 'step' ? 1.3 : 1), whole.radius) };
      }
      const zoom = seen && shot.id === 'person' ? ease((time - shot.from - 0.7) / (shot.to - shot.from - 1.4)) : 0;
      const roam = shot.id === 'step' && subject.roam;
      const size = seen && shot.id === 'person' ? { ...seen.from, ...between(seen, zoom) } : roam ? { ...subject, centre: whole.centre.clone().setY(whole.centre.y + stage.tall / 2 * (roam.from + (roam.to - roam.from) * (time - cut.from) / (cut.to - cut.from))), radius: whole.radius * roam.size } : open && !cut.parts ? { ...whole, centre: whole.centre.clone().lerp(opened.centre, open), radius: whole.radius + (opened.radius - whole.radius) * open } : subject;
      const gloom = shot.id === 'hook' ? 0.3 + 0.55 * ease((time - 0.4) / 3) : shot.still ? 0.5 - 0.35 * ease((time - shot.from) / 2) : 1;
      stage.draw(cut, time, size, { gloom, front });
      if (time < last) drawCaption(stage.pen, width, height, plan.captions, time);
      drawCredits(stage.pen, width, height, notes, (time - last) / 0.5);
      stage.dim(1 - (plan.length - time) / 0.6);
      await pictures.add(time, 1 / RATE);
      if (i % 12 === 0) { preview(stage.canvas); progress(0.24 + 0.75 * i / frames); tell(`Filming: ${Math.floor(time)} of ${Math.round(plan.length)} seconds`); }
      await breathe();
    }
    tell('Finishing the file…');
    await output.finalize();
    progress(1);
    return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), seconds: plan.length, spoken: !!voices, lines };
  } catch (error) {
    if (output && output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally {
    stage?.close();
    release();
  }
}

/** The button, and the window that shows how far the film is. */
export function installFilm(app) {
  const { button } = app;
  const box = make(`<dialog class="film-dialog" aria-labelledby="filmTitle"><h2 id="filmTitle">Making your film</h2>
    <div class="film-screen"><canvas width="640" height="360"></canvas><video controls playsinline hidden></video></div>
    <p class="film-tell" role="status"></p><progress max="1" value="0" aria-label="How much of the film is done"></progress>
    <p class="film-note"></p><div class="film-actions"><button type="button" class="film-save" hidden>Save video</button><button type="button" class="film-close">Cancel</button></div></dialog>`);
  document.body.append(box);
  const part = (name) => box.querySelector(name), screen = part('canvas'), pen = screen.getContext('2d'), video = part('video'), save = part('.film-save'), close = part('.film-close'), bar = part('progress');
  let running = null, file = null, address = '';
  const forget = () => { video.pause(); video.removeAttribute('src'); if (address) URL.revokeObjectURL(address); address = ''; file = null; };
  const shut = () => { running?.abort(); box.close(); forget(); };
  close.addEventListener('click', shut);
  box.addEventListener('cancel', (event) => { event.preventDefault(); shut(); });
  // Keys that steer the model must not reach it from here.
  box.addEventListener('keydown', (event) => event.stopPropagation());
  save.addEventListener('click', () => { if (file) app.download(file, app.fileName('mp4')); });
  async function start() {
    if (running) return;
    const mine = running = new AbortController(), began = performance.now();
    forget();
    pen.fillStyle = '#05080f'; pen.fillRect(0, 0, 640, 360);
    part('#filmTitle').textContent = 'Making your film';
    screen.hidden = bar.hidden = false; video.hidden = save.hidden = true; bar.value = 0; close.textContent = 'Cancel';
    part('.film-note').textContent = voicesReady() ? 'You can leave this open and do something else. The voice can be changed in the menu.' : 'FORM’s voices are not installed, so this film has music and captions only. Run setup again to add them.';
    const tell = (text) => { part('.film-tell').textContent = text; };
    box.showModal();
    try {
      const made = await film(app, { tell, signal: mine.signal, progress: (value) => { bar.value = value; }, preview: (canvas) => pen.drawImage(canvas, 0, 0, 640, 360) });
      file = made.blob;
      address = URL.createObjectURL(file);
      video.src = address;
      screen.hidden = bar.hidden = true; video.hidden = save.hidden = false; close.textContent = 'Close';
      part('#filmTitle').textContent = 'Your film is ready';
      tell(`${Math.round(made.seconds)} seconds, ${(file.size / 1e6).toFixed(0)} MB. It is not saved until you press Save video.`);
      part('.film-note').textContent = '';
      box.dataset.took = Math.round((performance.now() - began) / 1000);
      save.focus();
    } catch (error) {
      if (error.name !== 'AbortError') { console.error(error); part('#filmTitle').textContent = 'The film could not be made'; tell(error.message); bar.hidden = true; close.textContent = 'Close'; }
    } finally { running = null; }
  }
  button.addEventListener('click', start);
  return { start, stop: shut, busy: () => !!running };
}
