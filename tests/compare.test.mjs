import test from 'node:test';
import assert from 'node:assert/strict';
import { length, matchParts, timesBigger } from '../src/compare/match.js';

const part = (id, name, guess) => ({ id, name, description: guess ? `The name “${name}” is an AI guess from a picture.` : '' });

test('parts are matched by names that are certain', () => {
  const { both, onlyA, onlyB } = matchParts(
    [part('1', 'Wheel 1'), part('2', 'Wheel 2'), part('3', 'Boot'), part('4', 'Engine', true), part('5', 'Unidentified part 1')],
    [part('a', 'Wheels'), part('b', 'Tailgate'), part('c', 'Engine')]);
  assert.deepEqual(both, [{ name: 'Wheel', a: ['1', '2'], b: ['a'] }]);
  assert.deepEqual([onlyA, onlyB].map((list) => list.map((item) => item.name)), [['Boot'], ['Tailgate', 'Engine']]);
});

test('a longer name matches only when it cannot be another part', () => {
  assert.equal(matchParts([part('1', 'Seat')], [part('a', 'Leather seat')]).both.length, 1);
  assert.equal(matchParts([part('1', 'Rotor')], [part('a', 'Main rotor'), part('b', 'Tail rotor')]).both.length, 0);
});

test('sizes read well', () => {
  assert.deepEqual([4.756, 0.32, 0.0081, 324].map(length), ['4.76 m', '32 cm', '8.1 mm', '324 m']);
  assert.deepEqual(timesBigger(2, 6), { first: false, times: 3 });
  assert.equal(timesBigger(1, 1.05), null);
});
