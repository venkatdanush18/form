// What FORM knows about how real objects move: typical speeds, which parts turn, slide or swing, and
// how they are tied together. Speeds are typical figures for teaching, not measurements of one product.
// Anything not covered here keeps still, and FORM says so.
import { soundFor } from '../teacher/sound.js';

/** The fastest a part turns on screen, in turns a second. Faster than this only looks like flicker. */
const SHOWN = 2, FASTEST = 5;

// rpm: typical speed of the main part. main: that part. per: sounds in one turn (blades passing, strokes).
// road: how far the gears slow the wheels. ratio: parts that turn at another speed than the main part.
const BY_SOUND = {
  microwave: { rpm: 6, main: /turntable/i, what: 'turntable', ratio: [[/fan/i, 20], [/stirrer/i, 5]] },
  sewing: { rpm: 270, cap: 4.5, per: 2, what: 'needle', unit: 'stitches', strokes: true },
  drill: { rpm: 1500, main: /chuck|bit|disc|blade/i, what: 'chuck', ratio: [[/rotor|armature|fan|commutator/i, 2]], note: 'The motor really turns many times faster than the chuck, and gears slow it down.' },
  blender: { rpm: 18000, main: /blade/i, what: 'blades' },
  vacuum: { rpm: 30000, main: /fan|impeller|rotor/i, what: 'suction fan', ratio: [[/brush|beater/i, 0.5]], roll: false, note: 'The brush roll really turns much more slowly than the fan.' },
  washing: { rpm: 50, main: /drum|basket|agitator/i, what: 'drum', per: 1, drum: true, ratio: [[/motor|rotor|pulley/i, 4]] },
  fridge: { rpm: 2900, main: /crank|rotor/i, what: 'compressor', strokes: true },
  drone: { rpm: 6000, main: /propeller|rotor|blade/i, what: 'propellers' },
  helicopter: { rpm: 400, main: /main rotor|rotor blade|blade/i, what: 'main rotor', per: 2, ratio: [[/tail/i, 2.5]], roll: false, note: 'The tail rotor really turns about five times faster than the main rotor.' },
  jet: { rpm: 5000, main: /fan/i, what: 'fan', turbine: true, roll: false, ratio: [[/high[- ]pressure|\bhp\b|core/i, 2.8]], note: 'The high-pressure parts are on their own shaft and turn almost three times faster than the fan.' },
  motorcycle: { rpm: 1000, main: /crankshaft/i, what: 'crankshaft', cap: 2.5, engine: 2, road: 1 / 5, strokes: true },
  'electric-car': { rpm: 3000, main: /rotor|motor shaft/i, what: 'motor', road: 1 / 9 },
  bicycle: { rpm: 75, main: /chainring|crank/i, what: 'pedals', per: 2, pedals: true },
  engine: { rpm: 800, main: /crankshaft/i, what: 'crankshaft', cap: 2.5, engine: 4, road: 1 / 4, strokes: true },
  train: { rpm: 300, main: /wheel/i, what: 'wheels', road: 1 },
  'wind-turbine': { rpm: 15, main: /blade|hub|rotor/i, what: 'blades', per: 3, ratio: [[/high[- ]speed|generator|fast/i, 90]], note: 'The high-speed shaft really turns about 90 times faster than the blades. Here it is shown 20 times faster.' },
  fan: { rpm: 1250, main: /blade|fan|propeller/i, what: 'blades' },
  water: { rpm: 1450, main: /impeller|turbine|rotor/i, what: 'impeller', strokes: true },
  plant: { rpm: 3000, main: /turbine/i, what: 'turbine', turbine: true },
  steam: { rpm: 96, main: /flywheel|crank/i, what: 'flywheel', per: 2, strokes: true, road: 1 },
  clock: { rpm: 1, main: /escape|second|fourth/i, what: 'second hand', clock: true },
  computer: { rpm: 1500, main: /fan/i, what: 'fan' },
};
// Objects whose own name says more than their sound does.
const BY_NAME = [
  [/\bnuclear\b|\breactor\b|\bpwr\b/i, { rpm: 1800, main: /turbine/i, what: 'turbine', turbine: true, reactor: true }],
  [/\bdam\b/i, { rpm: 0, shown: 1, main: /turbine/i, what: 'turbines', turbine: true, note: 'Big water turbines like these turn a few times a second. FORM has no figure for this one.' }],
  [/\b(submarine|ship|boat|ferry|yacht|liner|trawler|tugboat|torpedo)\b(?!.*\b(engine|motor)\b)/i, { rpm: 0, shown: 1, main: /propeller|screw|blade/i, what: 'propeller', roll: false, note: 'A large ship propeller turns slowly for its size. FORM has no figure for this one.' }],
  [/\bwater ?wheel\b/i, { rpm: 8, main: /wheel/i, what: 'wheel' }],
  [/\bceiling fan\b/i, { rpm: 200, main: /blade|fan/i, what: 'blades' }],
  [/\b(electric|induction|ac|dc) motor\b/i, { rpm: 1450, main: /rotor|shaft/i, what: 'shaft' }],
  [/\bhard (disk|disc|drive)\b/i, { rpm: 7200, main: /platter|dis[ck]/i, what: 'platters' }],
  [/\b(record player|turntable|gramophone|phonograph)\b/i, { rpm: 33.3, main: /platter|record/i, what: 'record' }],
  [/\b(wheelchair|skateboard|roller ?skates?|shopping (cart|trolley)|wheelbarrow|pram|stroller|cart|wagon|trailer)\b/i, { rpm: 60, main: /wheel/i, what: 'wheels', road: 1 }],
  [/\b(hydraulic|syringe|jack|excavator|crane|digger)\b/i, { rpm: 12, main: /^$/, what: 'cylinder', strokes: true, slow: true, road: 1 }],
];
const STILL = /\b(scissors?|kni(fe|ves)|razor|sword|axe|saw(?! mill)|ice skates?|chisel|lens|glasses|book|umbrella)\b/i;

