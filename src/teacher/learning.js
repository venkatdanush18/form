// Personal lessons: one question for each idea, what to repeat and what to learn next.
// progress.js decides; this file asks and shows. Nothing leaves this browser.
import { Progress, choices } from './progress.js';
import { lessonNames } from './lessons.js';
import { HEART_QUESTIONS } from './heart-questions.js';

const LEVEL_NAME = { simple: 'Simple', school: 'School', expert: 'Expert' };
const button = (text, run, primary = false) => { const node = Object.assign(document.createElement('button'), { type: 'button', textContent: text }); node.classList.toggle('is-primary', primary); node.addEventListener('click', run); return node; };
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/** The question for an idea, also when its model is not open. */
export function questionFor(object, title) {
  const lesson = lessonNames.find((item) => item.match.test(object) && !item.not?.test(object));
  const found = lesson?.steps.find((step) => step.title === title);
  if (found) return { ask: found.question, why: found.simple };
  return /heart/i.test(object) && HEART_QUESTIONS[title] ? { ask: HEART_QUESTIONS[title], why: '' } : null;
}

export function describeState({ known, learning, weak, due, new: fresh }) {
  return [known && `${known} known`, learning && `${learning} started`, weak + due && `${weak + due} to repeat`, fresh && `${fresh} new`].filter(Boolean).join(', ');
}

/**
 * teacher: levels and steps. panel: { open(), show(), close() } for the lesson panel. app: main.js.
 */
