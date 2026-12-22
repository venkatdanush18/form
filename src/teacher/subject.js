// What the open model is: a machine, a living thing, a place… and how that changes the way it is taught.
import { grouped, plain } from './names.js';

export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const DOES = { spin: 'turn', slide: 'go back and forth', swing: 'swing', glow: 'light up', beat: 'squeeze and relax', breathe: 'fill and empty', artist: 'move' };

export class Subject {
  constructor(app) { this.app = app; this.data = null; this.story = true; this.asked = 0; }

  forget() { this.asked += 1; this.data = null; this.dated = undefined; this.state = 'none'; this.story = true; }

  async read() {
    const { app } = this, mine = this.asked += 1, name = app.info()?.name;
    if (!name || app.info().sample) return;
    this.state = 'reading';
    const groups = grouped(app.components);
    try {
      const response = await fetch('/api/subject', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.slice(0, 90), parts: [...groups.values()].slice(0, 60).map((group) => group.name.slice(0, 90)) }) });
      if (!response.ok) throw new Error('offline');
      const data = await response.json();
      if (mine !== this.asked) return;
      this.data = data;
      this.state = 'read';
      // A dam or a power station is a place that also works, so its working comes first.
      this.story = data.kind === 'place' && !data.works;
      for (const step of data.tour?.steps || []) {
        const found = step.parts.map((part) => groups.get(plain(part))).filter(Boolean);
        step.guess = found.some((group) => group.guess); // true, but the part it is about cannot be pointed at
        step.parts = found.flatMap((group) => group.ids);
      }
    } catch (error) { if (mine === this.asked) this.state = 'failed'; }
  }

  get place() { return this.data?.kind === 'place'; }
  get tour() { return this.place && this.data.tour?.steps?.length ? this.data.tour : null; }
  /** Is the tour what the panel shows now? */
  get touring() { return !!this.tour && this.story; }
  get choice() { return !!this.tour && !!this.data.works; }
}

/** One line that says what to look for on screen, from what really moves there. */
export function watchLine(parts, motions, carries = []) {
  const kinds = new Map();
  for (const part of parts) { const motion = motions.find((item) => item.id === part.id); if (motion) kinds.set(motion.kind, [...(kinds.get(motion.kind) || []), part.name.toLowerCase()]); }
  const told = [...kinds].map(([kind, names]) => `the ${list(names.slice(0, 3))} ${DOES[kind]}`);
  const still = parts.filter((part) => !motions.some((item) => item.id === part.id)).map((part) => part.name.toLowerCase());
  const lines = [];
  if (told.length) lines.push(`Watch ${list(told)}.`);
  else if (still.length && motions.length) lines.push(`The ${list(still.slice(0, 3))} ${still.length > 1 || /[^s]s$/.test(still[0]) ? 'do' : 'does'} not move in this model.`);
  if (carries.length) lines.push(`The dots show ${list(carries)} being passed on.`);
  return lines.join(' ');
}