/** What is known about this kind of object. known is false when the name says nothing FORM recognises. */
export function machineFor(name = '') {
  const named = BY_NAME.find(([pattern]) => pattern.test(name))?.[1];
  const sound = soundFor(name);
  const found = named || (sound.key !== 'unknown' && BY_SOUND[sound.key]) || null;
  const still = !named && (sound.key === 'silent' || STILL.test(name));
  const real = (found?.rpm || 0) / 60;
  const shown = found ? found.shown || Math.min(real, found.cap || SHOWN) : 1;
  return { ...found, known: !!found, still, real, shown, slower: real > shown * 1.05 ? real / shown : 1 };
}

// The last word names the thing: a rotor bearing is a bearing, and a fan motor is a motor.
const head = (name) => String(name).toLowerCase().replace(/\(.*?\)/g, '').replace(/\s(of|for|with)\s.*$/, '').replace(/\b(assembly|set|unit|pair|\d+|[ivx]+|[a-d])\s*$/, '').trim();
const ends = (words) => new RegExp(`(?:^|[\\s-])(?:${words})$`);
const ROAD = ends('wheels?|tires?|tyres?|rims?|casters?|castors?|brake dis[ck]s?|brake rotors?|brake drums?|axles?|half shafts?');
const SPIN = ends('rotors?|armature|fans?|blades?|propellers?|impellers?|gears?|sprockets?|pinions?|cogs?|shafts?|driveshaft|crankshaft|camshafts?|turbines?|runners?|chuck|bits?|beater bar|beaters?|whisks?|spinner|pulleys?|sheaves?|flywheel|agitator|brush ?roll|brushroll|rollers?|cassette|chainrings?|crankset|burrs?|hubs?|spindle|commutator|turntable|platters?|stirrer|auger|reel|spool|carousel|(?:cutting|grinding|saw|turbine|sanding|hard) dis[ck]s?|record|escape wheel|balance wheel');
const NOT = /\b(steering|landing|spare|hand|guide|stator|fixed|base|bypass|wiper|usb|seat|support|focus|stationary|idle|yaw|swivel|valve stem|valve gear|running gear|end|outlet|inlet|vanes?)\b/;
const HEAT = ends('heating elements?|heating coils?|heaters?|filaments?|fuel rods?|fuel assemblies|reactor core|combustion chambers?|combustors?|burners?');
const LIGHT = ends('bulbs?|leds?|lamps?|headlights?|headlamps?|tail ?lights?|lights?');
const CHARGE = ends('batter(?:y|ies)|battery packs?|battery cells?');
const PISTON = ends('pistons?|plungers?|rams?|connecting rods?|con ?rods?|piston rods?');
const NEEDLE = ends('needles?|needle bars?|needle clamps?');
const HEART = /\b(atrium|ventricle|auricle|heart|papillary|myocardi\w*|interventricular|appendage|valve|coronary|cardiac|marginal vein)\b/i;
const VESSEL = /\b(aorta|artery|arteries|vein|veins|vena|trunk|pulmonary)\b/i;
const LUNG = /\b(lungs?|bronch\w*|lobe of (the )?(left|right) lung|diaphragm)\b/i;
const LONG = /\b(shafts?|crankshaft|camshaft|axles?|spindle|chuck|bit|roller|brush ?roll|rotor|armature)\b/i;

