import test from 'node:test';
import assert from 'node:assert/strict';
import { aboutPlace, brief, called, screenplay } from '../src/film/script.js';
import { BEAT, captions, timeline } from '../src/film/timeline.js';
import { cuts, landings } from '../src/film/shots.js';
import { credits } from '../src/film/credits.js';

const steps = [
  { title: 'Air', simple: 'The motor turns the blades. They push air forward. A third sentence is left out.', parts: ['a'] },
  { title: 'Grip', simple: 'The cage keeps fingers away.', parts: ['b'] },
  { title: 'Base', simple: 'A heavy base stops it from falling.', parts: ['c'] },
];

test('names read well in a sentence', () => {
  assert.equal(called('Electric fan'), 'an electric fan');
  assert.equal(called('Office Chair'), 'an office chair');
  assert.equal(called('V8 engine'), 'a V8 engine');
  assert.equal(called('Unicycle'), 'a unicycle');
  assert.equal(called('Umbrella'), 'an umbrella');
  assert.equal(called('Taj Mahal', true), 'Taj Mahal');
});

test('a film has a hook, a journey in lesson order, and an answer to its own question', () => {
  const film = screenplay({ name: 'Desk fan', moves: true, steps, law: { law: 'Twice the speed moves twice the air, but needs eight times the power.', source: { title: 'Affinity laws' } } });
  assert.deepEqual(film.scenes.map((scene) => scene.id), ['hook', 'title', 'dive', 'step', 'step', 'step', 'turn', 'end']);
  assert.match(film.scenes[0].say[1], /\?$/);
  assert.match(film.scenes.at(-1).say[0], /cooler/);
  assert.deepEqual(film.scenes[3].say, ['The motor turns the blades.', 'They push air forward.']);
  assert.equal(film.sources[0].title, 'Affinity laws');
});

test('an object FORM knows nothing certain about gets no film', () => assert.equal(screenplay({ name: 'Thing', steps: steps.slice(0, 1) }), null));

test('lines without a source are left out when enough others have one', () => {
  const film = screenplay({ name: 'Toaster', steps: [...steps, { title: 'Guess', simple: 'It dreams.', parts: [], sure: false }] });
  assert.equal(film.unsure, false);
  assert.ok(!film.scenes.some((scene) => scene.say.includes('It dreams.')));
});

test('scenes begin on the beat, and lines never overlap', () => {
  const { scenes } = screenplay({ name: 'Desk fan', steps }), count = scenes.flatMap((scene) => scene.say).length;
  const { shots, length } = timeline(scenes, Array.from({ length: count }, (_, i) => 1 + (i % 3)));
  for (const shot of shots) assert.ok(Math.abs(shot.from / BEAT - Math.round(shot.from / BEAT)) < 1e-6);
  const lines = shots.flatMap((shot) => shot.lines);
  lines.slice(1).forEach((line, i) => assert.ok(line.from > lines[i].to));
  assert.ok(length > lines.at(-1).to + 2);
});

test('captions are short, keep every word, and follow each other', () => {
  const text = 'A long shaft takes the power to the back, and there it is shared between two wheels that can turn at different speeds.';
  const groups = captions([{ text, from: 1, to: 8 }]);
  assert.equal(groups.flatMap((group) => group.words.map(({ word }) => word)).join(' '), text);
  assert.ok(groups.every((group) => group.words.length <= 7));
  groups.slice(1).forEach((group, i) => assert.ok(group.from >= groups[i].to - 1e-9));
});

test('brief keeps numbers with a point together', () => assert.deepEqual(brief('It is 3.5 metres long. It floats.'), ['It is 3.5 metres long.', 'It floats.']));

test('long shots are cut in two at a pause in the speech, and every moment has one camera', () => {
  const { scenes } = screenplay({ name: 'Desk fan', steps }), count = scenes.flatMap((scene) => scene.say).length;
  const plan = timeline(scenes, Array.from({ length: count }, () => 5)), list = cuts(plan.shots);
  assert.ok(list.length > plan.shots.length);
  list.slice(1).forEach((cut, i) => assert.ok(Math.abs(cut.from - list[i].to) < 1e-9));
  assert.ok(Math.abs(list.at(-1).to - plan.length) < 1e-9);
});

test('the credits name the maker of a model and never hide an unsure line', () => {
  const info = { name: 'Taj Mahal', assembly: { kind: 'artist-model', title: 'Taj', author: 'Ana', license: 'CC BY 4.0' } };
  const text = credits(info, { sources: [{ title: 'Taj Mahal' }], unsure: true }, true).join(' ');
  for (const words of ['by Ana, CC BY 4.0', '“Taj Mahal”', 'local AI', 'Kokoro']) assert.ok(text.includes(words), words);
});

test('the parts are shown one by one, go together again, and a person stands beside the object', () => {
  const named = [{ name: 'Blades', ids: ['a'] }, { name: 'Safety cage', ids: ['b'] }, { name: 'LED ring', ids: ['c'] }];
  const film = screenplay({ name: 'Desk fan', steps, person: 'beside', named, count: 16, apart: true });
  assert.deepEqual(film.scenes.slice(0, 6).map((scene) => scene.id), ['hook', 'title', 'person', 'dive', 'parts', 'join']);
  assert.deepEqual(film.scenes[4].say, ['The blades.', 'The safety cage.', 'And the LED ring.']);
  const plan = timeline(film.scenes, film.scenes.flatMap((scene) => scene.say).map(() => 0.8)), close = cuts(plan.shots).filter((cut) => cut.parts);
  assert.deepEqual(close.map((cut) => cut.parts), [['a'], ['b'], ['c']]);
  assert.ok(close.every((cut) => cut.to - cut.from >= 1.2));
  const join = plan.shots.find((shot) => shot.id === 'join'), times = landings(join, 16);
  assert.ok(times.every((at, i) => at > join.from && at < join.to && (!i || at > times[i - 1])));
});

test('the heart film shows where the heart sits, only when the body is there to show it', () => {
  const find = () => ['x'], ids = (person) => screenplay({ name: 'Heart', heart: true, steps: [], person, find }).scenes.map((scene) => scene.id);
  assert.ok(ids('inside').includes('person'));
  assert.ok(!ids(null).includes('person'));
});

test('a building\'s story leaves out ticket prices, visitors and inscriptions', () => {
  assert.equal(aboutPlace('Four towers stand at the corners. A three-tier pricing system is in place, with more expensive ones for foreigners. "O Soul, thou art at rest." The dome is made of marble.'), 'Four towers stand at the corners. The dome is made of marble.');
});
