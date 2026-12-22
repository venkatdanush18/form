// Sounds made on the computer to match what an object really does. Nothing here is a recording.
// Rhythms follow the moving parts: see machines.js for how often each object strokes, chops or ticks.
// An object that makes no sound says so, and one FORM has no sound for says that too.
// Longer names are tried first, so "jet engine" is not read as only "jet".
import { lungs } from '../upgrades/breath.js';
const W = (words) => new RegExp(`\\b(?:${words.split('|').sort((a, b) => b.length - a.length).join('|')})s?\\b`, 'i');
const SILENT = 'silent';

const motor = (pitch, air = 0.05, whine = 0.03) => ({ tones: [[pitch, 'sawtooth', 0.05], [pitch * 2.02, 'sawtooth', 0.03], [pitch * 6.1, 'triangle', whine]], low: 2600, noise: [['bandpass', pitch * 9, 0.7, air]] });
const engine = (rate, body, rough = 0.5) => ({ strokes: true, beats: { every: 1 / rate, play: (sound, at, i) => sound.thump(at, body * (i % 2 ? 1 : 1.12), body * 0.6, 0.07, rough) }, noise: [['lowpass', 420, 0.6, 0.05]] });
const blades = (rate, hum = 0) => ({ noise: [['bandpass', 420, 0.5, 0.2]], chop: [rate, 0.45], tones: hum ? [[hum, 'sine', 0.03], [hum * 2, 'sine', 0.02]] : [] });
const ticks = (every, pitch) => ({ beats: { every, play: (sound, at, i) => sound.click(at, i % 2 ? pitch * 0.82 : pitch, 0.4) } });

