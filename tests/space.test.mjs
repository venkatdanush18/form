import assert from 'node:assert/strict';
import test from 'node:test';
import { pick, seeded, spiral, wrap } from '../src/space/layout.js';

test('drifting objects come back on the other side', () => {
  assert.equal(wrap(5, 10), 0);
  for (const value of [-23, -1, 0, 9.9, 44]) assert.ok(Math.abs(wrap(value, 10)) <= 5);
  assert.ok(wrap(9.9, 10) > 0 && wrap(10.1, 10) < 0);
});

test('the galaxy is flat, the same every time, and inside its size', () => {
  const stars = spiral(400, seeded(7));
  assert.deepEqual(stars, spiral(400, seeded(7)));
  for (const { at: [x, y, z], tint, size } of stars) {
    assert.ok(Math.hypot(x, z) <= 21.001 && Math.abs(y) < 2);
    assert.ok([...tint, size].every(Number.isFinite));
  }
});

test('a visit gets different objects, without repeats', () => {
  const all = Array.from({ length: 18 }, (_, i) => i), first = pick(all, 7, seeded(1));
  assert.equal(new Set(first).size, 7);
  assert.notDeepEqual(first, pick(all, 7, seeded(2)));
  assert.equal(all.length, 18);
});
