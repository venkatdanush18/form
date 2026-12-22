import assert from 'node:assert/strict';
import test from 'node:test';
const { Progress, WAIT, choices, dateQuestion } = await import('../src/teacher/progress.js');
const DAY = 86_400_000;
const shelf = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key), data }; };

test('a weak topic comes back first and a known one waits longer each time', () => {
  let now = 1000;
  const store = shelf(), mine = new Progress(store, () => now);
  assert.equal(mine.state('Car', 'Gears'), 'new');
  mine.answer('Car', 'Gears', 'idea', true, 'school');
  assert.equal(mine.state('Car', 'Gears'), 'learning');
  mine.answer('Car', 'Gears', 'idea', true, 'school');
  assert.equal(mine.topic('Car', 'Gears').box, 1, 'twice in a row is not known yet');
  now += WAIT[1] + 1;
  assert.equal(mine.state('Car', 'Gears'), 'due');
  mine.answer('Car', 'Gears', 'idea', true, 'school');
  assert.equal(mine.state('Car', 'Gears'), 'known');
  mine.answer('Car', 'Brakes', 'idea', false, 'school');
  now += 30 * DAY;
  assert.deepEqual(mine.repeat().map((item) => item.title), ['Brakes', 'Gears']);
  assert.deepEqual(mine.next('Car', ['Gears', 'Brakes', 'Seats']), { kind: 'repeat', title: 'Gears' });
  mine.answer('Car', 'Gears', 'idea', false, 'school');
  assert.equal(mine.topic('Car', 'Gears').box, 0);
  assert.equal(new Progress(store, () => now).state('car', 'gears'), 'weak', 'it is still there after a restart');
});

test('it goes on to new ideas and then to a related object with a reason', () => {
  const mine = new Progress(shelf(), () => 5);
  assert.deepEqual(mine.next('Wind turbine', ['A', 'B']), { kind: 'learn', title: 'A' });
  for (const title of ['A', 'B']) mine.answer('Wind turbine', title, 'idea', true, 'school');
  const next = mine.next('Wind turbine', ['A', 'B']);
  assert.equal(next.kind, 'object');
  assert.ok(next.why.length > 20);
  mine.seen(next.name, 'x');
  assert.notEqual(mine.nextObject('Wind turbine').name, next.name, 'one already opened is not suggested first');
});

test('the level changes only after enough answers at that level', () => {
  const mine = new Progress(shelf(), () => 5);
  for (let i = 0; i < 3; i += 1) mine.answer('Car', `T${i}`, 'idea', true, 'school');
  assert.equal(mine.suggestLevel('school'), null);
  mine.answer('Car', 'T4', 'idea', true, 'school');
  assert.equal(mine.suggestLevel('school'), 'expert');
  assert.equal(mine.suggestLevel('expert'), null);
  mine.answer('Car', 'T5', 'idea', false, 'expert');
  mine.answer('Car', 'T6', 'idea', false, 'expert');
  assert.equal(mine.suggestLevel('expert'), 'school');
  mine.answer('Car', 'T7', 'idea', false, 'simple');
  mine.answer('Car', 'T8', 'idea', false, 'simple');
  assert.equal(mine.suggestLevel('simple'), null, 'there is nothing easier');
});

test('a damaged or missing store never stops a lesson, and deleting really deletes', () => {
  const store = shelf();
  store.setItem('form-learning', '{broken');
  const mine = new Progress(store, () => 5);
  mine.answer('Car', 'A', 'part', true);
  assert.equal(mine.data.recent.length, 0, 'finding a part says nothing about the reading level');
  mine.clear();
  assert.equal(store.getItem('form-learning'), null);
  new Progress({ getItem() { throw new Error('off'); }, setItem() { throw new Error('full'); } }).answer('Car', 'A', 'idea', true, 'school');
});

test('questions keep one right answer, and a date question hides its date', () => {
  const { all } = choices(['?', 'yes', 'no', 'never'], () => 0.5);
  assert.equal(all.filter((item) => item.right).length, 1);
  const question = dateQuestion([{ year: 1702, text: 'It was completed in 1702.' }, { year: 1810, text: 'In 1810 it burned.' }, { year: 1954, text: 'It opened in 1954.' }], () => 0.5);
  assert.ok(!question[0].includes(question[1]));
  assert.equal(new Set(question.slice(1)).size, 3);
  assert.equal(dateQuestion([{ year: 1, text: 'x' }]), null);
});