/** First match wins. The object's name decides, and its parts are only used when the name says nothing. */
export const RECIPES = [
  ['heartbeat', 'heartbeat, lub and dub', /\bheart(?!h)/i, { heart: true }],
  ['breath', 'breathing', W('lung|respiratory system|trachea|bronch\\w*'), { breath: true }],
  ['body', 'heartbeat and breathing', W('human body|whole body|human anatomy|circulatory system|cardiovascular system'), { heart: true, breath: true }],
  [SILENT, '', W('skeleton|skull|bone|brain|kidney|liver|spine|teeth|tooth|muscle|eye|ear|skin|stomach'), null],
  [SILENT, '', W('chair|armchair|sofa|couch|table|desk|bookshelf|shelf|bed|cupboard|wardrobe|bottle|cup|mug|plate|book|pencil|pen|shoe|statue|house|tower|bridge|pyramid|battery|lamp|light bulb|telescope|microscope|glasses|umbrella|backpack|ladder|hammer|spanner|screwdriver|scissors|knife|vase'), null],
  ['microwave', 'microwave oven hum and fan', W('microwave'), { tones: [[100, 'triangle', 0.11], [200, 'sine', 0.05], [300, 'sine', 0.03]], low: 900, noise: [['bandpass', 650, 0.4, 0.09]] }],
  ['toaster', 'heating wires and timer', W('toaster|electric heater|space heater'), { tones: [[100, 'sine', 0.05], [200, 'sine', 0.02]], ...ticks(0.5, 2100) }],
  ['sewing', 'needle and motor', W('sewing machine'), { ...motor(70, 0.03), beats: { every: 0.11, play: (sound, at, i) => sound.click(at, i % 2 ? 900 : 1300, 0.55) } }],
  ['drill', 'drill motor and gears', W('drill|driver drill|angle grinder|circular saw|jigsaw|chainsaw|power tool|router|sander'), motor(165, 0.12, 0.07)],
  ['blender', 'fast motor and blades', W('blender|food processor|coffee grinder|juicer|mixer'), motor(210, 0.18, 0.05)],
  ['vacuum', 'suction and motor', W('vacuum cleaner|vacuum|hoover(?! dam)|hair ?dryer|leaf blower|hand dryer'), { ...motor(240, 0.05, 0.04), noise: [['bandpass', 1500, 0.35, 0.28]] }],
  ['washing', 'drum turning and water', W('washing machine|dishwasher|tumble dryer'), { tones: [[50, 'triangle', 0.08], [100, 'sine', 0.05]], low: 700, noise: [['bandpass', 520, 0.5, 0.17]], chop: [1.1, 0.7] }],
  ['fridge', 'compressor hum', W('fridge|refrigerator|freezer|air conditioner|transformer|power supply'), { tones: [[100, 'sine', 0.12], [200, 'sine', 0.05], [50, 'triangle', 0.05]], low: 500, noise: [['lowpass', 300, 0.4, 0.04]] }],
  ['drone', 'four spinning propellers', W('drone|quadcopter|multirotor'), { tones: [[178, 'sawtooth', 0.05], [184, 'sawtooth', 0.05], [189, 'sawtooth', 0.04], [360, 'sawtooth', 0.03]], low: 3000, noise: [['bandpass', 1300, 0.5, 0.09]] }],
  ['helicopter', 'rotor blades', W('helicopter'), { beats: { every: 0.075, play: (sound, at) => sound.thump(at, 82, 48, 0.06, 0.9) }, tones: [[620, 'sawtooth', 0.012]], low: 1800, noise: [['lowpass', 700, 0.5, 0.1]] }],
  ['jet', 'jet engine', W('jet|jet engine|turbojet|turbofan|airliner|rocket|aeroplane|airplane|aircraft|gas turbine'), { tones: [[1240, 'sine', 0.018], [2480, 'sine', 0.007]], low: 5000, noise: [['lowpass', 900, 0.4, 0.42], ['bandpass', 2600, 0.7, 0.05]] }],
  ['motorcycle', 'motorcycle engine', W('motorcycle|motorbike|moped|scooter|lawn ?mower'), engine(15, 92, 0.7)],
  ['electric-car', 'electric motor whine', /\b(?:electric (?:\w+ )?(?:car|truck|van|bus|scooter|motorcycle|vehicle)|tesla(?! coil)(?: (?:\w+ ){0,2}(?:car|truck|roadster)| model \w+)?|tram|electric motor|servo)s?\b/i, { tones: [[320, 'sine', 0.05], [960, 'sine', 0.025], [80, 'triangle', 0.04]], low: 2600, noise: [['lowpass', 500, 0.5, 0.06]] }],
  ['bicycle', 'chain and tires while pedalling', W('bicycle|bike'), { noise: [['lowpass', 520, 0.5, 0.09], ['bandpass', 2300, 1.2, 0.05]], tones: [[55, 'triangle', 0.02]], chop: [2.5, 0.55] }],
  ['engine', 'engine running', W('car|engine|truck|lorry|bus|tractor|van|jeep|vehicle|v8|excavator|bulldozer|diesel generator|boat|ship|tank'), engine(24, 74, 0.5)],
  ['train', 'wheels over rail joints', W('train|locomotive|railway'), { beats: { every: 0.42, play: (sound, at, i) => { sound.thump(at, 130, 70, 0.07, 0.8); if (i % 2) sound.thump(at + 0.11, 118, 64, 0.07, 0.7); } }, noise: [['lowpass', 520, 0.5, 0.14]] }],
  ['wind-turbine', 'blades passing', W('wind turbine|windmill'), { noise: [['bandpass', 380, 0.5, 0.26]], chop: [0.75, 0.85], tones: [[110, 'sine', 0.02]] }],
  ['fan', 'air pushed by blades', W('fan|ventilator|propeller|hovercraft'), blades(11, 100)],
  ['water', 'moving water', W('dam|water ?wheel|water pump|pump|waterfall|fountain|river|hydro\\w*|tap|faucet|toilet|shower|submarine'), { noise: [['lowpass', 700, 0.4, 0.26], ['bandpass', 1900, 0.8, 0.07]], drift: 0.35 }],
  ['plant', 'turbine hall hum', W('reactor|nuclear \\w+|power plant|power station|steam turbine|turbine|generator|factory'), { tones: [[50, 'triangle', 0.09], [100, 'sine', 0.08], [150, 'sine', 0.03]], low: 800, noise: [['bandpass', 780, 0.4, 0.1]] }],
  ['steam', 'steam and pistons', W('steam engine|steam locomotive'), { noise: [['bandpass', 1400, 0.4, 0.3]], chop: [3.2, 0.95] }],
  ['clock', 'ticking', W('clock|watch|metronome|pocket watch|wristwatch'), ticks(0.5, 2600)],
  ['bell', 'bell ringing', W('bell|gong|chime|triangle'), { beats: { every: 2.6, play: (sound, at) => sound.ring(at, [420, 840, 1250, 1690, 2510], 2.4) } }],
  ['piano', 'piano notes', W('piano|keyboard instrument|xylophone|music box'), { beats: { every: 0.55, play: (sound, at, i) => sound.ring(at, [1, 2, 3].map((n) => [262, 330, 392, 523][i % 4] * n), 1.1) } }],
  ['guitar', 'plucked strings', W('guitar|violin|harp|cello|ukulele|sitar'), { beats: { every: 0.5, play: (sound, at, i) => sound.ring(at, [1, 2, 3, 4].map((n) => [110, 147, 196, 247][i % 4] * n), 0.9) } }],
  ['computer', 'cooling fan', W('computer|laptop|server|games? console|projector|3d printer|printer'), { noise: [['bandpass', 700, 0.4, 0.09]], tones: [[230, 'sine', 0.012]] }],
  ['robot', 'servo motors', W('robot|robot arm|robotic arm|cnc machine'), { tones: [[290, 'triangle', 0.05], [580, 'triangle', 0.025]], low: 2200, chop: [1.3, 0.8], noise: [['bandpass', 1600, 0.8, 0.03]] }],
  ['fire', 'fire and crackle', W('fire|campfire|fireplace|stove|candle|furnace|volcano'), { noise: [['lowpass', 380, 0.5, 0.2]], drift: 0.5, beats: { every: 0.16, play: (sound, at) => { if (Math.random() < 0.55) sound.click(at + Math.random() * 0.12, 1200 + Math.random() * 2600, Math.random() * 0.5); } } }],
  ['camera', 'camera shutter', W('camera'), { beats: { every: 2, play: (sound, at) => { sound.click(at, 1700, 0.6); sound.click(at + 0.07, 1100, 0.6); } } }],
];
const BY_PART = [[W('engine|cylinder block|crankshaft'), 'engine'], [W('compressor'), 'fridge'], [W('water pump|pump'), 'water'], [W('propeller|fan|fan blade'), 'fan'], [W('electric motor|motor'), 'electric-car']];

