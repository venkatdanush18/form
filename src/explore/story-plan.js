// The order of a story: what it is, each step, and a short end.
const TALK = 2.4; // words a second for a calm reading voice
export const sayTime = (text) => text.split(/\s+/).filter(Boolean).length / TALK;

/** Whole sentences up to a length, so the voice is never cut off in the middle of one. */
export function trim(text, most) {
  if (text.length <= most) return text;
  const end = text.slice(0, most + 1).search(/[.!?](?=\s[^.!?]*$)/);
  return end > 0 ? text.slice(0, end + 1) : text;
}

/** steps: [{ title, text, timeline? }]. Returns [{ title, text, step }], about three minutes long. */
export function storyPlan(name, subject, steps, seconds = 190) {
  const first = subject?.summary && !steps[0].tour ? [{ title: name, text: trim(subject.summary, 320), step: null }] : [];
  const body = steps.map((step, index) => ({ title: step.title, text: step.text.replace(/\n/g, ' '), step: index }));
  const share = (seconds - first.reduce((sum, item) => sum + sayTime(item.text), 0)) / body.length;
  // Long steps are shortened only as far as the time asks, and never below two sentences' worth.
  const most = Math.min(480, Math.max(170, Math.round(share * TALK * 6)));
  return [...first, ...body.map((item) => ({ ...item, text: trim(item.text, most) }))];
}