/** Names worth measuring copy by copy before planning. */
export const mightMove = (name) => { const text = head(name); return ROAD.test(text) || SPIN.test(text) || PISTON.test(text) || NEEDLE.test(text) || /drum|basket|tub|pedal|crank|valves|hand|pendulum/.test(text); };

const spread = (a, b) => Math.min(a, b) / Math.max(a, b, 1e-9);

/** The axis a part turns around, from the size of one copy: the other two sides are alike. */
export function spinAxis(size, name = '') {
  const order = [0, 1, 2].sort((a, b) => size[a] - size[b]);
  const [thin, middle, long] = order;
  if (size[thin] < size[middle] * 0.72 && spread(size[middle], size[long]) > 0.7) return thin;
  if (LONG.test(name) || size[long] > size[middle] * 1.5) return long;
  return [0, 1, 2].map((axis) => {
    const [a, b] = [0, 1, 2].filter((other) => other !== axis);
    return { axis, score: spread(size[a], size[b]) };
  }).sort((a, b) => b.score - a.score)[0].axis;
}

/** Where each piston is in its turn, so that they rise in the order a real engine fires. */
export const pistonPhases = (count) => ({ 1: [0], 2: [0, 0], 3: [0, 2 / 3, 1 / 3], 4: [0, 0.5, 0.5, 0], 6: [0, 1 / 3, 2 / 3, 2 / 3, 1 / 3, 0] })[count] || Array.from({ length: count }, (_, i) => (i * 0.25) % 1);

/** How far a piston is below the top of its stroke, from 0 to 1, for a rod 3.5 times as long as the crank. */
export function pistonDrop(turn) {
  const angle = turn * Math.PI * 2;
  return (1 - Math.cos(angle) + 3.5 - Math.sqrt(3.5 ** 2 - Math.sin(angle) ** 2)) / 2;
}

