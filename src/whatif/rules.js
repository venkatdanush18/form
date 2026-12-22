// Changes that a formula can answer. Each one is a law of physics with typical figures filled in, so the
// ratios are right for the ideal case and the figures are examples, not measurements of one product.
// main: the first output grows as knob to the power of `power`. pace: how the shown speed follows the knob.
const wiki = (title) => ({ title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}` });
const G = 9.81;
const cylinders = (name) => Number(name.match(/\b[vwil]-?(\d{1,2})\b/i)?.[1] || name.match(/\b(\d{1,2})[- ]cylinder/i)?.[1]) || 4;

const RULES = [
  { is: /\bwind ?(turbine|mill)/i, change: 'Wind speed', unit: 'm/s', min: 4, max: 12, step: 0.5, from: 6, to: 12, power: 3,
    out: (v) => [['Electric power', 0.5 * 1.225 * Math.PI * 50 ** 2 * v ** 3 * 0.4 / 1000, 'kW']], pace: (v) => v / 6,
    law: 'Faster wind brings more air each second, and every bit of that air also carries more energy. Together the power grows with the cube of the wind speed.',
    note: 'Figures for a rotor 100 m across that turns 40% of the wind\'s energy into electricity.', source: wiki('Wind turbine') },
  { is: /\b(pendulum|grandfather clock|longcase clock|cuckoo clock)\b/i, change: 'Pendulum length', unit: 'm', min: 0.25, max: 2, step: 0.05, from: 0.5, to: 1, power: 0.5,
    out: (l) => [['Time for one full swing', 2 * Math.PI * Math.sqrt(l / G), 's']], pace: (l) => Math.sqrt(0.5 / l),
    law: 'A longer pendulum swings more slowly. The time grows with the square root of the length, and the weight makes no difference.', note: 'True for small swings.', source: wiki('Pendulum') },
  { is: /\b(bicycle|bike|cycle)\b(?!.*pump)/i, not: /motor|dirt|pump/i, change: 'Teeth on the back gear', unit: 'teeth', min: 11, max: 34, step: 1, from: 14, to: 28, power: -1,
    out: (t) => [['Distance for one turn of the pedals', 44 / t * 2.1, 'm'], ['Push on the road for 100 N on the pedal', 100 * 0.17 / 0.334 * t / 44, 'N']],
    law: 'One turn of the pedals turns the back wheel 44 divided by the number of back teeth. A bigger back gear takes you less far, but pushes harder, which helps uphill.',
    note: 'Figures for 44 teeth at the front and a wheel 2.1 m around. Friction is left out.', source: wiki('Bicycle gearing') },
  { is: /\b(ceiling|table|pedestal|desk|exhaust|cooling|electric)? ?fan\b/i, not: /jet|club|engine/i, change: 'Fan speed', unit: '% of full', min: 25, max: 100, step: 5, from: 50, to: 100, power: 3,
    out: (n) => [['Power it needs', (n / 100) ** 3 * 100, '% of full'], ['Air it moves', n, '% of full']], pace: (n) => n / 50,
    law: 'Twice the speed moves twice the air, but needs eight times the power. That is why a slower fan saves so much electricity.', note: 'True for the blades of one fan. Losses in its motor are left out.', source: wiki('Affinity laws') },
  { is: /\b(water|centrifugal|irrigation) pump\b|^pump$/i, change: 'Pump speed', unit: '% of full', min: 25, max: 100, step: 5, from: 50, to: 100, power: 2,
    out: (n) => [['Height it can lift water', (n / 100) ** 2 * 100, '% of full'], ['Water each minute', n, '% of full'], ['Power it needs', (n / 100) ** 3 * 100, '% of full']], pace: (n) => n / 50,
    law: 'Twice the speed gives twice the water and four times the height, and needs eight times the power.', note: 'True for a pump with a spinning impeller.', source: wiki('Affinity laws') },
  { is: /\b(electric|induction|ac) motor\b/i, change: 'Frequency of the supply', unit: 'Hz', min: 25, max: 100, step: 5, from: 50, to: 100, power: 1,
    out: (f) => [['Speed of the turning magnetic field', 120 * f / 4, 'turns a minute']], pace: (f) => f / 50,
    law: 'The magnetic field turns in step with the supply, and the rotor follows it. In an induction motor the rotor runs a few percent slower.', note: 'Figures for a motor with four poles.', source: wiki('Induction motor') },
  { is: /\bengines?\b/i, not: /jet|steam|rocket|fire|search|train|turbo|locomotive|stirling|wankel|rotary|two[- ]stroke/i, change: 'Engine speed', unit: 'turns a minute', min: 500, max: 6000, step: 250, from: 1500, to: 3000, power: 1,
    out: (n, name) => [['Power strokes each second', cylinders(name) * n / 120, '']], pace: (n) => n / 1500,
    law: 'In a four-stroke engine each cylinder fires once in every two turns of the crankshaft. Twice the turns means twice as many firings.', note: (name) => `Figures for ${cylinders(name)} cylinders.`, source: wiki('Four-stroke engine') },
  { is: /\b(cars?|truck|lorry|bus|jeep|taxi|van|suv|motorcycle|motorbike|scooter|auto ?rickshaw|ambulance)\b/i, not: /toy|cable car|railway/i, change: 'Speed', unit: 'km/h', min: 20, max: 120, step: 5, from: 50, to: 100, power: 2,
    out: (v) => [['Braking distance on a dry road', (v / 3.6) ** 2 / (2 * 0.7 * G), 'm'], ['Distance before you even brake, in 1 second', v / 3.6, 'm']], pace: (v) => v / 50,
    law: 'The energy of motion grows with the square of the speed, and the brakes have to take all of it away.', note: 'Figures for tyres that grip at 0.7 of the weight. A wet road needs far more.', source: wiki('Braking distance') },
  { is: /\b(camera|dslr|camera lens)\b/i, not: /security|cctv|web ?cam/i, change: 'f-number', unit: '', min: 1.4, max: 16, step: 0.1, from: 2.8, to: 5.6, power: -2,
    out: (n) => [['Light that reaches the sensor', (2.8 / n) ** 2 * 100, '% of f/2.8'], ['Width of the opening', 50 / n, 'mm']],
    law: 'The f-number is the focal length divided by the width of the opening. Twice the number is half the width, so a quarter of the area and a quarter of the light.', note: 'Figures for a 50 mm lens.', source: wiki('F-number') },
  { is: /\btelescope\b/i, not: /radio|space|hubble|webb/i, change: 'Focal length of the eyepiece', unit: 'mm', min: 5, max: 40, step: 1, from: 10, to: 20, power: -1,
    out: (f) => [['Magnification', 900 / f, 'times']], law: 'Magnification is the focal length of the telescope divided by that of the eyepiece. A shorter eyepiece enlarges more.', note: 'Figures for a telescope of 900 mm.', source: wiki('Magnification') },
  { is: /\b(guitar|violin|ukulele|sitar|banjo|cello|veena)\b/i, change: 'Length of string that can swing', unit: 'cm', min: 20, max: 65, step: 0.5, from: 65, to: 32.5, power: -1,
    out: (l) => [['Pitch', 110 * 65 / l, 'Hz']], law: 'Half the string swings twice as fast. That sounds one octave higher, which is what a finger on the middle fret does.', note: 'Figures for a string tuned to 110 Hz at 65 cm.', source: wiki('String vibration') },
  { is: /\b(kettle|water heater|geyser)\b/i, change: 'Water inside', unit: 'litres', min: 0.25, max: 2, step: 0.25, from: 0.5, to: 1, power: 1,
    out: (m) => [['Time to boil from 20 °C', m * 4186 * 80 / 2000, 's']], law: 'Every litre needs the same amount of heat for each degree. Twice the water takes twice as long, so boil only what you need.', note: 'Figures for 2,000 W with no heat lost.', source: wiki('Specific heat capacity') },
  { is: /\bheart\b/i, change: 'Heart rate', unit: 'beats a minute', min: 50, max: 180, step: 5, from: 70, to: 140, power: 1,
    out: (n) => [['Blood pumped each minute', n * 0.07, 'litres']], pace: (n) => n / 70, law: 'Blood pumped each minute is the blood of one beat times the number of beats.', note: 'Figures for 70 ml in each beat. In a real body that amount changes as well.', source: wiki('Cardiac output') },
  { is: /\b(see-?saw|lever|crowbar|bottle opener|pliers|nutcracker|scissors)\b/i, change: 'Distance from the pivot to your hand', unit: 'cm', min: 6, max: 40, step: 1, from: 15, to: 30, power: 1,
    out: (d) => [['Force on the load for a push of 50 N', 50 * d / 3, 'N']], law: 'Force times distance is the same on both sides of the pivot. A longer handle gives more force, but your hand has to move further.', note: 'Figures for a load 3 cm from the pivot.', source: wiki('Lever') },
  { is: /\b(hydraulic|excavator|backhoe|jcb|digger|bulldozer|car jack)\b/i, change: 'Width of the big piston', unit: 'cm', min: 3, max: 16, step: 0.5, from: 5, to: 10, power: 2,
    out: (d) => [['Force of the big piston', 1000 * (d / 2) ** 2 / 1000, 'kN']], law: 'The oil presses equally on every bit of area. Twice the width is four times the area, so four times the force, but the piston moves four times less far.', note: 'Figures for 1,000 N on a small piston 2 cm wide.', source: wiki("Pascal's law") },
];

export const ruleFor = (name = '') => RULES.find((rule) => rule.is.test(name) && !rule.not?.test(name)) || null;

const SAID = [[8, '8 times as much'], [4, '4 times as much'], [2, 'Twice as much'], [Math.SQRT2, 'About 1.4 times as much'], [1, 'It stays the same'], [0.5, 'Half as much'], [0.25, 'A quarter as much'], [0.125, 'An eighth as much']];

/** The first question, before anything is shown: what the main result does when the knob goes from `from` to `to`. */
export function guessFor(rule) {
  const factor = (rule.to / rule.from) ** rule.power, at = SAID.findIndex(([value]) => Math.abs(value / factor - 1) < 0.02);
  const label = rule.out(rule.from, '')[0][0], unit = rule.unit ? ` ${rule.unit}` : '';
  const near = SAID.map((item, index) => ({ item, index })).filter(({ index }) => index !== at).sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at)).slice(0, 3);
  const shown = [at, ...near.map(({ index }) => index)].sort((a, b) => a - b);
  return { question: `${rule.change} goes from ${rule.from} to ${rule.to}${unit}. What happens to this: ${label.charAt(0).toLowerCase()}${label.slice(1)}?`, right: SAID[at][1], options: shown.map((index) => SAID[index][1]) };
}

export const shown = (value) => (value >= 100 ? Math.round(value).toLocaleString('en') : value >= 10 ? value.toFixed(1).replace(/\.0$/, '') : value.toFixed(2).replace(/\.?0+$/, ''));
export const RULE_COUNT = RULES.length;
export { RULES };
