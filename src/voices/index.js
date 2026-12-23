// FORM's own voices. They run on this computer, so every listener hears the same voice, with no account and no internet.
import { sentences } from './sentences.js';
export { titled } from './sentences.js';
const KEY = 'form-voice';
let known = { ready: false, voices: [] };
let chosen = '';
try { chosen = localStorage.getItem(KEY) || ''; } catch (error) { /* the choice is optional */ }

export const voice = () => (known.voices.some((item) => item.id === chosen) ? chosen : known.voices[0]?.id || 'heart');
export const ready = () => known.ready;

export const voiceName = () => known.voices.find((item) => item.id === voice())?.name || 'The voice';
/** Why nothing can be heard, in words for a person. */
export const whySilent = () => (known.ready ? `${voiceName()} could not speak just now, so here are the words.` : 'FORM\'s voices are not on this computer yet, so here are the words. Run setup again to add them (206 MB).');

const PATIENCE = 60000, TRIES = 3; // a busy computer may need long for the first sentence
const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function read() { const answer = await fetch('/api/voices'); if (answer.ok) known = await answer.json(); }

/** One piece of speech as a WAV file, always in the chosen voice. It is asked for again when that fails, and never replaced by another voice. */
export async function wav(text, signal, pause = 1200) {
  for (let turn = 1; ; turn += 1) {
    const mine = new AbortController(), stop = () => mine.abort(), clock = setTimeout(stop, PATIENCE);
    signal?.addEventListener('abort', stop);
    try {
      const response = await fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice: voice() }), signal: mine.signal });
      if (!response.ok) throw new Error('The voice could not be made.');
      const file = await response.blob();
      if (!file.size) throw new Error('The voice could not be made.');
      return file;
    } catch (error) {
      if (signal?.aborted || turn >= TRIES) throw error;
    } finally { clearTimeout(clock); signal?.removeEventListener('abort', stop); }
    await rest(pause * turn);
    if (signal?.aborted) throw new Error('Stopped.');
  }
}

/** The text as one WAV file per piece, each made while the one before it plays. A piece that fails gives null. */
export async function* pieces(text, signal) {
  if (!known.ready) await read().catch(() => {}); // the voices may have been added since FORM was opened
  if (!known.ready) { yield { file: null, text, rest: text }; return; }
  const list = sentences(text);
  const make = (at) => (at < list.length ? wav(list[at], signal).catch(() => null) : null);
  let next = make(0);
  for (let at = 0; at < list.length; at++) {
    const file = await next;
    next = file && make(at + 1);
    yield { file, text: list[at], rest: list.slice(at).join(' ') };
    if (!file) return;
  }
}

/** The words on screen while the voice is not there. It takes as long as reading them does, so a lesson can go on. */
export class Captions {
  constructor() { this.left = 0; }
  get on() { return this.left > 0; }
  get paused() { return this.on && !this.timer; }
  draw(text, why, again) {
    document.querySelector('.voice-words')?.remove();
    this.box = make('<div class="voice-words" role="status"><p class="voice-words-why"></p><p class="voice-words-text"></p><button type="button">Try the voice again</button></div>');
    this.box.querySelector('.voice-words-why').textContent = why;
    this.box.querySelector('.voice-words-text').textContent = text;
    const button = this.box.querySelector('button');
    button.hidden = !again;
    button.addEventListener('click', () => { this.stop(); again(); });
    (document.querySelector('dialog[open]') || document.querySelector('#experience')).append(this.box); // an open dialog covers everything else
  }
  /** Said while the first sentence takes long. */
  waiting(text) { this.draw(text, `${voiceName()} is getting ready…`); }
  show(text, { again, done, pace = 1 }) {
    this.stop();
    this.draw(text, whySilent(), again);
    this.done = done;
    this.left = readingTime(text) / pace;
    this.go();
  }
  go() { this.since = performance.now(); this.timer = setTimeout(() => { const { done } = this; this.stop(); done(); }, this.left); }
  /** Pause or carry on. Returns true when it is now paused. */
  pause() {
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; this.left = Math.max(1, this.left - (performance.now() - this.since)); return true; }
    this.go();
    return false;
  }
  stop() { clearTimeout(this.timer); this.timer = 0; this.left = 0; this.box?.remove(); this.box = null; }
}
export const readingTime = (text) => 2500 + text.split(/\s+/).filter(Boolean).length * 380;

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
/** The switch in the menu. `say` reads one line aloud in the new voice. */
export async function installVoices({ before, say }) {
  const box = make('<div class="voice-choice" hidden><div class="sidebar-section-label" id="voiceChoiceLabel">VOICE</div><div class="voice-choice-list" role="radiogroup" aria-labelledby="voiceChoiceLabel"></div><p class="voice-choice-note" hidden></p></div>');
  before.before(box);
  const list = box.querySelector('.voice-choice-list'), note = box.querySelector('.voice-choice-note');
  const show = () => { for (const button of list.children) { const on = button.dataset.voice === voice(); button.setAttribute('aria-checked', String(on)); button.tabIndex = on ? 0 : -1; } };
  const pick = (id) => {
    chosen = id;
    try { localStorage.setItem(KEY, id); } catch (error) { /* the choice is optional */ }
    show();
    say(`Hello, I am ${known.voices.find((item) => item.id === id).name}. I will explain things to you.`);
  };
  async function load() {
    try { await read(); } catch (error) { return; }
    list.replaceChildren(...known.voices.map((item) => {
      const button = make('<button type="button" role="radio"><b></b><small></small></button>');
      button.dataset.voice = item.id;
      button.disabled = !known.ready;
      button.firstElementChild.textContent = item.name;
      button.lastElementChild.textContent = item.about;
      return button;
    }));
    note.hidden = known.ready;
    note.textContent = 'Run setup again to add these voices (206 MB). Until then, FORM shows the words instead.';
    box.hidden = !known.voices.length;
    show();
  }
  // The menu closes on a button press. Here it stays open, so the voices can be compared.
  list.addEventListener('click', (event) => { const id = event.target.closest('button')?.dataset.voice; if (id) { event.stopPropagation(); pick(id); } });
  list.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key], all = [...list.children], at = all.indexOf(document.activeElement);
    if (!step || at < 0 || !known.ready) return;
    event.preventDefault();
    const next = all[(at + step + all.length) % all.length];
    pick(next.dataset.voice);
    next.focus();
  });
  await load();
}
