import assert from 'node:assert/strict';
import test from 'node:test';
const { firstSentences, useful } = await import('../src/upgrades/story.js');
const { hide, pickWrong, questionsFor } = await import('../src/teacher/questions.js');
const { Coach } = await import('../src/teacher/coach.js');
const { Progress, WAIT } = await import('../src/teacher/progress.js');
const shelf = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }; };
const step = (title, parts, simple, more = {}) => ({ title, parts, simple, school: `${simple} In more detail.`, expert: `${simple} In full detail.`, written: true, ...more });
const STEPS = [
  step('Heating the water', ['Boiler'], 'The boiler burns gas and warms cold water until it is nearly boiling.'),
  step('Pushing it uphill', ['Pump'], 'A pump sends liquid upstairs through long copper pipes against gravity.'),
  step('Warming the room', ['Radiator'], 'The radiator gives heat to cool air, and warm air rises to the ceiling.'),
  step('Checking the temperature', ['Thermostat'], 'A thermostat compares the air with the number you chose and switches the flame.'),
  step('Handling expansion', ['Tank'], 'A small tank catches extra volume, because hot liquid takes up more space.'),
];
const make = (progress, more = {}) => new Coach({ object: 'Heating system', steps: STEPS, progress, names: (item) => item.parts, random: () => 0.5, ...more });
/** Plays a session. knows(title, turn) decides whether the student answers correctly. */
const play = (coach, knows) => {
  const seen = [];
  for (let move = coach.next(); move; move = coach.next()) {
    seen.push([move.kind, move.step.title, move.level]);
    if (move.kind === 'teach') coach.read();
    const { ask } = coach.question();
    coach.answer(knows(move.step.title, seen.length) ? ask[1] : ask[2]);
    assert.ok(seen.length < 40, 'a session always ends');
  }
  return seen;
};

test('any lesson gets questions with one right answer that is not given away', () => {
  STEPS.forEach((item, index) => {
    const list = questionsFor(STEPS, index, { names: (one) => one.parts });
    assert.ok(list.length >= 2, item.title);
    for (const { kind, ask: [question, right, ...wrong] } of list) {
      assert.ok(wrong.length >= 2 && !wrong.includes(right) && new Set(wrong).size === wrong.length);
      if (kind.startsWith('part')) assert.ok(!question.toLowerCase().includes(right.toLowerCase()), question);
    }
  });
  assert.equal(hide('The pump pumps.', 'Pump'), '', 'too little is left to answer from');
});

test('words written by the local AI are never tested, not even with a source next to them', () => {
  const guess = STEPS.map((item, index) => (index === 1 ? { ...item, written: false, source: { title: 'Article' } } : item));
  assert.deepEqual(questionsFor(guess, 1, { names: (one) => one.parts }), []);
  for (let index = 0; index < guess.length; index += 1) for (const { ask } of questionsFor(guess, index, { names: (one) => one.parts })) assert.ok(!ask.includes('Pushing it uphill') && !ask.includes('Pump'), 'it is not used as an answer either');
  assert.equal(make(new Progress(shelf()), { steps: STEPS.map((item) => ({ ...item, written: false, source: { title: 'Article' } })) }).ready, false);
});

test('two students who answer differently get different sessions', () => {
  let now = 1000;
  const good = new Progress(shelf(), () => now), weak = new Progress(shelf(), () => now);
  const easy = play(make(good), () => true), hard = play(make(weak), (title) => title !== 'Pushing it uphill');
  assert.equal(easy.length, 5);
  assert.deepEqual(easy.map(([kind]) => kind), ['teach', 'teach', 'teach', 'ask', 'ask'], 'after three right answers it asks before it explains');
  assert.equal(easy.at(-1)[2], 'expert', 'and it goes deeper');
  assert.ok(hard.filter(([, title]) => title === 'Pushing it uphill').length === 3, 'a missed idea returns twice, not for ever');
  assert.equal(hard.filter(([, title]) => title === 'Pushing it uphill')[1][2], 'simple', 'in simpler words');
  now += WAIT[0] + 1;
  assert.equal(make(weak).queue[0].step.title, 'Pushing it uphill', 'the next session starts with it');
  assert.equal(make(good).queue[0].state, 'learning');
});

test('a missed idea does not come straight back, and is asked in another way', () => {
  const coach = make(new Progress(shelf(), () => 5));
  coach.next(); coach.read();
  const first = coach.question().kind;
  coach.answer('');
  assert.notEqual(coach.next().step.title, STEPS[0].title);
  coach.read(); coach.question(); coach.answer(coach.asked.ask[1]);
  while (coach.next().step.title !== STEPS[0].title) { coach.read(); coach.question(); coach.answer(coach.asked.ask[1]); }
  coach.read();
  assert.notEqual(coach.question().kind, first);
});