/** What an object sounds like: { key, label, recipe }. recipe is null for silent and unknown objects. */
export function soundFor(name, partNames = []) {
  const found = (text) => {
    // The last word names the thing: a desk fan is a fan. When two end together the longer one wins,
    // so a steam engine is steam and an electric car is electric.
    let best = null;
    for (const [key, label, pattern, recipe] of RECIPES) {
      const match = [...text.matchAll(new RegExp(pattern, 'gi'))].at(-1);
      if (!match) continue;
      const end = match.index + match[0].length;
      if (!best || end > best.end || (end === best.end && match[0].length > best.size)) best = { key, label, recipe, end, size: match[0].length };
    }
    return best;
  };
  const direct = found(String(name || ''));
  if (direct) return { key: direct.key, label: direct.label, recipe: direct.recipe };
  for (const [pattern, key] of BY_PART) if (partNames.some((part) => pattern.test(part))) { const [, label, , recipe] = RECIPES.find(([item]) => item === key); return { key, label: `${label}, chosen from its parts`, recipe }; }
  return { key: 'unknown', label: '', recipe: null };
}

/** For a machine nobody recorded: said to be a stand-in, never passed off as its own sound. */
export const ANY_MACHINE = { key: 'machine', label: 'an ordinary electric motor, because FORM has no recording of this machine', recipe: motor(98, 0.04, 0.015) };

export class ObjectSound {
  constructor(context, recipe, output = context.destination) {
    this.context = context;
    this.recipe = recipe;
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.duck = context.createGain();
    const limit = context.createDynamicsCompressor();
    this.master.connect(this.duck).connect(limit).connect(output);
    this.body = context.createGain();
    this.body.connect(this.master);
    this.tones = [];
    this.next = context.currentTime + 0.1;
    this.count = 0;
    this.speed = 1;
    const frames = context.sampleRate * 2;
    this.hiss = context.createBuffer(1, frames, context.sampleRate);
    const samples = this.hiss.getChannelData(0);
    for (let i = 0; i < frames; i += 1) samples[i] = Math.random() * 2 - 1;
    const low = context.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = recipe.low || 3000;
    low.connect(this.body);
    for (const [frequency, type, level] of recipe.tones || []) {
      const tone = context.createOscillator(), gain = context.createGain();
      tone.type = type;
      tone.frequency.value = frequency;
      gain.gain.value = level;
      tone.connect(gain).connect(low);
      tone.start();
      this.tones.push([tone, frequency]);
    }
    for (const [type, frequency, q, level] of recipe.noise || []) this.air(type, frequency, q, level).connect(this.body);
    if (recipe.breath) { this.lungs = context.createGain(); this.lungs.gain.value = 0; this.air('bandpass', 620, 0.6, 0.5).connect(this.lungs); this.lungs.connect(this.master); }
    if (recipe.chop) {
      // Blades and drums are heard as air that swells and fades as they pass.
      const [rate, depth] = recipe.chop;
      this.body.gain.value = 1 - depth / 2;
      this.chopper = context.createOscillator();
      this.chopping = context.createGain();
      this.chopper.frequency.value = rate;
      this.chopping.gain.value = depth / 2;
      this.chopper.connect(this.chopping).connect(this.body.gain);
      this.chopper.start();
    }
  }

  air(type, frequency, q, level) {
    const source = this.context.createBufferSource(), filter = this.context.createBiquadFilter(), gain = this.context.createGain();
    source.buffer = this.hiss;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = level;
    source.connect(filter).connect(gain);
    source.start();
    return gain;
  }

