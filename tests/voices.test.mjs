import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { wav } from '../src/voices/index.js';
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

test('a voice that fails is asked for again, and is never replaced by another one', async () => {
  const real = globalThis.fetch, asked = [];
  try {
    globalThis.fetch = async (url, options) => { asked.push(JSON.parse(options.body).voice); return asked.length < 3 ? { ok: false } : { ok: true, blob: async () => ({ size: 9 }) }; };
    assert.equal((await wav('Hello.', null, 1)).size, 9);
    assert.equal(asked.length, 3);
    assert.equal(new Set(asked).size, 1);
    globalThis.fetch = async () => ({ ok: false });
    await assert.rejects(wav('Hello.', null, 1));
  } finally { globalThis.fetch = real; }
});

test('the robotic voice of the computer is used nowhere', () => {
  const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((name) => name.endsWith('.js'));
  for (const name of files) assert.doesNotMatch(readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), /speechSynthesis|SpeechSynthesisUtterance/, name);
});
