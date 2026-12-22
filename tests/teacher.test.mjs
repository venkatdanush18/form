import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const { stack } = await import('../src/teacher/labels.js');
const { soundFor, RECIPES } = await import('../src/teacher/sound.js');
const { pace, beatPhase, valveOpen, SQUEEZE, RATE } = await import('../src/teacher/flow.js');
const { hiddenParts, outsideParts } = await import('../src/teacher/look.js');
const { heartSteps, isHeart } = await import('../src/teacher/heart.js');

test('labels keep their order and never overlap', () => {
  const rows = stack([200, 205, 210, 590, 600], 100, 600, 30);
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i] - rows[i - 1] >= 30, rows.join());
  assert.ok(rows[0] >= 100 && rows.at(-1) <= 600);
});

test('each object gets its own sound', () => {
  const expected = { 'Human heart': 'heartbeat', 'Car': 'engine', 'Electric car': 'electric-car', 'Steam engine': 'steam', 'Microwave oven': 'microwave', 'Toaster': 'toaster', 'Cordless drill': 'drill', 'Sewing machine': 'sewing', 'Bicycle': 'bicycle', 'Wind turbine': 'wind-turbine', 'Hoover Dam': 'water', 'Nuclear reactor': 'plant', 'Desk fan': 'fan', 'Human body': 'body', 'Vacuum cleaner': 'vacuum', 'Alarm clock': 'clock', 'Jet engine': 'jet', 'Motorcycle': 'motorcycle', 'Washing machine': 'washing', 'Grand piano': 'piano' };
  for (const [name, key] of Object.entries(expected)) assert.equal(soundFor(name).key, key, name);
});

test('an electric car does not sound like a petrol engine', () => {
  for (const name of ['tesla car', 'Tesla Model 3 car', 'electric sports car', 'Battery electric car']) assert.equal(soundFor(name).key, 'electric-car', name);
  assert.equal(soundFor('sports car').key, 'engine');
  assert.notEqual(soundFor('Tesla coil').key, 'electric-car');
});

test('objects that make no sound, or that FORM does not know, stay quiet', () => {
  for (const name of ['Office chair', 'Human skull', 'Coffee table', 'Carpet', 'Hearth rug']) assert.equal(soundFor(name).recipe, null, name);
  assert.equal(soundFor('Office chair').key, 'silent');
  assert.equal(soundFor('Flux gadget').key, 'unknown');
  assert.equal(soundFor('Flux gadget', ['Housing', 'Drive motor']).key, 'electric-car');
  assert.ok(RECIPES.every(([key, , , recipe]) => (key === 'silent') === (recipe === null)));
});

test('blood only passes a valve while that valve is open', () => {
  const closed = (SQUEEZE[0] + SQUEEZE[1]) / 2, open = 0.8;
  assert.equal(pace('fill', closed), 0);
  assert.ok(pace('fill', open) > 1);
  assert.ok(pace('eject', closed) > 3 && pace('eject', open) < 0.2);
  assert.ok(pace('fill', closed, 'leak') < 0, 'a leaking valve lets blood back');
  assert.ok(!valveOpen('Mitral valve', closed / RATE) && valveOpen('Aortic valve', closed / RATE));
  // Both sides must move the same amount over a whole beat, or blood would pile up.
  const mean = (kind) => Array.from({ length: 1000 }, (_, i) => pace(kind, i / 1000)).reduce((a, b) => a + b) / 1000;
  for (const kind of ['fill', 'eject', 'vein']) assert.ok(Math.abs(mean(kind) - 1) < 0.08, `${kind} ${mean(kind)}`);
  assert.ok(Math.abs(beatPhase(-0.1) - 0.89) < 1e-9);
});

test('parts inside others are found', () => {
  const parts = [{ id: 'case', name: 'Outer case', center: [0, 0, 0], size: [10, 10, 10] }, { id: 'motor', name: 'Motor', center: [1, 0, 0], size: [2, 2, 2] }, { id: 'leg', name: 'Leg', center: [0, -7, 0], size: [1, 4, 1] }];
  assert.deepEqual([...hiddenParts(parts)], ['motor']);
  assert.deepEqual([...outsideParts(parts)], ['case']);
});

test('the heart lesson only uses parts that exist and can be read aloud', () => {
  const names = ['Cavity of left ventricle', 'Cavity of right ventricle', 'Cavity of right atrium', 'Superior vena cava', 'Ascending aorta', 'Pulmonary trunk', 'Mitral valve', 'Tricuspid valve', 'Left superior pulmonary vein', 'Right coronary artery'];
  const parts = names.map((name, i) => ({ id: `p${i}`, name }));
  assert.ok(isHeart(parts) && !isHeart(parts.slice(1)));
  const steps = heartSteps(parts);
  assert.equal(steps.length, 9);
  for (const step of steps) for (const level of ['simple', 'school', 'expert']) assert.ok(`${step.title}. ${step[level]}`.length <= 520, `${step.title} ${level}`);
});
