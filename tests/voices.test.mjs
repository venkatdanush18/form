import test from 'node:test';
import assert from 'node:assert/strict';
import { sentences } from '../src/voices/sentences.js';

test('long explanations are read in pieces, and no word is lost', () => {
  const text = 'The rotor spins at 3.5 times the speed. It pushes air down! Why? Because the blades are tilted, e.g. like a slide.';
  const pieces = sentences(text);
  assert.ok(pieces.length >= 3);
  assert.equal(pieces.join(' '), text);
  assert.ok(pieces[0].includes('3.5 times'));
});

test('a very long sentence is cut between words', () => {
  const text = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' ');
  const pieces = sentences(text);
  assert.ok(pieces.every((piece) => piece.length <= 245));
  assert.equal(pieces.join(' '), text);
});

test('nothing to say gives nothing', () => assert.deepEqual(sentences('  '), []));
