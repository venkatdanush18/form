// The sentences of the workshop. They only say what the numbers say.
import { DESIGNS } from './designs.js';
import { MATERIALS, test } from './strength.js';

export const kg = (value) => (value === 0 ? '0' : value >= 100 ? `${Math.round(value)}` : value >= 10 ? value.toFixed(1).replace(/\.0$/, '') : value.toFixed(2).replace(/0$/, '')) + ' kg';
export const mm = (value) => `${value >= 10 ? Math.round(value) : value.toFixed(1)} mm`;

/** What changing one size would do, worked out by testing that design too. */
export function changes(key, sizes, material, print) {
  const design = DESIGNS[key], most = (more) => test(design.beam({ ...sizes, ...more }), MATERIALS[material], print, 1).most, now = most({});
  const long = sizes.reach ? 'reach' : 'span', deep = sizes.tall ? 'tall' : 'thick', out = [];
  const say = (text, value) => out.push({ text: `${text} ${kg(value)}: ${value / now >= 1.95 ? `${(value / now).toFixed(1).replace(/\.0$/, '')} times as much` : `${Math.round((value / now - 1) * 100)} % more`}`, gain: value / now });
  say(`Twice as ${deep === 'tall' ? 'tall' : 'thick'},`, most({ [deep]: sizes[deep] * 2 }));
  say('Twice as wide,', most({ wide: sizes.wide * 2 }));
  say(long === 'reach' ? 'Half as long,' : 'With half the gap,', most({ [long]: sizes[long] / 2 }));
  if (key === 'bracket' && sizes.rib < 40) say('With a 50 mm rib,', most({ rib: 50 }));
  if (MATERIALS[material].printed && print === 'standing') say('Printed lying down,', test(design.beam(sizes), MATERIALS[material], 'lying', 1).most);
  return out.filter(({ gain }) => gain > 1.01).sort((a, b) => b.gain - a.gain).map(({ text }) => text);
}

export function loadReport(key, sizes, material, print, load) {
  const design = DESIGNS[key], stuff = MATERIALS[material], beam = design.beam(sizes), result = test(beam, stuff, print, load), where = beam.half ? 'in the middle' : result.worst.x < 1 ? 'at the wall' : `${mm(result.worst.x)} from the wall`;
  if (!load) return { result, state: 'rest', title: 'Nothing on it yet', text: 'Move the load, or add weight until it gives way.' };
  if (result.failed) return { result, state: 'failed', title: stuff.breaks ? `It breaks at ${kg(result.most)}` : `It stays bent at ${kg(result.most)}`, text: `It gives way ${where}. The load pulls hardest there: ${Math.round(result.stress)} MPa, and this ${print === 'standing' && stuff.printed ? 'print' : 'material'} can take ${Math.round(result.limit)} MPa.` };
  return { result, state: result.share > 0.5 ? 'close' : 'holds', title: `It holds ${kg(load)}`, text: `The ${beam.half ? 'middle' : 'end'} bends ${mm(Math.abs(result.sag))}. It uses ${Math.max(1, Math.round(result.share * 100))} % of its strength, most of it ${where}.${result.share > 0.5 ? ' That is close: engineers keep at least half in reserve.' : ''}` };
}

export function tipReport(sizes, tall) {
  const { spare, stands } = DESIGNS.stand.tip(sizes, { tall, thick: 9 });
  return stands ? { state: spare < 6 ? 'close' : 'holds', title: spare < 6 ? 'It only just stands' : 'It stands', text: `The middle of the phone is ${mm(spare)} in front of the end of the foot. Things fall when their middle passes the edge they stand on.` }
    : { state: 'failed', title: 'It tips over', text: `The middle of the phone is ${mm(-spare)} behind the end of the foot, so its weight turns it backwards. Make the foot longer, or the phone more upright.` };
}

export function gearReport({ one, two, module }, speed) {
  const ratio = two / one, times = (value) => value.toFixed(2).replace(/\.?0+$/, '');
  const title = Math.abs(ratio - 1) < 0.01 ? 'Same speed, same force' : ratio > 1 ? `${times(ratio)} times slower, ${times(ratio)} times the turning force` : `${times(1 / ratio)} times faster, ${times(1 / ratio)} times less turning force`;
  return { state: 'holds', title, text: `The first gear turns ${speed} times a minute and the second ${times(speed / ratio)} times, the other way round. Friction is left out. The two holes are ${times((one + two) * module / 2)} mm apart.` };
}
