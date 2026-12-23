import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { arrange, colourOf, lookOf, organOf } from '../src/process/places.js';

const told = JSON.parse(readFileSync(new URL('../backend/assembly/processes.json', import.meta.url)));

test('every written process has whole steps and places that do not touch', () => {
  assert.ok(told.length >= 24);
  for (const item of told) {
    assert.ok(item.steps.length >= 4 && /^https:\/\/en\.wikipedia\.org\/wiki\//.test(item.source.url), item.name);
    for (const step of item.steps) assert.ok(step.title && step.text.length > 40 && step.text.length < 260 && step.from && step.moves && step.from !== step.to, `${item.name}: ${step.title}`);
    const places = arrange(item.steps, item.line);
    assert.ok(places.length <= 7, item.name);
    for (const a of places) for (const b of places) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1.5, `${item.name}: ${a.name} and ${b.name}`);
  }
});

test('names of processes are written once', () => {
  const names = told.flatMap((item) => [item.name, ...item.also]).map((name) => name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('things look like what they are', () => {
  for (const [name, look] of [['Sun', 'sun'], ['Blood', 'blood'], ['Large intestine', 'organ'], ['Uranium nucleus', 'nucleus'], ['Volcano', 'volcano'], ['Deep rock', 'rock'], ['Strong side', 'plain']]) assert.equal(lookOf(name), look, name);
  assert.equal(organOf('Large intestine'), 'large intestine');
  assert.equal(organOf('Left side of the heart'), 'heart');
  assert.equal(organOf('Blood'), '');
});

test('the Moon stands between the Sun and the Earth in an eclipse', () => {
  const eclipse = told.find((item) => item.name === 'Solar eclipse');
  assert.deepEqual(arrange(eclipse.steps, eclipse.line).map((place) => place.name), ['Sun', 'Moon', 'Earth']);
});

test('blood with little oxygen has its own colour', () => { assert.notEqual(colourOf('blood with little oxygen'), colourOf('blood rich in oxygen')); });
