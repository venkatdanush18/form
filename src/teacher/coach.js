// Chooses what this student should do next: explain, ask, or come back to something. It only decides; learning.js shows it.
import { baseName, pickWrong, questionsFor } from './questions.js';

const LEVELS = ['simple', 'school', 'expert'];
const SHORT = 5; // ideas in one session, about five minutes
const quiet = (name) => baseName(name).toLowerCase();

export class Coach {
  /** steps: the lesson. progress: what is remembered. names(step): certain part names. */
  constructor({ object, steps, progress, level = 'school', names = () => [], random = Math.random }) {
    Object.assign(this, { object, steps, progress, names, random, level, streak: 0, slips: 0, steady: 0, turn: 0, results: new Map() });
    this.asks = new Map(steps.map((step, index) => [step.title, questionsFor(steps, index, { names })]).filter(([, list]) => list.length));
    this.queue = this.plan();
    this.total = this.queue.length;
  }

  get ready() { return this.asks.size > 0; }

  /** Weak ideas first, then those due, then new ones that touch a weak spot from another object, then the rest in lesson order. */
  plan() {
    const { object, progress } = this, items = [];
    for (const step of this.steps) {
      if (!this.asks.has(step.title)) continue;
      const state = progress.state(object, step.title), from = state === 'new' ? progress.weakPart(object, this.names(step).map(quiet)) : null;
      const at = { weak: 0, due: 1, new: from ? 2 : 3, learning: 4 }[state];
      if (at === undefined) continue; // known, and not due yet
      const why = { weak: 'You missed this last time, so it comes first.', due: 'It is time to check that you still remember this.', learning: 'You started this one. Once more helps it stay.', new: from ? `You missed the ${from.part} in the ${from.object.toLowerCase()}. It is here too.` : '' }[state];
      items.push({ step, state, at, why });
    }
    const chosen = items.map((item, i) => [item, i]).sort((a, b) => a[0].at - b[0].at || a[1] - b[1]).map(([item]) => item);
    return chosen.slice(0, SHORT).map((item) => ({ ...item, teach: this.teachFirst(item.state), after: 0 }));
  }

  /** Something remembered is asked straight away. Something new or missed is explained first. */
  teachFirst(state) { return state === 'new' || state === 'weak'; }

  /** The next thing to do, or null at the end. */
  next() {
    this.turn += 1;
    if (!this.queue.length) return this.now = null;
    // Something just missed waits for one other idea, so that it is remembered and not only repeated.
    const at = Math.max(0, this.queue.findIndex((item) => item.after <= this.turn)), [item] = this.queue.splice(at, 1);
    // Three right in a row: ask first and explain only if it is needed.
    const test = item.teach && item.state === 'new' && !item.again && this.streak >= 3;
    if (test) item.why = 'Three right in a row, so try this one before it is explained.';
    this.now = { kind: item.teach && !test ? 'teach' : 'ask', item, step: item.step, why: item.why, level: item.again || item.state === 'weak' ? this.easier() : this.level };
    return this.now;
  }

  /** After reading, the same idea is asked. */
  read() { return this.now = { ...this.now, kind: 'ask' }; }

  easier() { return LEVELS[Math.max(0, LEVELS.indexOf(this.level) - 1)]; }

  /** The question for what is open now. A second try is asked in another way when the lesson allows it. */
  question() {
    const { step } = this.now, list = this.asks.get(step.title), known = this.progress.topic(this.object, step.title);
    const fresh = list.filter((item) => item.kind !== known?.asked);
    // Whoever got it right before gets the deeper question, and whoever missed it the plain one.
    const deep = this.level === 'expert' || (known?.box || 0) > 0;
    const choice = fresh.find((item) => item.deep === deep) || fresh[0] || list[0];
    return this.asked = pickWrong(choice, known?.mixed || '', this.random);
  }

  /** picked: the text the student chose, or '' for "I don't know". Returns what to say about it. */
  answer(picked) {
    const { step, item } = this.now, { kind, ask, meant } = this.asked, right = picked === ask[1];
    const mixed = !right && picked ? this.steps.find((other) => other.title === meant[picked]) : null;
    this.progress.answer(this.object, step.title, 'idea', right, this.level, {
      asked: kind, mixed: right ? '' : picked, why: this.asked.fact?.text || step.simple || step.text || '',
      // It can be asked again later without opening the model, unless the student has to see it.
      ...(kind === 'look' ? {} : { check: { question: ask[0], right: ask[1], wrong: ask.slice(2) } }), parts: this.names(step).map(quiet).slice(0, 4),
    });
    this.results.set(step.title, right);
    if (right) { this.streak += 1; this.steady += 1; this.slips = 0; } else {
      this.streak = this.steady = 0;
      this.slips += 1;
      // At most two more tries now. After that it comes back another day.
      if ((item.again || 0) < 2) this.queue.push({ ...item, again: (item.again || 0) + 1, teach: true, after: this.turn + 2, why: `You missed this a moment ago.${item.step.simple ? ' Here it is in simpler words.' : ' Have another look.'}` });
    }
    const changed = this.adapt();
    return { right, answer: ask[1], mixed: mixed && mixed !== step ? mixed : null, changed };
  }

  /** The level follows the student inside a session. Their own choice in How it works is not touched. */
  adapt() {
    const at = LEVELS.indexOf(this.level), to = this.steady >= 4 ? at + 1 : this.slips >= 2 ? at - 1 : at;
    if (to === at || !LEVELS[to]) return null;
    this.level = LEVELS[to];
    this.steady = this.slips = 0; // the next change needs new answers
    return to > at ? 'harder' : 'easier';
  }

  setLevel(level) { this.level = level; this.now.level = level; this.steady = this.slips = 0; }

  get done() { return this.results.size; }
  summary() {
    const known = [], back = [];
    for (const [title, right] of this.results) (right ? known : back).push(title);
    const left = [...this.asks.keys()].filter((title) => !this.results.has(title) && this.progress.state(this.object, title) !== 'known').length;
    return { known, back, left };
  }
}