test('it says what was mixed up, and brings that wrong answer back', () => {
  const progress = new Progress(shelf(), () => 5), coach = make(progress);
  coach.next(); coach.read();
  const { ask } = coach.question(), result = coach.answer(ask[2]);
  assert.equal(result.right, false);
  assert.ok(result.mixed && result.mixed.title !== STEPS[0].title);
  assert.equal(progress.topic('Heating system', STEPS[0].title).mixed, ask[2]);
  assert.ok(pickWrong({ ask: ['?', 'yes', 'a', 'b', 'c', 'd'] }, 'd').ask.includes('d'));
});

test('two wrong answers make it easier, and what is known is left out', () => {
  let now = 1000;
  const progress = new Progress(shelf(), () => now), coach = make(progress);
  let change = null;
  for (let i = 0; i < 2; i += 1) { coach.next(); coach.read(); coach.question(); change = coach.answer('').changed; }
  assert.equal(change, 'easier');
  assert.equal(coach.level, 'simple');
  const other = new Progress(shelf(), () => now);
  for (let i = 0; i < 2; i += 1) { other.answer('Heating system', STEPS[2].title, 'idea', true, 'school'); now += WAIT[1] + 1; }
  now -= WAIT[1];
  assert.equal(other.state('Heating system', STEPS[2].title), 'known');
  assert.ok(!make(other).queue.some((item) => item.step.title === STEPS[2].title));
});

test('a part missed in one object comes first in the next object that has it', () => {
  const progress = new Progress(shelf(), () => 5);
  progress.answer('Aquarium', 'Moving the water', 'idea', false, 'school', { parts: ['pump'] });
  const [first] = make(progress).queue;
  assert.equal(first.step.title, 'Pushing it uphill');
  assert.match(first.why, /pump in the aquarium/);
  assert.equal(progress.nextObject('Umbrella').name, 'Aquarium', 'and an object without links leads back to what is weak');
});

test('questions made for any object can be repeated later without opening it', () => {
  const store = shelf(), coach = make(new Progress(store, () => 5));
  coach.next(); coach.read(); coach.question(); coach.answer('');
  const [kept] = new Progress(store, () => 5).repeat();
  assert.equal(kept.check.wrong.length, 2);
  assert.ok(kept.why);
});

test('any object with certain part names can be learned: first the name, then the job in the words of an article', () => {
  const fact = { text: 'The kidneys filter the blood and send waste to the bladder.', title: 'Human body', url: 'https://example.org' };
  const steps = ['Kidney', 'Heart', 'Bladder', 'Stomach'].map((title) => ({ title, part: true, parts: [title], text: '', facts: title === 'Kidney' ? [fact] : [] }));
  const [look, job] = questionsFor(steps, 0);
  assert.equal(look.kind, 'look');
  assert.ok(!job.ask[0].includes('kidney') && job.ask[1] === 'Kidney' && !job.ask.includes('Bladder'), 'a part that the sentence names is no wrong answer');
  const progress = new Progress(shelf(), () => 5), coach = new Coach({ object: 'Human body', steps, progress });
  coach.next(); coach.read();
  assert.equal(coach.question().kind, 'look');
  coach.answer('Kidney');
  assert.equal(new Coach({ object: 'Human body', steps, progress }).asks.size, 4);
  assert.deepEqual(questionsFor(steps.slice(0, 2), 0), [], 'two parts are too few to choose from');
});

test('a tour only asks for a stop that the sentence names in full', () => {
  const tour = (title, text) => ({ title, text, tour: true, parts: [] });
  const steps = [tour('What is the Old Mill?', 'The Old Mill is a stone tower on a hill above the river.'), tour('Main dome', 'The smaller domes are supported by columns on the top of the roof.'),
    tour('Minaret', 'Four minarets flank the tomb building at each corner of the wide platform.'), tour('Gate', 'The gate faces the river and the long garden.'), tour('Garden', 'The garden has four long pools of water.')];
  assert.deepEqual(questionsFor(steps, 0), []);
  assert.deepEqual(questionsFor(steps, 1), [], 'the smaller domes are not the main dome');
  const [{ ask }] = questionsFor(steps, 2);
  assert.match(ask[0], /Four … flank/);
  assert.ok(ask[1] === 'Minaret' && !ask.some((text) => /^What is the/.test(text)));
});

test('a part with nothing to say about it is left out, and only serves as a wrong answer', () => {
  const steps = ['Lid', 'Valve', 'Screw'].map((title) => ({ title, part: true, parts: [title], text: title === 'Valve' ? 'The valve lets steam out.' : '', facts: [], bare: title !== 'Valve' }));
  const coach = new Coach({ object: 'Pot', steps, progress: new Progress(shelf(), () => 5) });
  assert.deepEqual([...coach.asks.keys()], ['Valve']);
  assert.deepEqual(coach.asks.get('Valve')[0].ask.slice(1), ['Valve', 'Lid', 'Screw']);
  assert.equal(useful({ name: 'Lid', description: 'Part of the pressure cooker as modelled by GiyoP.' }), '');
});

test('a dot inside a sentence does not cut off its beginning', () => {
  assert.equal(firstSentences('The rectum (pl.: rectums) is the last part of the gut. It is short.', 60), 'The rectum (pl.: rectums) is the last part of the gut.');
});
