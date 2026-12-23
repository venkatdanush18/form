// Quiet film sound for the big moments: the titles, a cloth that slides off a new object, and the lights coming up.
// It is made here from plain tones, so there is no file to download and no licence to follow. One switch in the menu turns it off.
const KEY = 'form-film-sound', RUSH = 1.9; // seconds
let on = true, context = null, noise = null;
try { on = localStorage.getItem(KEY) !== 'off'; } catch (error) { /* stays on */ }

export const soundOn = () => on;
export function setSound(value) {
  on = value;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (error) { /* only for this visit then */ }
  if (!on) { context?.close(); context = noise = null; }
}

/** Opens the sound and makes the rush of cloth. It takes a tenth of a second, so it is done while the picture stands still. */
export function ready() {
  if (!on || !navigator.userActivation?.hasBeenActive) return;
  try {
    context ||= new AudioContext();
    if (context.state === 'suspended') context.resume();
    if (noise) return;
    noise = context.createBuffer(1, context.sampleRate * RUSH, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  } catch (error) { console.warn('The film sound could not start.', error); }
}

/** The rush of cloth that is pulled away, and the click of each row of lamps. */
function unveil() {
  ready();
  const now = context.currentTime, long = RUSH;
  const rush = context.createBufferSource(), band = context.createBiquadFilter(), level = context.createGain();
  rush.buffer = noise;
  Object.assign(band, { type: 'bandpass' });
  band.Q.value = 0.7;
  band.frequency.setValueAtTime(380, now + 0.9);
  band.frequency.exponentialRampToValueAtTime(2300, now + 1.9);
  level.gain.setValueAtTime(0.0001, now + 0.9);
  level.gain.exponentialRampToValueAtTime(0.09, now + 1.6);
  level.gain.exponentialRampToValueAtTime(0.0001, now + 0.9 + long);
  rush.connect(band).connect(level).connect(context.destination);
  rush.start(now + 0.9);
  for (let row = 0; row < 4; row += 1) {
    const at = now + 1.95 + row * 0.22, tone = context.createOscillator(), click = context.createGain();
    tone.frequency.setValueAtTime(190 - row * 18, at);
    tone.frequency.exponentialRampToValueAtTime(48, at + 0.12);
    click.gain.setValueAtTime(0.12 - row * 0.02, at);
    click.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    tone.connect(click).connect(context.destination);
    tone.start(at); tone.stop(at + 0.25);
  }
}

const CHORDS = { titles: [55, 110, 164.8, 220], reveal: [73.4, 146.8, 220, 293.7, 440] };

/** Plays only after the person has touched FORM once, because browsers keep a page silent until then. */
export function play(moment) {
  if (!on || !navigator.userActivation?.hasBeenActive) return;
  try {
    context ||= new AudioContext();
    if (context.state === 'suspended') context.resume();
    if (moment === 'cover') { unveil(); return; }
    const now = context.currentTime, long = moment === 'titles' ? 3.4 : 3, out = context.createGain(), soft = context.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.setValueAtTime(180, now);
    soft.frequency.exponentialRampToValueAtTime(1700, now + long * 0.45);
    soft.frequency.exponentialRampToValueAtTime(240, now + long);
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.07, now + long * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, now + long);
    soft.connect(out).connect(context.destination);
    CHORDS[moment].forEach((pitch, i) => {
      const tone = context.createOscillator(), level = context.createGain();
      tone.type = i < 2 ? 'triangle' : 'sine';
      tone.frequency.value = pitch;
      tone.detune.value = i % 2 ? 5 : -5;
      level.gain.value = 0.5 / (i + 1);
      tone.connect(level).connect(soft);
      tone.start(now);
      tone.stop(now + long + 0.1);
      if (i === 0) tone.onended = () => out.disconnect();
    });
  } catch (error) { console.warn('The film sound could not play.', error); }
}
