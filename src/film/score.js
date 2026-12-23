// The sound of a story film: music, the object's own sound and the storyteller, mixed into one track.
// The music is written here from plain tones, so there is no licence to follow. It makes way while someone speaks.
import { ObjectSound } from '../teacher/sound.js';
import { SQUEEZE } from '../teacher/flow.js';
import { BEAT } from './timeline.js';

const RATE = 48000, pitch = (note) => 440 * 2 ** ((note - 69) / 12);
const Dm = [38, 50, 57, 62, 65], Bb = [34, 46, 53, 58, 65], F = [41, 48, 57, 60, 65], C = [36, 48, 55, 60, 64], Gm = [31, 43, 55, 58, 62], D = [38, 50, 57, 66, 69, 74];
const JOURNEY = [Bb, F, C, Gm, Dm, F, C], BRIGHT = { hook: 240, title: 900, person: 700, dive: 900, parts: 1100, join: 1400, step: 1200, turn: 1200, end: 1700 };

/** shots: from timeline(). voices: one { buffer, skip } for each line, or null. */
export async function score({ shots, length, voices, recipe, clicks = [], cutsAt = [] }) {
  const context = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
  const gain = (value) => { const node = context.createGain(); node.gain.value = value; return node; };
  const filter = (type, frequency, more = {}) => { const node = context.createBiquadFilter(); node.type = type; node.frequency.value = frequency; if (more.q) node.Q.value = more.q; if (more.gain) node.gain.value = more.gain; return node; };
  const side = (value) => { const node = context.createStereoPanner(); node.pan.value = value; return node; };
  const limit = context.createDynamicsCompressor();
  limit.threshold.value = -9; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.18;
  limit.connect(context.destination);
  const master = gain(0.95), room = context.createConvolver(), echo = context.createBuffer(2, RATE * 2.6, RATE);
  master.connect(limit);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = echo.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < data.length; i += 1) { const at = i / data.length; low += ((Math.random() * 2 - 1) - low) * (0.5 - 0.42 * at); data[i] = low * (1 - at) ** 3; }
  }
  room.buffer = echo;
  room.connect(gain(0.5)).connect(master);
  const noise = context.createBuffer(1, RATE * 4, RATE);
  noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });

  // ---- Warm chords, two to a scene. They open up as the story does.
  const chords = [];
  let step = 0;
  for (const shot of shots) {
    const beats = Math.round((shot.to - shot.from) / BEAT);
    const list = shot.id === 'hook' ? [Dm, Bb] : shot.still ? [Dm] : shot.id === 'title' ? [F, C] : shot.id === 'person' ? [Dm, Bb] : shot.id === 'dive' ? [Dm] : shot.id === 'turn' ? [Bb, F, C] : shot.id === 'end' ? [Bb, C, D, D] : beats > 6 ? [JOURNEY[step++ % 7], JOURNEY[step++ % 7]] : [JOURNEY[step++ % 7]];
    list.forEach((notes, i) => chords.push({ from: shot.from + Math.round(beats * i / list.length) * BEAT, to: shot.from + Math.round(beats * (i + 1) / list.length) * BEAT, notes, shot }));
  }
  const pluck = (at, note, level, where) => {
    const soft = filter('lowpass', 4200), out = gain(0), place = side(where);
    soft.frequency.setValueAtTime(4200, at); soft.frequency.exponentialRampToValueAtTime(600, at + 0.25);
    out.gain.setValueAtTime(0, at); out.gain.linearRampToValueAtTime(level, at + 0.004); out.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    for (const [type, up] of [['triangle', 0], ['sine', 12]]) { const tone = context.createOscillator(); tone.type = type; tone.frequency.value = pitch(note + up); tone.connect(soft); tone.start(at); tone.stop(at + 0.45); }
    soft.connect(out).connect(place).connect(master); place.connect(room);
  };
  chords.forEach(({ from, to, notes, shot }, i) => {
    const soft = filter('lowpass', 400, { q: 0.6 }), out = gain(0), start = Math.max(0, from - 0.03), bright = shot.still ? 160 : BRIGHT[shot.id];
    soft.frequency.setValueAtTime(bright * 0.6, from); soft.frequency.linearRampToValueAtTime(bright * 1.5, to);
    out.gain.setValueAtTime(0, start); out.gain.linearRampToValueAtTime(0.055, from + (i ? 0.12 : 0.9)); out.gain.setValueAtTime(0.055, Math.max(from + 0.95, to - 0.12)); out.gain.linearRampToValueAtTime(0, to + 0.22);
    soft.connect(out); out.connect(master); out.connect(room);
    notes.forEach((note, k) => [-6, 6].forEach((cents, j) => {
      const tone = context.createOscillator();
      tone.type = k ? 'sawtooth' : 'triangle'; tone.frequency.value = pitch(note); tone.detune.value = cents;
      tone.connect(gain(k ? 0.55 : 2.2)).connect(side((j ? 0.5 : -0.5) * (k ? 1 : 0))).connect(soft);
      tone.start(start); tone.stop(to + 0.3);
    }));
    if (shot.id === 'hook' || shot.still || from >= length - 4.5) return;
    const run = [...notes.slice(1), notes[2] + 12, notes[1] + 12], order = [0, 2, 3, 4, 5, 3, 2, 4];
    for (let k = 0; k < Math.round((to - from) / BEAT) * 4; k += 1) pluck(from + k * BEAT / 4, run[order[k % 8] % run.length] + 12, (k % 4 ? 0.045 : 0.075), k % 2 ? 0.45 : -0.45);
  });

  // ---- A deep hit where the story turns, and a breath of air that leads into it
  const hit = (at, level) => {
    const tone = context.createOscillator(), out = gain(0), air = context.createBufferSource(), soft = filter('lowpass', 3800), puff = gain(0);
    tone.frequency.setValueAtTime(110, at); tone.frequency.exponentialRampToValueAtTime(34, at + 0.5);
    out.gain.setValueAtTime(0, at); out.gain.linearRampToValueAtTime(0.85 * level, at + 0.006); out.gain.exponentialRampToValueAtTime(0.0001, at + 1.3);
    tone.connect(out).connect(master); tone.start(at); tone.stop(at + 1.4);
    air.buffer = noise; soft.frequency.setValueAtTime(3800, at); soft.frequency.exponentialRampToValueAtTime(140, at + 0.7);
    puff.gain.setValueAtTime(0.34 * level, at); puff.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    air.connect(soft).connect(puff); puff.connect(master); puff.connect(room); air.start(at); air.stop(at + 1);
  };
  const rise = (from, to, level) => {
    const air = context.createBufferSource(), band = filter('bandpass', 300, { q: 1.4 }), out = gain(0.0001);
    from = Math.max(0, from); air.buffer = noise; air.loop = true;
    band.frequency.setValueAtTime(300, from); band.frequency.exponentialRampToValueAtTime(5200, to);
    out.gain.setValueAtTime(0.0001, from); out.gain.exponentialRampToValueAtTime(level, to - 0.02); out.gain.linearRampToValueAtTime(0, to + 0.03);
    air.connect(band).connect(out); out.connect(master); out.connect(room); air.start(from); air.stop(to + 0.05);
  };
  for (const shot of shots) {
    const strong = { title: 1.1, person: 0.5, dive: 0.5, join: 0.4, turn: 0.7, end: 0.8 }[shot.id];
    if (strong && !shot.still) { hit(shot.from, strong); if (shot.id !== 'dive') rise(shot.from - 1.6, shot.from, 0.17); } else if (shot.id === 'step') hit(shot.from, 0.3);
  }

  // ---- A soft knock for every part that finds its place, and a breath of air for every close-up
  const knock = (at, level, note) => {
    const tone = context.createOscillator(), out = gain(0), air = context.createBufferSource(), band = filter('bandpass', 1900, { q: 2 }), puff = gain(0);
    tone.type = 'triangle'; tone.frequency.setValueAtTime(pitch(note) * 1.5, at); tone.frequency.exponentialRampToValueAtTime(pitch(note), at + 0.05);
    out.gain.setValueAtTime(0, at); out.gain.linearRampToValueAtTime(0.32 * level, at + 0.003); out.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    tone.connect(out).connect(master); out.connect(room); tone.start(at); tone.stop(at + 0.25);
    air.buffer = noise; puff.gain.setValueAtTime(0.4 * level, at); puff.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    air.connect(band).connect(puff).connect(master); air.start(at); air.stop(at + 0.06);
  };
  clicks.forEach((at, i) => knock(at, clicks.length > 14 ? 0.5 : 0.9, 50 + [0, 3, 7, 10][i % 4]));
  for (const at of cutsAt) rise(at - 0.35, at, 0.07);

  // ---- The object's own sound, louder where it is the star
  const lines = shots.flatMap((shot) => shot.lines);
  if (recipe) {
    const own = gain(0), shaped = context.createWaveShaper();
    // Small speakers cannot play deep knocks, so they also get the upper tones of them.
    shaped.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(9 * x) + 0.5 * Math.tanh(9 * x) ** 2; });
    shaped.oversample = '4x';
    own.connect(master); own.connect(room);
    if (recipe.heart || recipe.beats) own.connect(shaped).connect(filter('highpass', 230)).connect(filter('lowpass', 1000)).connect(gain(recipe.heart ? 1.1 : 0.25)).connect(master);
    const sound = new ObjectSound(context, recipe, own);
    sound.master.gain.value = 1;
    for (const shot of shots) own.gain.setTargetAtTime(shot.still ? 0 : { hook: 0.95, title: 0.9, person: 0.4, dive: 0.6, parts: 0.35, join: 0.4, step: 0.6, turn: 0.4, end: 0.45 }[shot.id], shot.from, shot.still ? 0.02 : 0.12);
    own.gain.setTargetAtTime(0, Math.max(0, length - 1.8), 0.4);
    const silent = (at) => shots.some((shot) => shot.still && at >= shot.from - 0.01 && at < shot.to - 0.01);
    if (recipe.heart) for (let at = 0.004; at < length - 1.5; at += BEAT) { if (silent(at)) continue; sound.thump(at, 96, 48, 0.15, 1); sound.thump(at + (SQUEEZE[1] - SQUEEZE[0]) * BEAT, 128, 70, 0.09, 0.75); }
    if (recipe.beats) for (let at = 0.05, i = 0; at < length - 1.5; at += recipe.beats.every, i += 1) recipe.beats.play(sound, at, i);
  }

  // ---- The storyteller: a little warmth, a little room, and the music steps back
  if (voices) {
    const enter = filter('highpass', 75), press = context.createDynamicsCompressor(), out = gain(1.75);
    press.threshold.value = -20; press.ratio.value = 3;
    enter.connect(filter('lowshelf', 190, { gain: 2.5 })).connect(filter('highshelf', 6500, { gain: 2 })).connect(press).connect(out);
    out.connect(limit); out.connect(gain(0.1)).connect(room);
    lines.forEach((line, i) => {
      const source = context.createBufferSource();
      source.buffer = voices[i].buffer; source.connect(enter); source.start(line.from, voices[i].skip, line.to - line.from);
      master.gain.setTargetAtTime(0.34, Math.max(0, line.from - 0.15), 0.09); master.gain.setTargetAtTime(0.95, line.to + 0.08, 0.2);
    });
  }
  master.gain.setTargetAtTime(0, Math.max(0, length - 1.6), 0.4);
  const mixed = await context.startRendering();
  // As loud as other videos, measured where there is sound. Peaks are rounded off, so that no player distorts them.
  const sides = [mixed.getChannelData(0), mixed.getChannelData(1)], block = RATE * 0.4, powers = [];
  for (let from = 0; from + block <= mixed.length; from += block) { let sum = 0; for (const data of sides) for (let i = from; i < from + block; i += 4) sum += data[i] ** 2; powers.push(sum * 4 / block / 2); }
  const heard = powers.filter((power) => power > 1e-4), level = Math.sqrt(heard.reduce((sum, power) => sum + power, 0) / (heard.length || 1)), scale = level ? Math.min(4, 0.16 / level) : 1;
  const round = (x) => { const size = Math.abs(x); return size < 0.6 ? x : Math.sign(x) * (0.6 + 0.28 * Math.tanh((size - 0.6) / 0.28)); };
  for (const data of sides) for (let i = 0; i < data.length; i += 1) data[i] = round(data[i] * scale);
  return mixed;
}

/** Where the words begin and end inside a recording, so that captions follow the voice and not the silence around it. */
export function spokenPart(buffer) {
  const data = buffer.getChannelData(0), loud = 0.012;
  let from = 0, to = data.length - 1;
  while (from < to && Math.abs(data[from]) < loud) from += 1;
  while (to > from && Math.abs(data[to]) < loud) to -= 1;
  const skip = Math.max(0, from / buffer.sampleRate - 0.04);
  return { buffer, skip, length: Math.min(buffer.duration, to / buffer.sampleRate + 0.12) - skip };
}
export const decoder = () => { const context = new OfflineAudioContext(1, 1, RATE); return (data) => context.decodeAudioData(data); };
