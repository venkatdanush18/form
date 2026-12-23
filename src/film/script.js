// Writes the screenplay of a story film from what FORM already teaches about an object.
// Every film has the same shape: a hook, the object, a person for size or place, its parts, how they come together,
// the journey that explains it, a turn, and an ending.
// Nothing here makes up a fact. The journey is the lesson, and the turn is a law or a sentence with a source.
import { sentences } from '../voices/sentences.js';

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const plain = (name) => String(name || 'object').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const own = (name) => /^(the|a|an|my) /i.test(name);
/** "electric fan" gives "an electric fan". A name such as "Taj Mahal" keeps its capitals and has no article. */
export function called(name, proper = false) {
  const text = plain(name);
  if (own(text)) return text;
  if (proper) return text;
  const small = text.split(' ').map((word) => (/^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word)).join(' ');
  return `${/^([aeio]|u(?!ni|se|ti|k))/i.test(small) || /^[AEFHILMNORSX]\d*\b(?![a-z])/.test(small) ? 'an' : 'a'} ${small}`;
}

/** Names of parts are spoken like any other word, but an abbreviation or a name with capitals inside stays as it is. */
const spoken = (name) => plain(name).split(' ').map((word) => (/^[A-Z][a-z-]+$/.test(word) ? word.toLowerCase() : word)).join(' ');

// The first lines for objects FORM has a lesson for. `answer` comes back to the question at the end.
const HOOKS = [
  [/\bwind ?(turbine|mill)/i, ['It burns nothing. It only waits.', 'And when the wind comes, it makes electricity.']],
  [/\bfans?$/i, ['A fan does not make the air colder.', 'So why do you feel cooler?'], 'And you feel cooler because moving air carries heat away from your skin.'],
  [/\b(bicycle|bike)s?$/i, ['This machine has no engine.', 'The engine is you.']],
  [/\bchair$/i, ['You sit down, and it catches you.', 'But what is really holding you up?']],
  [/\bdrill$/i, ['Your hand could never turn this fast.', 'So what is doing the work?']],
  [/\b(electric|induction|ac) motor$/i, ['No fire. No steam.', 'Only magnets, and a shaft that will not stop turning.']],
  [/\b(jet|turbofan|turbojet|aircraft|airplane|aeroplane) engine$|^turbofan$/i, ['Four words keep a jet in the sky.', 'Suck. Squeeze. Bang. Blow.']],
  [/\bdam$/i, ['Behind this wall, a whole lake is pushing.', 'And that push can become electricity.']],
  [/\b(nuclear|reactor)/i, ['It splits atoms, to do something very old.', 'It boils water.']],
  [/\b(motorcycle|motorbike)s?$/i, ['Every second you ride, fuel explodes beneath you.', 'Again, and again, and again.']],
  [/\bv ?8\b/i, ['Eight cylinders. Eight small explosions, one after another.', 'And all of them push the same shaft.']],
  [/^(a |the )?(car|automobile|sedan)s?$/i, ['There is a fire inside it.', 'It is lit again and again, thousands of times a minute.']],
];
const PLAIN_HOOK = {
  moves: ['Something in here is about to move.', 'But what makes it move?'],
  still: ['You may have seen one a hundred times.', 'But have you ever looked inside?'],
  place: ['It stands perfectly still.', 'But it has a story to tell.'],
};
const HEART = [
  { id: 'hook', say: ['Right now, something inside you is working.', 'It started before you were born.'] },
  { id: 'title', still: true, say: ['If it stopped, your brain would have only minutes.'] },
  { id: 'title', say: ['This is your heart.', 'Every part of you needs oxygen to live, and your blood carries it. The heart keeps that blood moving.'] },
  { id: 'person', say: ['It sits here, in the middle of your chest, between your lungs.'] },
  { id: 'parts', say: ['It has four rooms, called chambers.', 'And four valves, doors that open only one way.'], each: [/(?:wall|cavity) of (?:left|right) (?:atrium|ventricle)/i, /tricuspid|mitral|(?:aortic|pulmonary) valve|cusp|leaflet/i] },
  { id: 'join', flow: 'all', say: ['Veins bring the blood in. Arteries carry it out.'] },
  { id: 'dive', say: ["So let's go inside, and follow the blood."] },
  { id: 'step', at: 1, say: ['It has come back from your body, tired. It has given its oxygen away.'] },
  { id: 'step', at: 2, say: ['A door swings open, and it falls into the first pump.'] },
  { id: 'step', at: 3, say: ['Squeeze! The first pump sends it up to your lungs.'] },
  { id: 'step', at: 4, say: ['There, it picks up fresh oxygen from the air you breathe, and comes back bright red.'] },
  { id: 'step', at: 5, say: ['Now, the second pump, the strongest of all.'] },
  { id: 'step', at: 6, say: ['One hard squeeze, and it races out, carrying oxygen to the rest of your body.'] },
  { id: 'turn', say: ['And here is a secret.', 'Tired blood is not really blue. We only paint it that way. It is dark red.'] },
  { id: 'end', say: ['Every single minute, your heart does all of that about sixty times.', 'And you never even had to ask.'] },
];

const pieces = (text) => sentences(String(text || '').replace(/\s*\([^)]*\)/g, ''), 400).flatMap((piece) => piece.match(/.+?[.!?]+(?=\s|$)|.+$/g) || []).map((item) => item.trim());

