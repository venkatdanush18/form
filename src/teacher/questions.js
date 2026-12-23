// Questions for any lesson, made from its own checked sentences. No AI is asked, so this costs nothing and takes no time.
// Words written by the local AI are never tested, only hand-written lessons, sentences from articles, and parts whose
// name is certain. A student must never be marked wrong by a guess.
const COMMON = new Set('the and for its you are was one two out off all can not but how who why has had his her our any about after also away back because before being comes does down each every from goes have help helps holds into keep keeps like made make makes more most move moves much only other over part parts past same some that their them then there these they thing this through turn turns under used uses using very water what when where which while with work works your'.split(' '));
const stem = (word) => word.toLowerCase().replace(/s$/, '').replace(/(?:ing|ie|ed|e|y)$/, '');
const words = (text) => (String(text || '').toLowerCase().match(/[a-z]{4,}/g) || []).filter((word) => !COMMON.has(word)).map(stem);
export const baseName = (name) => String(name).replace(/\s+\d+$/, '').replace(/\b(?:left|right|front|rear|upper|lower)\b\s*/gi, '').trim() || String(name);
/** Does the text name this, or anything with one of its words? */
const mentions = (text, name) => { const said = new Set((String(text || '').toLowerCase().match(/[a-z]{3,}/g) || []).map(stem)), own = (name.toLowerCase().match(/[a-z]{3,}/g) || []).map(stem); return own.length > 0 && own.some((word) => said.has(word)); };
const everything = (step) => [step.title, step.simple, step.school, step.expert, step.text].join(' ');

/** Is the text of this step checked, so that it may be tested? */
export const sure = (step) => !!(step.written || step.checked || step.tour || step.question || step.part);

/** The text with the answer taken out, or '' when too little is left to answer from. */
export function hide(text, answer) {
  const secret = new Set((answer.toLowerCase().match(/[a-z]{3,}/g) || []).map(stem));
  let gaps = 0;
  const left = String(text || '').replace(/[A-Za-z]{3,}/g, (word) => (secret.has(stem(word)) && !COMMON.has(word.toLowerCase()) ? (gaps += 1, '…') : word)).replace(/…(?:\s+…)+/g, '…');
  return gaps <= 4 && words(left).length >= 4 ? left.slice(0, 320) : '';
}

/** The text with this whole name taken out, singular or plural, or '' when it is not there. A sentence about "the smaller domes" says nothing about the main dome. */
function gap(text, name) {
  const phrase = name.toLowerCase().replace(/([^s])s$/, '$1').split(/[^a-z0-9]+/).filter(Boolean).join('[\\s-]+');
  if (!phrase) return '';
  const left = String(text || '').replace(new RegExp(`\\b${phrase}(?:e?s)?\\b`, 'gi'), '…');
  return left.includes('…') && left.split('…').length <= 5 && words(left).length >= 4 ? left.slice(0, 320) : '';
}
const sentences = (text) => String(text || '').match(/[^.!?]+(?:[.!?]+(?!\s|$)[^.!?]*)*[.!?]+/g)?.map((one) => one.trim()) || [];

/** A stop on the tour of a place: one sentence of the article with the name of the stop taken out. "How it was built" is no name, so it gets none. */
function tourQuestions(steps, step) {
  const named = (one) => one.tour && !/^(?:what|how|who|when|where|why)\b/i.test(one.title);
  if (step.question) return [{ kind: 'idea', deep: false, ask: step.question, meant: {} }];
  if (!named(step)) return [];
  return sentences(step.text).map((text, at) => {
    const clue = gap(text, baseName(step.title)), wrong = steps.filter((other) => other !== step && named(other) && !mentions(text, other.title) && !mentions(other.title, step.title)).map((other) => other.title);
    return clue && wrong.length > 1 && { kind: `tour${at}`, deep: at > 0, ask: [`What is missing? “${clue}”`, step.title, ...wrong.slice(0, 7)], meant: Object.fromEntries(wrong.map((name) => [name, name])) };
  }).filter(Boolean).slice(0, 3);
}

/** A part of any object: first what it is called, then what it does, in the words of an article. */
function partQuestions(steps, step) {
  if (step.bare) return []; // nothing to explain, so its name only serves as a wrong answer
  const others = steps.filter((other) => other.part && other !== step && !mentions(other.title, step.title)).map((other) => other.title), found = [];
  if (others.length < 2) return found;
  found.push({ kind: 'look', deep: false, ask: ['What is the lit-up part called?', step.title, ...others.slice(0, 7)], meant: Object.fromEntries(others.map((name) => [name, name])) });
  (step.facts || []).forEach((fact, at) => {
    const clue = gap(fact.text, step.title), wrong = others.filter((name) => !mentions(fact.text, name));
    if (clue && wrong.length > 1) found.push({ kind: `fact${at}`, deep: true, fact, ask: [`Which part is missing? “${clue}”`, step.title, ...wrong.slice(0, 7)], meant: Object.fromEntries(wrong.map((name) => [name, name])) });
  });
  return found;
}

const big = (name) => name.charAt(0).toUpperCase() + name.slice(1);
/**
 * Every question a step can be tested with, the best first: [{ kind, deep, ask: [question, right, wrong, wrong…], meant: { wrong answer: step title } }].
 * names: the certain names of a step's parts. The order of steps is never asked: many lessons list things that do not follow one another.
 */
export function questionsFor(steps, index, { names = () => [] } = {}) {
  const step = steps[index], found = [];
  if (!step || !sure(step)) return found;
  if (step.part) return partQuestions(steps, step);
  if (step.tour) return tourQuestions(steps, step);
  if (step.question) found.push({ kind: 'idea', deep: false, ask: step.question, meant: {} });
  const others = steps.filter((other, at) => at !== index && sure(other) && other.title !== step.title), whole = everything(step), near = new Set(words(whole));
  const own = [...new Set(names(step).map(baseName))], parts = {};
  for (const other of others) for (const name of names(other).map(baseName)) if (!own.some((mine) => mentions(mine, name)) && !mentions(whole, name)) parts[big(name)] ??= other.title;
  // A step about nearly the same thing would also be right, so it is not offered as a wrong answer.
  const apart = others.filter((other) => !words(other.title).some((word) => near.has(word)));
  const texts = [...new Set([step.simple || step.text, step.school].filter(Boolean))];
  texts.forEach((text, at) => {
    const right = own.find((name) => gap(text, name)), wrong = Object.keys(parts), clue = right && gap(text, right);
    if (clue && wrong.length > 1) found.push({ kind: `part${at}`, deep: at > 0, ask: [`Which part is missing? “${clue}”`, big(right), ...wrong.slice(0, 6)], meant: parts });
    const about = hide(text, step.title);
    if (about && apart.length > 1) found.push({ kind: `title${at}`, deep: at > 0, ask: [`What is this about? “${about}”`, step.title, ...apart.slice(0, 6).map((other) => other.title)], meant: Object.fromEntries(apart.map((other) => [other.title, other.title])) });
  });
  return found;
}

/** Two wrong answers for the screen. The one this student mixed up before comes back on purpose. */
export function pickWrong({ ask: [question, right, ...wrong], ...more }, mixed = '', random = Math.random) {
  const order = wrong.map((text) => [text === mixed ? -1 : random(), text]).sort((a, b) => a[0] - b[0]).map(([, text]) => text);
  return { ...more, ask: [question, right, ...order.slice(0, 2)] };
}
