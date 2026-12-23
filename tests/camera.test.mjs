import assert from 'node:assert/strict';
import { test } from 'node:test';
import { said } from '../src/camera/said.js';

test('the student is asked, never told, when FORM is not sure', () => {
  assert.match(said({ kind: 'thing', names: ['Stapler', 'Paper punch'], sure: true }).title, /looks like: stapler/);
  const unsure = said({ kind: 'thing', names: ['Kettle', 'Teapot'], sure: false });
  assert.match(unsure.title, /not sure/);
  assert.deepEqual(unsure.names, ['Kettle', 'Teapot']);
});

test('a person or an unclear picture gives no names, but says what to do', () => {
  assert.deepEqual(said({ kind: 'person', names: ['Man'] }).names, []);
  for (const answer of [{ kind: 'unclear' }, {}, undefined]) { const { names, text } = said(answer); assert.deepEqual(names, []); assert.match(text, /Try again/); }
});
