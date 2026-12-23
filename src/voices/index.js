// FORM's own voices. They run on this computer, so every listener hears the same voice, with no account and no internet.
import { sentences } from './sentences.js';
const KEY = 'form-voice';
let known = { ready: false, voices: [] };
let chosen = '';
try { chosen = localStorage.getItem(KEY) || ''; } catch (error) { /* the choice is optional */ }

export const voice = () => (known.voices.some((item) => item.id === chosen) ? chosen : known.voices[0]?.id || 'heart');
export const ready = () => known.ready;
export const voiceName = () => known.voices.find((item) => item.id === voice())?.name || 'The storyteller';

/** One piece of speech as a WAV file. */
export async function wav(text, signal) {
  const response = await fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice: voice() }), signal });
  if (!response.ok) throw new Error('Natural voice unavailable.');
  const file = await response.blob();
  if (!file.size) throw new Error('Natural voice unavailable.');
  return file;
}

/** The text as one WAV file per piece, each made while the one before it plays. A piece that fails gives null. */
export async function* pieces(text, signal) {
  const list = known.ready ? sentences(text) : [text];
  const make = (at) => (at < list.length ? wav(list[at], signal).catch(() => null) : null);
  let next = make(0);
  for (let at = 0; at < list.length; at++) {
    const file = await next;
    next = file && make(at + 1);
    yield { file, text: list[at], rest: list.slice(at).join(' ') };
    if (!file) return;
  }
}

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
    try { const answer = await fetch('/api/voices'); if (!answer.ok) return; known = await answer.json(); } catch (error) { return; }
    list.replaceChildren(...known.voices.map((item) => {
      const button = make('<button type="button" role="radio"><b></b><small></small></button>');
      button.dataset.voice = item.id;
      button.disabled = !known.ready;
      button.firstElementChild.textContent = item.name;
      button.lastElementChild.textContent = item.about;
      return button;
    }));
    note.hidden = known.ready;
    note.textContent = 'Run setup again to add these voices (206 MB). Until then, FORM uses the voice of your computer or browser.';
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