/** What an article says about the building itself. Ticket prices, visitor numbers and quoted inscriptions do not belong in its story. */
export function aboutPlace(text) {
  return pieces(text).filter((item) => !/["“”]|\b(ticket|pric(e|es|ing)|entr(y|ance) fees?|admission|touris[mt]s?|visitors?|foreigners?|opening hours|parking)\b/i.test(item)).join(' ');
}

/** The first sentences of a text, at most `most` of them and about `longest` letters. */
export function brief(text, most = 2, longest = 170) {
  const all = pieces(text);
  // Half a quotation and very long sentences are hard to follow by ear, so they are left out when there is something else.
  const easy = all.filter((item) => item.length <= 180 && (item.match(/["“”]/g) || []).length % 2 === 0);
  const kept = [];
  for (const item of easy.length ? easy : all) { if (kept.length && (kept.length >= most || kept.join(' ').length + item.length > longest)) break; kept.push(item); }
  return kept.map((item) => (/[.!?]$/.test(item) ? item : `${item}.`));
}

/** A sentence with a number in it that the journey does not say, from the steps that have a source. */
export function surpriseIn(steps) {
  for (const step of steps) {
    if (step.sure === false) continue;
    const told = brief(step.simple || step.text).join(' ');
    for (const text of [step.school, step.expert]) {
      const found = brief(text, 9, 2000).find((line) => /\d/.test(line) && line.length < 150 && !told.includes(line));
      if (found) return { text: found, parts: step.parts, source: step.source };
    }
  }
  return null;
}

/** At most `most` steps, always with the first and the last. */
function chosen(steps, most) {
  if (steps.length <= most) return steps;
  return Array.from({ length: most }, (_, i) => steps[Math.round(i * (steps.length - 1) / (most - 1))]);
}

/**
 * steps: [{ title, text, simple?, parts, sure }]. law: { law, source } or null. fact: { text, source } or null.
 * person: 'inside' for an organ, 'beside' when the size of the model can be trusted, or null.
 * named: [{ name, ids }], the parts to show one by one. count: how many parts there are. apart: can it be taken apart?
 * find: gives the ids of the parts whose name fits a pattern.
 * Gives { scenes: [{ id, say, parts, still }], sources, unsure } or null when there is nothing certain to tell.
 */
export function screenplay({ name, title = '', kind = 'machine', heart = false, moves = false, steps = [], law = null, fact = null, sources = [], person = null, named = [], count = 0, apart = false, find = () => [] }) {
  const used = [...sources];
  if (heart) return { scenes: HEART.filter((scene) => scene.id !== 'person' || person).map(({ each, ...scene }) => ({ ...(each && { each: each.map(find) }), parts: scene.at ? steps[scene.at]?.parts || [] : [], flow: scene.at ? steps[scene.at]?.flow : null, ...scene })), sources: used, unsure: false };
  const place = kind === 'place', told = steps.filter((step) => brief(step.simple || step.text).length);
  const sure = told.filter((step) => step.sure !== false), journey = chosen(sure.length >= 3 ? sure : told, 6);
  if (journey.length < 2) return null;
  const proper = place || /[A-Z].*\s[A-Z]/.test(plain(name)) && !/^[A-Z][a-z]+( [a-z]+)*$/.test(plain(name)) && kind !== 'machine';
  const thing = title || called(name, proper), hook = !place && HOOKS.find(([pattern]) => pattern.test(plain(name)));
  const scenes = [
    { id: 'hook', say: hook ? hook[1] : PLAIN_HOOK[place ? 'place' : moves ? 'moves' : 'still'], parts: journey.find((step) => step.parts?.length)?.parts || [] },
    { id: 'title', say: [`This is ${thing}.`], parts: [] },
    ...(person ? [{ id: 'person', say: [person === 'inside' ? 'And this is where it sits, inside you.' : 'Next to a person, it is about this big.'], parts: [] }] : []),
    { id: 'dive', say: place ? ["Let's walk around it, and look closer."] : apart ? ["Let's take it apart.", ...(count > named.length && named.length > 1 ? [`This model has ${count} parts. Here are some that matter most.`] : [])] : ["Let's look closer, and follow what happens."], parts: [] },
    ...(named.length > 1 ? [{ id: 'parts', say: named.map((part, i) => `${i && i === named.length - 1 ? 'And the' : 'The'} ${spoken(part.name)}.`), each: named.map((part) => part.ids), parts: [] }] : []),
    ...(apart ? [{ id: 'join', say: ['Now watch how they fit together.'], parts: [] }] : []),
    ...journey.map((step, i) => ({ id: 'step', title: step.title, parts: step.parts || [], say: brief(step.simple || step.text) })),
  ];
  if (law) { scenes.push({ id: 'turn', say: ['And here is something surprising.', ...brief(law.law, 2, 190)], parts: [] }); if (law.source) used.push(law.source); }
  else if (fact) { scenes.push({ id: 'turn', say: ['And here is something most people never hear.', ...brief(fact.text, 1, 220)], parts: fact.parts || [] }); if (fact.source) used.push(fact.source); }
  scenes.push({ id: 'end', parts: [], say: [
    ...(hook?.[2] ? [hook[2]] : []),
    place ? `That is ${thing}.` : `Every part has a job, and together they make ${thing}.`,
    place ? 'Next time you see it, you will know where to look.' : 'Next time you see one, you will know what is inside.',
  ] });
  for (const scene of scenes) scene.say = scene.say.map(capital);
  return { scenes, sources: used, unsure: journey.some((step) => step.sure === false) };
}
