import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const { lessonNames, writtenLesson } = await import('../src/teacher/lessons.js');
const { chain, carried } = await import('../src/teacher/pass.js');
const { watchLine } = await import('../src/teacher/subject.js');

const text = fs.readFileSync(new URL('../backend/assembly/blueprints.py', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // Git gives Windows other line ends
const layouts = [...text.matchAll(/"""(mm|cm|m)\n([\s\S]*?)"""/g)].map((match) => match[2].trim().split('\n').map((row) => ({ id: row.split('|')[0], name: row.split('|')[0] })));

test('every hand-written lesson fits the parts of a built-in object', () => {
  const names = ['Wind turbine', 'Desk fan', 'Bicycle', 'Office chair', 'Cordless drill', 'Electric motor', 'Jet engine', 'Hoover Dam', 'Nuclear reactor', 'Motorcycle', 'Car'];
  assert.equal(names.length, lessonNames.length);
  assert.ok(layouts.length >= names.length);
  for (const name of names) {
    const lesson = layouts.map((parts) => writtenLesson(name, parts)).find(Boolean);
    assert.ok(lesson, `${name} has a lesson whose steps all have parts`);
    const source = lessonNames.find((item) => item.match.test(name) && !item.not?.test(name));
    const parts = layouts.find((layout) => writtenLesson(name, layout));
    for (const step of source.steps) {
      for (const part of [...step.parts, ...(step.path || [])]) assert.ok(parts.some((item) => item.name === part), `${name}: ${part}`);
      for (const level of ['simple', 'school', 'expert']) assert.ok(step[level].length > 30, `${name}: ${step.title}`);
      assert.equal(new Set(step.question).size, 4);
    }
  }
  for (const other of ['Ceiling fan', 'Motorbike helmet', 'Car wash', 'Exercise bike']) assert.equal(lessonNames.some((item) => item.match.test(other) && !item.not?.test(other)), false, other);
});

test('dots follow the working parts and say what is passed on', () => {
  const steps = [{ parts: ['Blades', 'Hub'] }, { parts: ['Tower'] }, { parts: ['Low-speed shaft', 'Gearbox', 'Main bearing'] }];
  assert.deepEqual(chain(steps, 2, (id) => id), ['Hub', 'Low-speed shaft', 'Gearbox']);
  assert.deepEqual(chain(steps, 1, (id) => id), []);
  assert.equal(carried('Generator', false)[0], 'electricity');
  assert.equal(carried('High-speed shaft', true)[0], 'movement');
  assert.equal(carried('Penstocks', false)[0], 'water');
});

test('the watch line only names movement that is really there', () => {
  const parts = [{ id: 1, name: 'Blades' }, { id: 2, name: 'Hub' }], motions = [{ id: 1, kind: 'spin' }, { id: 2, kind: 'spin' }];
  assert.equal(watchLine(parts, motions), 'Watch the blades and hub turn.');
  assert.equal(watchLine([parts[1]], motions, ['movement']), 'Watch the hub turn. The dots show movement being passed on.');
  assert.equal(watchLine([{ id: 3, name: 'Gearbox' }], motions), 'The gearbox does not move in this model.');
  assert.equal(watchLine([{ id: 3, name: 'Seat' }], []), '');
});

test('on an artist\'s model a lesson points only at parts that are certain', () => {
  const guess = 'The name “Gearbox” is an AI guess, so check it. Part of the turbine.';
  const parts = [{ id: 1, name: 'Blade 1' }, { id: 2, name: 'Blade 2' }, { id: 3, name: 'Gearbox', description: guess }, { id: 4, name: 'Unidentified part 1' }];
  assert.equal(writtenLesson('Wind turbine', parts), null);
  const { steps } = writtenLesson('Wind turbine', parts, true);
  assert.deepEqual(steps[0].parts, [1, 2]);
  assert.deepEqual(steps[0].missing, ['Hub']);
  assert.deepEqual(steps[2].parts, []);
  assert.ok(steps[2].missing.includes('Gearbox'));
  const engine = writtenLesson('Jet engine', [{ id: 1, name: 'Fan' }], true).steps;
  assert.equal(engine[1].path, undefined);
  assert.equal(engine[1].dots, false);
});

test('every ready lesson in the library is complete and says where it comes from', () => {
  const library = new URL('../library/', import.meta.url);
  const ready = fs.readdirSync(library, { withFileTypes: true }).filter((item) => item.isDirectory() && fs.existsSync(new URL(`${item.name}/lesson.json`, library)));
  assert.ok(ready.length >= 25);
  for (const { name } of ready) {
    const { steps } = JSON.parse(fs.readFileSync(new URL(`${name}/lesson.json`, library), 'utf8'));
    assert.ok(steps.length >= 4 && steps.length <= 8, `${name} has 4 to 8 steps`);
    assert.equal(new Set(steps.map((step) => step.title)).size, steps.length, `${name}: titles differ`);
    for (const step of steps) {
      const where = `${name}: ${step.title}`;
      assert.ok(Array.isArray(step.parts) && Array.isArray(step.missing), where);
      assert.ok(!step.missing.some((part) => step.parts.includes(part)), `${where}: a part is either there or missing`);
      // The same limit as a sentence read aloud by the teacher.
      for (const level of ['simple', 'school', 'expert']) assert.ok(step[level].length > 30 && step[level].length <= 420, `${where} (${level})`);
      if (step.question) assert.equal(new Set(step.question.filter(Boolean)).size, 4, `${where}: one right and two wrong answers`);
      if (step.source) assert.ok(step.source.quote.length > 30 && step.source.title && /^https:\/\//.test(step.source.url), `${where}: source`);
      if (step.checked) assert.ok(step.source, `${where}: a checked step has a source`);
    }
  }
});
