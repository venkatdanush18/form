import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { storyPlan, trim } from '../src/explore/story-plan.js';

const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const { slide, standOn } = await import('../src/explore/walk.js');

test('a wall stops a step, and a person slides along it', () => {
  const wall = (from, x) => x > 0;
  assert.deepEqual(slide({}, 1, 1, wall), [0, 1]);
  assert.deepEqual(slide({}, -1, 0, wall), [-1, 0]);
  assert.deepEqual(slide({}, 1, 1, () => true), [0, 0]);
});

test('a person stands on the floor, not under the land and not on the roof', () => {
  assert.equal(standOn([1, 9], 0, 2, 4), 1); // a floor under a roof
  assert.equal(standOn([1.5], 0, 2, 4), 1.5); // land with nothing below it
  assert.equal(standOn([9], 0, 2, 4), 0); // only a roof
  assert.equal(standOn([1, 2, 9], 0, 2, 4), 2); // no room for a head under a step
  assert.equal(standOn([], 0, 2, 4), 0);
});

test('a story starts with what the thing is and never stops in the middle of a sentence', () => {
  const long = 'One short sentence. '.repeat(80).trim();
  const plan = storyPlan('Dam', { summary: 'A dam holds back water.' }, [{ title: 'Wall', text: long }, { title: 'Gate', text: 'It opens.' }]);
  assert.deepEqual(plan.map((part) => part.step), [null, 0, 1]);
  assert.ok(plan[1].text.length < long.length && plan[1].text.endsWith('.'));
  assert.equal(trim('No full stop here at all', 5), 'No full stop here at all');
});
