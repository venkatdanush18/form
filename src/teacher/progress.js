// What this student knows. It is kept in this browser only and is never sent anywhere.
//
// Every idea or part has a box from 0 to 5. A right answer moves it up one box, and it is asked again
// after a longer time. A wrong answer moves it back to the first box, so weak topics come back soonest.
const KEY = 'form-learning';
const MINUTE = 60_000, DAY = 86_400_000;
export const WAIT = [10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
const LEVELS = ['simple', 'school', 'expert'];
const KNOWN = 2; // right on two separate occasions, not only just after reading it
const MOST = 1500; // topics kept, so the browser's storage never fills up

/** Objects that share an idea, so what was learned about one helps with the next. */
const LINKS = [
  ['Wind turbine', 'Hoover Dam', 'Both turn a generator. One uses wind, and the other uses falling water.'],
  ['Hoover Dam', 'Nuclear reactor', 'Both end in a turbine and a generator. The reactor makes steam to turn it.'],
  ['Desk fan', 'Wind turbine', 'A fan uses electricity to move air. A wind turbine does the opposite.'],
  ['Desk fan', 'Electric motor', 'The motor inside a fan works like this bigger one.'],
  ['Electric motor', 'Cordless drill', 'A drill adds a battery and gears to a motor.'],
  ['Electric motor', 'Wind turbine', 'A generator is much like a motor that works the other way round.'],
  ['Bicycle', 'Motorcycle', 'Both use a chain to turn the rear wheel. One has an engine.'],
  ['Motorcycle', 'Car', 'Both have pistons, a crankshaft and a gearbox.'],
  ['Car', 'Jet engine', 'Both burn fuel in air, but the jet engine burns it all the time.'],
  ['Jet engine', 'Wind turbine', 'Both have blades shaped like wings.'],
  ['Heart', 'Lungs', 'The heart sends blood to the lungs to get oxygen.'],
  ['Nuclear reactor', 'Jet engine', 'Both use hot gas or steam to turn a turbine.'],
  ['Office chair', 'Bicycle', 'Both are frames that carry your weight in a clever way.'],
];

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const shelf = () => { try { return globalThis.localStorage; } catch { return null; } };

export class Progress {
  constructor(store = shelf(), now = () => Date.now()) {
    this.store = store;
    this.now = now;
    this.data = { topics: {}, objects: {}, recent: [] };
    try {
      const saved = JSON.parse(store?.getItem(KEY) || 'null');
      if (saved && typeof saved.topics === 'object' && typeof saved.objects === 'object') this.data = { topics: saved.topics || {}, objects: saved.objects || {}, recent: Array.isArray(saved.recent) ? saved.recent : [] };
    } catch { /* a damaged record starts again */ }
  }

  save() {
    const all = Object.entries(this.data.topics);
    if (all.length > MOST) this.data.topics = Object.fromEntries(all.sort((a, b) => b[1].last - a[1].last).slice(0, MOST));
    try { this.store?.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage may be full or switched off */ }
  }

  clear() { this.data = { topics: {}, objects: {}, recent: [] }; try { this.store?.removeItem(KEY); } catch { /* nothing to remove */ } }

  key(object, title) { return `${String(object).trim().toLowerCase()}|${String(title).trim().toLowerCase()}`; }
  topic(object, title) { return this.data.topics[this.key(object, title)] || null; }

  /** The student has read a step. Reading is not knowing, so it only counts as seen. */
  seen(object, title) {
    const item = this.data.objects[object.toLowerCase()] ||= { name: object, steps: [] };
    item.last = this.now();
    if (!item.steps.includes(title)) item.steps.push(title);
    this.save();
  }

  /** kind: "idea" for a question about how it works, "part" for finding a part. level is null for parts. more: what to keep with it. */
  answer(object, title, kind, right, level = null, more = {}) {
    const key = this.key(object, title), now = this.now();
    const item = this.data.topics[key] ||= { object, title, kind, box: 0, right: 0, wrong: 0, due: 0 };
    if (right) {
      item.right += 1;
      // Answering again before it is due shows a good short memory, not that it is known, so it stays in its box.
      if (now >= item.due || !item.last) item.box = Math.min(WAIT.length - 1, item.box + 1);
      item.due = Math.max(item.due, now + WAIT[item.box]);
    } else {
      item.wrong += 1;
      item.box = 0;
      item.due = now + WAIT[0];
    }
    item.last = now;
    item.missed = !right;
    Object.assign(item, more);
    if (level) this.data.recent = [...this.data.recent, { level, right }].slice(-12);
    this.save();
    return item;
  }

  /** Something the student did not understand. It comes back as a question after a while. check: { question, right, wrong } */
  doubt(object, title, check, why) {
    const item = this.data.topics[this.key(object, title)] ||= { object, title, kind: 'doubt', box: 0, right: 0, wrong: 0 };
    Object.assign(item, { check, why: String(why).slice(0, 400), missed: false, due: this.now() + WAIT[0], last: this.now() });
    this.save();
  }

  /** A part this student missed in another object, when it is also in this one. parts: plain names in small letters. */
  weakPart(object, parts) {
    for (const item of Object.values(this.data.topics)) {
      if (!item.missed || same(item.object, object)) continue;
      const part = (item.kind === 'part' ? [String(item.title).toLowerCase()] : item.parts || []).find((name) => parts.includes(name));
      if (part) return { part, object: item.object };
    }
    return null;
  }

  state(object, title) {
    const item = this.topic(object, title);
    if (!item) return 'new';
    if (item.missed) return 'weak';
    if (item.due <= this.now()) return 'due';
    return item.box >= KNOWN ? 'known' : 'learning';
  }

  /** Topics to repeat now, the weakest first. A missed topic can always be repeated. */
  repeat(object = null) {
    return Object.values(this.data.topics).filter((item) => (!object || same(item.object, object)) && (item.missed || item.due <= this.now()))
      .sort((a, b) => a.box - b.box || b.wrong - a.wrong || a.due - b.due);
  }

  /** Another level that would suit better, from the last answers at this one, or null. */
  suggestLevel(level) {
    const last = this.data.recent.filter((item) => item.level === level).slice(-4), at = LEVELS.indexOf(level);
    // Only answers since the level was last changed count.
    const run = this.data.recent.slice(-last.length);
    if (run.some((item) => item.level !== level)) return null;
    if (last.length >= 4 && last.every((item) => item.right)) return LEVELS[at + 1] || null;
    if (last.length >= 2 && last.slice(-2).every((item) => !item.right)) return LEVELS[at - 1] || null;
    return null;
  }

  /** How far the student is with one object. titles: the ideas it teaches. */
  summary(object, titles) {
    const count = { known: 0, learning: 0, weak: 0, due: 0, new: 0 };
    for (const title of titles) count[this.state(object, title)] += 1;
    return count;
  }

  /** What to do next with this object, then what to look at after it. */
  next(object, titles) {
    const weak = titles.find((title) => ['weak', 'due'].includes(this.state(object, title)));
    if (weak) return { kind: 'repeat', title: weak };
    const fresh = titles.find((title) => this.state(object, title) === 'new');
    if (fresh) return { kind: 'learn', title: fresh };
    return this.nextObject(object);
  }

  nextObject(object) {
    const tried = (name) => !!this.data.objects[name.toLowerCase()];
    const near = LINKS.filter(([a, b]) => same(a, object) || same(b, object)).map(([a, b, why]) => ({ kind: 'object', name: same(a, object) ? b : a, why }));
    const fresh = near.find((item) => !tried(item.name));
    if (fresh) return fresh;
    // For any other object: one the student opened before that still has something to repeat.
    const weak = this.repeat().find((item) => !same(item.object, object));
    return weak ? { kind: 'object', name: weak.object, why: `You still have something to repeat there: ${weak.title}.` } : near[0] || null;
  }

  objects() { return Object.values(this.data.objects).sort((a, b) => (b.last || 0) - (a.last || 0)); }
}

/** The answers in a new order each time, with the right one marked. */
export function choices([ask, right, ...wrong], random = Math.random) {
  const all = [{ text: right, right: true }, ...wrong.map((text) => ({ text, right: false }))].map((item) => [random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
  return { ask, all };
}

/** A question from the dates in a sourced timeline, or null when it would give itself away. */
export function dateQuestion(timeline, random = Math.random) {
  if (!timeline || timeline.length < 3) return null;
  const order = timeline.map((item) => [random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
  for (const item of order) {
    const text = item.text.replace(/\b(?:1[0-9]{3}|20[0-2][0-9])\b/g, '…');
    if ((text.match(/…/g) || []).length !== 1 || text.length > 220) continue;
    const others = order.filter((other) => other !== item && other.year !== item.year).slice(0, 2);
    if (others.length === 2) return [`Which year is missing? “${text}”`, String(item.year), ...others.map((other) => String(other.year))];
  }
  return null;
}