/** parts: [{ id, name, size, center, piece?, copies?, parent? }], where piece is the size of one copy. */
export function planMotions(parts, anatomy = false, name = '') {
  const motions = [];
  if (anatomy) {
    const beats = parts.some((part) => /atrium|ventricle/i.test(part.name));
    for (const { id, name: label } of parts) {
      if (HEART.test(label) && beats) motions.push({ id, kind: 'beat', phase: /atri|auric|appendage/i.test(label) ? 0 : 0.16, amount: 0.055 });
      else if (LUNG.test(label)) motions.push({ id, kind: 'breathe', amount: 0.035 });
      else if (VESSEL.test(label) && beats) motions.push({ id, kind: 'beat', phase: 0.24, amount: 0.012 });
    }
    return motions;
  }
  const machine = machineFor(name);
  if (machine.still) return motions;
  const by = (pattern) => parts.find((part) => pattern.test(head(part.name)));
  const one = (part) => part.piece || part.size, axle = (part) => part.axle || part.center;
  const crank = by(ends('crankshaft|crank'));
  const burns = parts.some((part) => /fuel|engine|exhaust/i.test(part.name));
  const spinning = [];
  const spin = (part, more = {}) => { const motion = { id: part.id, kind: 'spin', axis: part.round ?? spinAxis(one(part), part.name), turns: 1, ...more }; motions.push(motion); spinning.push({ part, motion, text: head(part.name) }); };
  const discs = parts.filter((part) => part.round !== undefined && Math.min(...part.size) < Math.max(...part.size) * 0.3).sort((a, b) => Math.max(...b.size) - Math.max(...a.size));
  const face = by(ends('dial|face|clock face|faceplate')) || (machine.clock && discs[0]);

  for (const part of parts) {
    const text = head(part.name);
    const size = one(part), long = size.indexOf(Math.max(...size));
    const hand = machine.clock && text.match(/^(?!.*(dial|face|mark|number|track)).*\b(second|minute|hour)s?( hands?)?$/);
    if (hand) {
      // Hands turn around the middle of the dial. Without a dial there is no telling where that is.
      if (face) {
        const axis = face.round ?? spinAxis(one(face)), front = Math.sign(part.center[axis] - face.center[axis]) || 1;
        motions.push({ id: part.id, kind: 'spin', axis, pivot: face.center, rps: -front / ({ s: 60, m: 3600, h: 43200 })[hand[2][0]] });
      }
    } else if (/pendulum$|pendulum (rod|bob)$/.test(text)) {
      const others = parts.filter((item) => /pendulum/i.test(item.name));
      const top = Math.max(...others.map((item) => item.center[1] + item.size[1] / 2));
      motions.push({ id: part.id, kind: 'swing', axis: face ? spinAxis(one(face)) : 2, angle: 0.13, period: 2, pivot: [part.center[0], top, part.center[2]] });
    } else if (/balance wheel$/.test(text)) motions.push({ id: part.id, kind: 'swing', axis: spinAxis(size), angle: 2, period: 1 });
    else if (HEAT.test(text) || (machine.reactor && /^(core|fuel)$/.test(text))) motions.push({ id: part.id, kind: 'glow', colour: 'heat' });
    else if (LIGHT.test(text)) motions.push({ id: part.id, kind: 'glow', colour: 'light' });
    else if (CHARGE.test(text)) { if (!burns) motions.push({ id: part.id, kind: 'glow', colour: 'charge' }); }
    else if (NEEDLE.test(text)) { if (machine.strokes) motions.push({ id: part.id, kind: 'slide', axis: long, reach: 0, phases: [0], needle: true }); }
    else if (PISTON.test(text)) {
      if (!machine.strokes && !(crank && parts.length > 2)) continue;
      const count = part.copies || 1;
      const radius = crank && !machine.slow ? Math.min(...one(crank)) / 2 : size[long] * 0.3;
      motions.push({ id: part.id, kind: 'slide', axis: crank || !/rod|ram|plunger/.test(text) ? strokeAxis(part, crank, parts, long) : long, reach: radius, phases: pistonPhases(count), piston: true });
    } else if (crank && /\bvalves$/.test(text)) motions.push({ id: part.id, kind: 'slide', axis: long, reach: size[long] * 0.06, half: true, phases: Array.from({ length: part.copies || 1 }, (_, i) => (i * 0.25) % 1) });
    else if (machine.pedals && /\bpedals?$/.test(text)) spin(part, { level: true, crank: true });
    else if (/\bcrank ?arms?$|^cranks?$/.test(text) && machine.pedals) spin(part, { crank: true });
    else if (machine.drum && /^(?!.*(outer|door|motor)).*\b(drum|basket)$/.test(text)) spin(part);
    else if (NOT.test(text)) continue;
    else if (ROAD.test(text)) { if (machine.roll !== false && !(machine.known && !machine.road && !machine.pedals && !/wheel/i.test(String(machine.main)) && !/caster|castor/.test(text) && machine.what !== 'wheels')) spin(part, { road: true }); }
    else if (SPIN.test(text) || (machine.turbine && /\bcompressors?$/.test(text)) || (machine.rpm === 33.3 && /^vinyl/.test(text))) spin(part);
  }

  // A wheel lying flat cannot roll. The layout is wrong there, so the wheel keeps still.
  for (const item of [...spinning]) if (item.motion.road && item.motion.axis === 1 && /wheel|ty?i?re|rim/.test(item.text)) { spinning.splice(spinning.indexOf(item), 1); motions.splice(motions.indexOf(item.motion), 1); }
  // A piston and its rods are one line of parts, so they cannot slide in different directions.
  const lead = motions.find((motion) => motion.piston && /pistons?$/.test(head(parts.find((part) => part.id === motion.id).name)));
  if (lead) for (const motion of motions) if (motion.piston) motion.axis = lead.axis;
  // Parts that slide together, such as a needle and its bar, share one stroke that their case leaves room for.
  const needles = motions.filter((motion) => motion.needle);
  const stroke = Math.max(0, ...needles.map((motion) => { const part = parts.find((item) => item.id === motion.id); return part.size[motion.axis] * 0.12; }));
  for (const motion of needles) motion.reach = stroke;
  const pistons = motions.filter((motion) => motion.piston);
  const room = Math.min(...pistons.map((motion) => clearance(parts.find((item) => item.id === motion.id), motion.axis, parts)));
  for (const motion of pistons) motion.reach = Math.max(0, Math.min(motion.reach, room));

  // Turning speeds. Parts on one centre line turn together unless gears or a second shaft part them.
  const radiusOf = ({ part, motion }) => Math.max(...[0, 1, 2].filter((axis) => axis !== motion.axis).map((axis) => one(part)[axis])) / 2;
  const apart = (a, b) => Math.hypot(...[0, 1, 2].filter((axis) => axis !== a.motion.axis).map((axis) => axle(a.part)[axis] - axle(b.part)[axis]));
  const main = spinning.find((item) => machine.main?.test(item.text) && !item.motion.road) || spinning.find((item) => machine.main?.test(item.text))
    || [...spinning].sort((a, b) => radiusOf(b) - radiusOf(a))[0];
  const own = (item) => machine.ratio?.find(([pattern]) => pattern.test(item.text))?.[1];
  const known = new Set();
  const settle = (item, turns) => { item.motion.turns = turns; known.add(item); };
  for (const item of spinning) { const ratio = own(item); if (ratio) settle(item, ratio); }
  if (main && !known.has(main)) settle(main, 1);
  const wheels = spinning.filter((item) => item.motion.road);
  const looped = parts.some((part) => /\b(chain|belt)$/.test(head(part.name)));
  const pivot = machine.pedals && spinning.find((item) => /chainring|crankset/.test(item.text));
  for (const item of spinning.filter((entry) => entry.motion.crank)) { if (pivot) { item.motion.pivot = pivot.part.center; item.motion.axis = pivot.motion.axis; settle(item, 1); } }
  for (let pass = 0; pass < 6; pass += 1) for (const item of spinning) {
    if (known.has(item)) continue;
    // A shaft turns with the part it runs through.
    const host = spinning.find((other) => known.has(other) && !own(other) && (other.part.name === item.part.parent || item.part.name === other.part.parent));
    if (host && host.motion.axis === item.motion.axis && apart(item, host) < Math.max(radiusOf(item), radiusOf(host)) * 0.15) { settle(item, host.motion.turns); continue; }
    const line = spinning.filter((other) => known.has(other) && other.motion.axis === item.motion.axis && !other.motion.crank && apart(item, other) < Math.max(radiusOf(item), radiusOf(other)) * 0.15);
    // A fast shaft on the same line only sets the speed of parts that belong to it.
    const plain = line.find((other) => !own(other));
    if (plain) { settle(item, plain.motion.turns); continue; }
    if (item.motion.road) continue;
    const gear = /gear|pinion|cog/.test(item.text) && spinning.find((other) => known.has(other) && /gear|pinion|cog/.test(other.text) && other.motion.axis === item.motion.axis && Math.abs(apart(item, other) - radiusOf(item) - radiusOf(other)) < (radiusOf(item) + radiusOf(other)) * 0.12);
    if (gear) { settle(item, -gear.motion.turns * radiusOf(gear) / radiusOf(item)); continue; }
    const drive = looped && /sprocket|cassette|pulley|chainring|sheave/.test(item.text) && spinning.find((other) => known.has(other) && other.motion.axis === item.motion.axis && /sprocket|cassette|pulley|chainring|sheave/.test(other.text));
    if (drive) settle(item, drive.motion.turns * radiusOf(drive) / radiusOf(item));
  }
  if (wheels.length) {
    // Every wheel covers the same ground, so smaller ones turn faster. All of them roll forwards.
    const driven = wheels.filter((item) => known.has(item)), tyres = wheels.filter((item) => !/dis[ck]|rotor|drum|axle|shaft/.test(item.text));
    const size = (item) => Math.max(radiusOf(item), ...tyres.filter((other) => apart(item, other) < radiusOf(other) * 0.2 && Math.abs(other.part.center[item.motion.axis] - item.part.center[item.motion.axis]) < radiusOf(other)).map(radiusOf));
    const lead = driven[0] || wheels[0];
    const speed = driven[0] ? driven[0].motion.turns : machine.road || 1;
    for (const item of wheels) if (!known.has(item)) settle(item, speed * Math.min(4, size(lead) / size(item)));
  }
  const limit = FASTEST / machine.shown;
  for (const { motion } of spinning) { motion.turns = Math.max(-limit, Math.min(limit, motion.turns)); delete motion.road; delete motion.crank; }
  return motions;
}

