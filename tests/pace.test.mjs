import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, Pace } from '../src/pace.js';

const play = (pace, from, count, gap, options) => { let drawn = 0, now = from; for (let i = 0; i < count; i += 1) { now += gap; if (pace.due(now, options)) drawn += 1; } return { drawn, now }; };

test('a model that nobody touches is drawn a few times a second', () => {
  const { drawn } = play(new Pace(), 0, 600, 1000 / 60);
  assert.ok(drawn > 60 && drawn < 100, String(drawn));
});

test('a build leaves the graphics chip to the local model, but turning the model still works', () => {
  const pace = new Pace(), building = { building: true };
  assert.ok(play(pace, 0, 600, 1000 / 60, building).drawn < 30);
  pace.wake(10000, 10000);
  const { drawn } = play(pace, 10000, 600, 1000 / 60, building);
  assert.ok(drawn > 100 && drawn < 170, String(drawn));
  assert.equal(pace.level, 0); // a slow build says nothing about the computer
});

test('FORM leaves the computer to setup, even while an object moves', () => {
  const pace = new Pace();
  pace.wake(0, 1e9);
  assert.ok(play(pace, 0, 600, 1000 / 60, { resting: true }).drawn <= 11);
  assert.equal(pace.level, 0);
  assert.ok(play(pace, 10000, 60, 1000 / 60).drawn > 55); // smooth again at once
});

test('quality steps down when pictures come too slowly, and back up once there is room', () => {
  const levels = [], pace = new Pace((level) => levels.push(level));
  pace.wake(0, 1e9);
  let { now } = play(pace, 0, 400, 60);
  assert.equal(pace.level, LEVELS.length - 1);
  ({ now } = play(pace, now, 60 * 90, 1000 / 60));
  assert.equal(pace.level, 0);
  assert.deepEqual(levels, [1, 2, 3, 2, 1, 0]);
});

test('a person who chose fast quality keeps it', () => {
  const pace = new Pace();
  pace.limit(2); pace.wake(0, 1e9);
  play(pace, 0, 60 * 60, 1000 / 60);
  assert.equal(pace.level, 2);
});