export function installLearning(app, { level, setLevel, steps, touring }, panel) {
  const progress = new Progress();
  const box = Object.assign(document.createElement('div'), { className: 'check-box', hidden: true });
  box.setAttribute('aria-live', 'polite');
  document.querySelector('#howNote').before(box);
  const object = () => app.info()?.name || '';
  let seenTimer = 0, run = null;

  /** Three answers to choose from. done(right) is called once. */
  function options(question, done) {
    const { ask, all } = choices(question), list = Object.assign(document.createElement('div'), { className: 'check-options' });
    for (const item of all) {
      const node = button(item.text, () => {
        list.querySelectorAll('button').forEach((other, index) => { other.disabled = true; if (all[index].right) other.classList.add('is-right'); });
        if (!item.right) node.classList.add('is-wrong');
        done(item.right);
      });
      list.append(node);
    }
    return { ask, list };
  }

  // ---- In the guide: check the step that is open
  function step(current) {
    clearTimeout(seenTimer);
    box.hidden = !current?.question || !object();
    if (!current || !object()) return;
    // A step that was only skipped past has not been read.
    if (current.question) seenTimer = setTimeout(() => progress.seen(object(), current.title), 4000);
    if (box.hidden) return;
    const state = progress.state(object(), current.title);
    const label = { known: 'You know this one. Check again', weak: 'You missed this last time. Try again', due: 'Time to repeat this one' }[state] || 'Check yourself';
    box.replaceChildren(button(label, () => {
      app.stopSpeaking();
      const { ask, list } = options(current.question, (right) => {
        progress.answer(object(), current.title, 'idea', right, level());
        const said = Object.assign(document.createElement('p'), { textContent: right ? 'Right.' : 'Not quite. The right answer is marked. FORM will ask you this again soon.' });
        box.append(said);
        const other = progress.suggestLevel(level()), at = ['simple', 'school', 'expert'];
        if (other && current[other]) {
          const up = at.indexOf(other) > at.indexOf(level());
          said.textContent += up ? ' That is four right in a row, so you may be ready for more.' : ' An easier explanation may help.';
          box.append(button(`Switch to ${LEVEL_NAME[other]}`, () => setLevel(other)));
        } else if (!right && level() !== 'simple' && current.simple) box.append(button('Explain it more simply', () => setLevel('simple')));
      });
      box.replaceChildren(Object.assign(document.createElement('p'), { className: 'check-ask', textContent: ask }), list);
      list.querySelector('button').focus({ preventScroll: true });
    }));
  }

  // ---- In the lesson panel: questions one after another
  const ideas = () => (steps() || []).filter((item) => item.question);
  /** items: [{ object, title, question, why }] */
  function startIdeas(items, after) {
    run = { items, at: 0, right: 0, missed: [], after };
    askIdea();
  }
  function askIdea() {
    const { items, at } = run, item = items[at], last = at + 1 >= items.length;
    const { ask, list } = options(item.question, (right) => {
      progress.answer(item.object, item.title, 'idea', right, items.every((one) => one.object === object()) ? level() : null);
      if (right) run.right += 1; else run.missed.push(item);
      panel.say(right ? 'Right.' : `Not quite.${item.why ? ` ${item.why}` : ' The right answer is marked.'}`, [button(last ? 'See result' : 'Next question', () => { if (last) finishIdeas(); else { run.at += 1; askIdea(); } }, true)]);
    });
    panel.show({ kicker: 'QUESTIONS', count: `${at + 1} / ${items.length}`, progress: at / items.length, title: ask, text: item.object === object() ? '' : item.object, extra: list });
  }
  function finishIdeas() {
    const { items, right, missed } = run, next = progress.nextObject(items.at(-1).object);
    run = null;
    panel.show({
      kicker: 'RESULT', count: `${Math.round(right / items.length * 100)}%`, progress: right / items.length, title: `${right} of ${items.length} right`,
      text: missed.length ? 'FORM will bring these back soon:' : next ? `Well done. A good next one: ${next.name}. ${next.why}` : 'Well done.', list: missed.map((item) => item.title),
      actions: [...(missed.length ? [['Try these again', () => startIdeas(missed), true]] : next ? [[`Open ${next.name}`, () => openObject(next.name), true]] : []), ['My learning', openMine], ['Close', panel.close]],
    });
  }

  function openObject(name) {
    panel.close();
    document.querySelector('#createObjectButton').click();
    const input = document.querySelector('#projectNameInput');
    input.value = name;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }
  function openStep(title) {
    panel.close();
    if (document.querySelector('#howPanel').classList.contains('hidden')) document.querySelector('#howButton').click();
    app.showStep(Math.max(0, app.guideSteps().findIndex((item) => item.title === title)));
  }

  /** What to say and offer when the lesson panel opens on a model. */
  function start(partsActions) {
    const all = ideas(), name = object();
    if (!all.length || touring()) return null;
    const titles = all.map((item) => item.title), next = progress.next(name, titles);
    const items = [...all].sort((a, b) => rank(name, a.title) - rank(name, b.title)).map((item) => ({ object: name, title: item.title, question: item.question, why: item.simple }));
    const first = next?.kind === 'repeat' ? [`Repeat: ${next.title}`, () => openStep(next.title), true] : next?.kind === 'learn' ? [`${titles.every((title) => progress.state(name, title) === 'new') ? 'Start' : 'Continue'}: ${next.title}`, () => openStep(next.title), true]
      : next ? [`Next: ${next.name}`, () => openObject(next.name), true] : null;
    return {
      kicker: 'LESSON', title: `Learn the ${name.toLowerCase()}`,
      text: `${count(all.length, 'idea')}: ${describeState(progress.summary(name, titles))}.${next?.kind === 'object' ? ` ${next.why}` : ''}`,
      actions: [...(first ? [first] : []), [`Answer ${count(items.length, 'question')}`, () => startIdeas(items)], ...partsActions, ['My learning', openMine]],
    };
  }
  const rank = (name, title) => ['weak', 'due', 'new', 'learning', 'known'].indexOf(progress.state(name, title));

  function openMine() {
    panel.open();
    const due = progress.repeat(), all = progress.objects(), topics = Object.values(progress.data.topics);
    const names = [...new Map([...all.map((item) => item.name), ...topics.map((item) => item.object)].map((name) => [name.toLowerCase(), name])).values()];
    if (!names.length) { panel.show({ kicker: 'MY LEARNING', title: 'Nothing here yet', text: 'Open a model, press How it works, and answer Check yourself. FORM then remembers what you know and what to repeat. The record stays in this browser on this computer.', actions: [['Close', panel.close, true]] }); return; }
    const list = names.slice(0, 12).map((name) => {
      const mine = topics.filter((item) => item.object.toLowerCase() === name.toLowerCase()), read = progress.data.objects[name.toLowerCase()]?.steps.filter((title) => !progress.topic(name, title)).length || 0;
      return `${name}: ${[mine.length && describeState(progress.summary(name, mine.map((item) => item.title))), read && `${read} read but not checked`].filter(Boolean).join(', ')}`;
    });
    const ready = due.filter((item) => item.kind !== 'part').map((item) => item.kind === 'doubt' ? { object: item.object, title: item.title, question: item.check && [item.check.question, item.check.right, ...item.check.wrong], why: item.why } : { object: item.object, title: item.title, ...(({ ask, why }) => ({ question: ask, why }))(questionFor(item.object, item.title) || {}) }).filter((item) => item.question).slice(0, 10);
    const next = all[0] && progress.nextObject(all[0].name);
    panel.show({
      kicker: 'MY LEARNING', title: due.length ? `${count(due.length, 'topic')} to repeat` : 'Nothing to repeat now', list,
      text: `${next ? `A good next one: ${next.name}. ${next.why} ` : ''}This record stays in this browser on this computer. Nothing is sent anywhere.`,
      actions: [...(ready.length ? [[`Repeat ${ready.length} now`, () => startIdeas(ready), true]] : []), ...(next ? [[`Open ${next.name}`, () => openObject(next.name), !ready.length]] : []), ['Delete my record', askDelete], ['Close', panel.close]],
    });
  }
  function askDelete() {
    panel.show({ kicker: 'MY LEARNING', title: 'Delete your learning record?', text: 'FORM will forget what you know and what to repeat. This cannot be undone.', actions: [['Keep it', openMine, true], ['Delete it', () => { progress.clear(); openMine(); }]] });
  }

  const side = document.querySelector('#sidebarGuideButton')?.cloneNode(true);
  if (side) {
    side.id = 'sidebarLearningButton';
    side.querySelector('svg').innerHTML = '<path d="M5 20V10M12 20V4M19 20v-7"/>';
    side.lastElementChild.textContent = 'My learning';
    side.disabled = false;
    side.addEventListener('click', openMine);
    document.querySelector('#sidebarGuideButton').after(side);
  }

  return {
    progress, step, start, openMine,
    /** Weak parts first, so a quiz of a big model asks what the student missed. */
    order: (parts) => [...parts].sort((a, b) => rank(object(), a.name) - rank(object(), b.name)),
    part: (name, right) => progress.answer(object(), name, 'part', right),
    stop() { run = null; },
  };
}