/** A piston slides along its cylinder: the way its case leaves most room, and never along the crankshaft. */
function strokeAxis(part, crank, parts, long) {
  const case_ = parts.find((item) => item.name === part.parent);
  const across = crank ? [0, 1, 2].filter((axis) => axis !== spinAxis(crank.piece || crank.size, crank.name)) : [0, 1, 2];
  if (crank) {
    const away = across.map((axis) => [Math.abs(part.center[axis] - crank.center[axis]), axis]).sort((a, b) => b[0] - a[0]);
    if (away[0][0] > (part.piece || part.size)[away[0][1]] * 0.4) return away[0][1];
  }
  if (!case_) return across.includes(long) ? long : across.includes(1) ? 1 : across[0];
  return across.map((axis) => [case_.size[axis] / (part.piece || part.size)[axis], axis]).sort((a, b) => (part.copies > 1 ? Number(b[1] === 1) - Number(a[1] === 1) : 0) || b[0] - a[0])[0][1];
}

function clearance(part, axis, parts) {
  const inside = parts.find((item) => item.name === part.parent && item.size[axis] > part.size[axis]);
  if (!inside) return Infinity;
  return Math.max(0, (inside.size[axis] - part.size[axis]) / 2 - Math.abs(inside.center[axis] - part.center[axis])) * 0.95;
}