  envelope(at, attack, length, level) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(this.master);
    return gain;
  }

  /** A soft knock whose pitch falls, with a little muffled noise so small speakers can play it. */
  thump(at, from, to, length, level = 1) {
    const { context } = this;
    const start = Math.max(at, context.currentTime);
    const tone = context.createOscillator(), out = this.envelope(start, 0.012, length + 0.06, 0.6 * level);
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    tone.connect(out);
    tone.start(start);
    tone.stop(start + length + 0.1);
    this.burst(start, from * 2.4, 0.8, length * 0.8, 0.5 * level);
  }

  burst(at, frequency, q, length, level) {
    const source = this.context.createBufferSource(), filter = this.context.createBiquadFilter();
    source.buffer = this.hiss;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(this.envelope(at, 0.008, length, level));
    source.start(at, Math.random());
    source.stop(at + length + 0.05);
  }

  click(at, frequency, level) { this.burst(Math.max(at, this.context.currentTime), frequency, 3, 0.04, level * 2.4); }

  ring(at, partials, length) {
    partials.forEach((frequency, i) => {
      const tone = this.context.createOscillator();
      tone.frequency.value = frequency;
      tone.connect(this.envelope(at, 0.005, length / (1 + i * 0.35), 0.22 / (i + 1)));
      tone.start(at);
      tone.stop(at + length + 0.05);
    });
  }

  // S1 is lower and longer than S2.
  lub() { this.thump(this.context.currentTime, 96, 52, 0.13, 1); }
  dub() { this.thump(this.context.currentTime, 128, 74, 0.08, 0.75); }

  /**
   * phase is the heart's place in the beat, so the sound and the moving valves agree. beat says how the
   * machine is running: { count, rate, locked, level }. count goes up by one with each stroke or blade that
   * passes on screen. When locked, the sound follows it; otherwise it plays at the real rate.
   */
  tick(speed, phase, time, talking, beat = {}) {
    const { context, recipe } = this;
    const { count = null, rate = 0, locked = false, level = 1, slowed = false } = beat;
    const now = context.currentTime;
    this.speed = speed;
    this.duck.gain.setTargetAtTime((talking ? 0.22 : 1) * level, now, level ? 0.18 : 0.06);
    // A machine starts low and rises to its speed, as the picture does.
    for (const [tone, frequency] of this.tones) tone.frequency.setTargetAtTime(frequency * speed * (0.45 + 0.55 * level), now, 0.1);
    if (recipe.heart) {
      const passed = (mark) => this.phase != null && (this.phase <= phase ? this.phase < mark && phase >= mark : this.phase < mark || phase >= mark);
      if (level && passed(0.16)) this.lub();
      if (level && passed(0.48)) this.dub();
      this.phase = phase;
    }
    if (this.lungs) {
      // Air is heard while it moves: loudest in the middle of a breath and quiet when the lungs are full or empty.
      const flow = Math.abs(lungs(time + 0.05) - lungs(time - 0.05)) * 10;
      this.lungs.gain.setTargetAtTime(flow * (lungs(time + 0.05) > lungs(time) ? 0.51 : 0.34), now, 0.05);
    }
    if (recipe.chop) {
      const [usual, depth] = recipe.chop;
      this.chopping.gain.setTargetAtTime(locked ? 0 : depth / 2, now, 0.03);
      if (!locked) { this.chopper.frequency.setTargetAtTime((rate || usual) * speed, now, 0.1); this.body.gain.setTargetAtTime(1 - depth / 2, now, 0.05); }
      else this.body.gain.setTargetAtTime(1 - depth / 2 + depth / 2 * Math.cos(count * Math.PI * 2), now, 0.015);
    } else if (recipe.drift) this.body.gain.setTargetAtTime(1 + Math.sin(time * 1.3) * Math.sin(time * 0.47) * recipe.drift, now, 0.2);
    else this.body.gain.setTargetAtTime(slowed ? 0.45 : 1, now, 0.2);
    if (!recipe.beats) return;
    if (locked) {
      const stroke = Math.floor(count);
      if (level && this.stroke != null && stroke > this.stroke) recipe.beats.play(this, now, stroke);
      this.stroke = stroke;
      this.next = now + 0.02;
      return;
    }
    this.stroke = null;
    if (this.next < now) this.next = now + 0.02;
    while (this.next < now + 0.12) { if (level) recipe.beats.play(this, this.next, this.count); this.count += 1; this.next += (rate ? 1 / rate : recipe.beats.every) / speed; }
  }

  volume(value) { this.master.gain.setTargetAtTime(value, this.context.currentTime, 0.15); }
}
