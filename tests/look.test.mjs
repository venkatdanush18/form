import assert from 'node:assert/strict';
import test from 'node:test';
import { lines, spoken } from '../src/look/names.js';
import { ringLayout } from '../src/look/ring.js';
import { guideSteps } from '../src/look/guide.js';
import { Pace } from '../src/look/pace.js';
import { surfaceKind } from '../src/look/surface.js';

test('the big name keeps the capitals a person typed and stays readable', () => {
  assert.equal(spoken('V8 ENGINE', 'V8 Engine Sample'), 'V8 engine');
  assert.equal(spoken('TAJ MAHAL', 'Taj Mahal'), 'Taj Mahal');
  assert.equal(spoken('JET ENGINE', 'jet engine'), 'Jet engine');
  assert.deepEqual(lines('Jet engine'), ['Jet engine']);
  assert.deepEqual(lines('International Space Station'), ['International', 'Space Station']);
  assert.deepEqual(lines('Electroencephalograph'), ['Electroencephalograph']);
});

test('ring buttons stay on the screen and never cover each other, whatever is open', () => {
  for (const [width, height] of [[1440, 780], [1280, 700], [1920, 1080], [1024, 768], [2560, 1300]]) {
    for (const [left, right] of [[0, 0], [350, 0], [0, 380], [350, 380]]) {
      const plan = ringLayout({ width, height, left, right, count: 9 });
      if (plan.flat) continue;
      plan.discs.forEach((one, i) => {
        assert.ok(one.x - one.size / 2 >= left && one.x + one.size / 2 <= width - right, `${width} wide, button ${i} is under a panel`);
        assert.ok(one.y + one.size / 2 + 26 <= height, `${height} high, button ${i} has no room for its name`);
        for (const two of plan.discs.slice(i + 1)) assert.ok(Math.hypot(one.x - two.x, one.y - two.y) > (one.size + two.size) / 2, `${width}x${height}: two buttons touch`);
      });
    }
  }
  assert.equal(ringLayout({ width: 390, height: 780, count: 9 }).flat, true);
});

test('the guide starts with naming an object and stays short', () => {
  const steps = guideSteps();
  assert.equal(steps.length, 4);
  assert.equal(steps[0].model, undefined);
  for (const step of steps) assert.ok(step.text.length < 130, step.title);
});

test('the film look does less when frames are slow, and comes back without switching to and fro', () => {
  const pace = new Pace(), run = (delta, seconds) => { for (let time = 0; time < seconds; time += delta) pace.tick(delta); return pace.level; };
  assert.equal(run(1 / 60, 10), 0);
  assert.equal(run(1 / 20, 0.5), 0, 'one slow moment is not enough');
  assert.equal(run(1 / 20, 12), 2);
  assert.equal(run(1 / 60, 13), 1);
  run(1 / 20, 6);
  assert.equal(run(1 / 60, 13), 2, 'the second try waits longer');
});

test('every kind of material gets a surface, and ready-made detail is mostly left alone', () => {
  const standard = { isMeshStandardMaterial: true, metalness: 0 };
  assert.equal(surfaceKind({ ...standard, roughnessMap: {}, normalMap: {} }, true), 'detailed');
  assert.equal(surfaceKind(standard, true), 'living');
  assert.equal(surfaceKind({ ...standard, map: {} }), 'pictured');
  assert.equal(surfaceKind({ ...standard, metalness: 1 }), 'metal');
  assert.equal(surfaceKind(standard), 'plain');
  assert.equal(surfaceKind({ isMeshBasicMaterial: true }), null);
});