const about = (value) => (value >= 100 ? Math.round(value / 50) * 50 : value >= 10 ? Math.round(value) : Math.round(value * 10) / 10).toLocaleString('en');

/** One or two plain sentences on what moves, how fast it really is, and what FORM does not know. */
export function motionNote(name, motions, anatomy = false, kind = name, extra = true) {
  const kinds = new Set(motions.map((motion) => motion.kind)), thing = String(name || 'object').toLowerCase();
  if (anatomy) return kinds.has('beat') ? '66 beats a minute, a normal resting heart rate.' : kinds.has('breathe') ? '15 breaths a minute, a normal resting rate.' : 'FORM does not animate this part of the body.';
  const machine = machineFor(kind);
  if (kinds.has('artist')) return 'This is the movement the artist made for this model. Its speed is not a measurement.';
  if (!motions.length) return machine.still ? `A real ${thing} has no parts that run by themselves, so its parts stay still and FORM only turns it round for you.` : `FORM cannot tell how the parts of this ${thing} move, so they stay still and FORM only turns it round for you.`;
  if (!kinds.has('spin') && !kinds.has('slide') && !kinds.has('swing')) return 'The glow shows where the energy is. Nothing in this model turns or slides.';
  if (!machine.known) return 'Worked out from the names and shapes of the parts. FORM does not know the real speed.';
  if (!machine.real) return machine.note || '';
  const rate = machine.unit ? `about ${about(machine.real * 60)} ${machine.unit} a minute` : `about ${about(machine.real * 60)} turns a minute`;
  const slow = machine.slower > 1.05 ? `Slowed down ${about(Math.max(1.1, machine.slower))} times so you can see it. The real ${machine.what} ${/s$/.test(machine.what) ? 'do' : 'does'} ${rate}.` : `Real speed for the ${machine.what}: ${rate}.`;
  return `${slow}${machine.note && extra ? ` ${machine.note}` : ''}`;
}
