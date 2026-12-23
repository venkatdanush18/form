// Personal lessons: one question for each idea, what to repeat and what to learn next.
// progress.js decides; this file asks and shows. Nothing leaves this browser.
import { Progress, choices } from './progress.js';
import { lessonNames } from './lessons.js';
import { HEART_QUESTIONS } from './heart-questions.js';
import { Coach } from './coach.js';
import { grouped, plain } from './names.js';
import { baseName, questionsFor, sure } from './questions.js';
import { firstSentences, useful } from '../upgrades/story.js';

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
export function installLearning(app, { level, setLevel, steps, openSaved = async () => false }, panel) {
  const progress = new Progress();
  const box = Object.assign(document.createElement('div'), { className: 'check-box', hidden: true });
  box.setAttribute('aria-live', 'polite');
  document.querySelector('#howNote').before(box);
  const object = () => app.info()?.name || '';
  let seenTimer = 0, run = null, coach = null, intro = false, open = null, looked = '';
  let facts = { of: '', about: {}, told: {} }; // article sentences for the parts of the open model

  /** Three answers to choose from. done(right) is called once. */
  function options(question, done) {
    const { ask, all } = choices(question), list = Object.assign(document.createElement('div'), { className: 'check-options' });
    const close = (right, picked) => { open = null; done(right, picked); };
    open = list;
    for (const item of all) {
      const node = button(item.text, () => {
        list.querySelectorAll('button').forEach((other, index) => { other.disabled = true; if (all[index].right) other.classList.add('is-right'); });
        if (!item.right) node.classList.add('is-wrong');
        close(item.right, item.text);
      });
      list.append(node);
    }
    /** "I don't know": the right answer is shown and nothing is marked wrong. */
    const reveal = () => { list.querySelectorAll('button').forEach((other, index) => { other.disabled = true; if (all[index].right) other.classList.add('is-right'); }); close(false, ''); };
    return { ask, list, reveal };
  }

  // ---- In the guide: check the step that is open
  function step(current) {
    clearTimeout(seenTimer);
    const all = steps() || [], question = current?.question || questionsFor(all, all.findIndex((item) => item.title === current?.title), { names })[0]?.ask;
    box.hidden = !question || !object();
    if (!current || !object()) return;
    // A step that was only skipped past has not been read.
    if (question || current.school) seenTimer = setTimeout(() => progress.seen(object(), current.title), 4000);
    if (box.hidden) return;
    const state = progress.state(object(), current.title);
    const label = { known: 'You know this one. Check again', weak: 'You missed this last time. Try again', due: 'Time to repeat this one' }[state] || 'Check yourself';
    box.replaceChildren(button(label, () => {
      app.stopSpeaking();
      const { ask, list } = options(question.slice(0, 4), (right) => {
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

  // ---- A session that follows the student: coach.js chooses, this shows it
  const byId = (id) => app.components.find((part) => part.id === id);
  const names = (step) => (step.parts || []).map(byId).filter(Boolean).map((part) => part.name);

  /** What can be learned here: the steps of a checked lesson, or for any other object its certain parts. */
  function topics() {
    const lesson = steps() || [];
    if (lesson.some(sure)) return lesson;
    const groups = new Map();
    for (const { name, ids, guess } of grouped(app.components.filter((part) => !part.userHidden)).values()) {
      if (guess) continue;
      const short = baseName(name), key = plain(short), group = groups.get(key) || { title: short.charAt(0).toUpperCase() + short.slice(1), part: true, parts: [], facts: facts.about[key] || [], told: facts.told[key] || 0, text: '' };
      group.parts.push(...ids);
      group.text ||= firstSentences(ids.map(byId).map(useful).find(Boolean) || '', 220);
      groups.set(key, group);
    }
    // A part nobody says anything about teaches nothing. What the articles talk about most matters most.
    for (const group of groups.values()) group.bare = !group.text && !group.facts.length;
    return [...groups.values()].sort((one, two) => Number(one.bare) - Number(two.bare) || two.told - one.told || Number(!!two.text) - Number(!!one.text)).slice(0, 12);
  }
  const modelKey = () => `${object()}|${app.components.length}|${app.components[0]?.id}`;
  /** A lesson by the local AI is read, never tested. These are its steps that this student has not read. */
  const reading = () => { const read = progress.data.objects[object().toLowerCase()]?.steps || []; return (steps() || []).filter((step) => step.school && !sure(step) && !read.includes(step.title)); };
  /** Asks once for each model. Without an answer the parts can still be learned by name. */
  async function readFacts(ready) {
    const name = object(), model = modelKey();
    if (!name || facts.of === model || (steps() || []).some(sure)) return;
    const mine = facts = { of: model, about: {}, told: {} };
    try {
      const parts = [...new Set([...grouped(app.components).values()].filter((group) => !group.guess).map((group) => baseName(group.name).slice(0, 90)))].filter((part) => part.length > 1).slice(0, 500);
      const response = await fetch('/api/facts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.slice(0, 90), parts }) });
      if (!response.ok) return;
      const data = await response.json();
      for (const [part, list] of Object.entries(data.facts)) mine.about[plain(part)] = list;
      for (const [part, times] of Object.entries(data.told)) mine.told[plain(part)] = times;
      if (mine === facts && modelKey() === model) ready();
    } catch { /* offline */ }
  }
  const newCoach = () => new Coach({ object: object(), steps: topics(), progress, level: level(), names });

  /** First how the whole thing works, then questions about its parts. */
  function startSession() {
    intro = false;
    coach = newCoach();
    const list = reading();
    if (list.length) readStep(list, 0, level()); else move();
  }
  function readStep(list, index, words) {
    const step = list[index], last = index + 1 >= list.length, extra = document.createElement('div'), levels = ['simple', 'school', 'expert'], place = levels.indexOf(words), text = step[words] || step.text;
    const go = (run) => () => { app.stopSpeaking(); progress.seen(object(), step.title); run(); };
    if (step.source) extra.append(line('Written by the local AI. The closest sentence FORM found:'), line(`“${step.source.quote}”`, 'learn-fact'), from(step.source));
    else extra.append(line('Not sure: the local AI wrote this, and FORM found no matching sentence in the articles it read.'));
    const other = (to, label) => (levels[to] && step[levels[to]] && step[levels[to]] !== text ? [[label, () => { app.stopSpeaking(); readStep(list, index, levels[to]); }]] : []);
    const questions = coach.queue.length > 0;
    panel.point(step.parts || []);
    panel.show({ kicker: 'HOW IT WORKS', count: `${index + 1} / ${list.length}`, progress: (index + 1) / list.length, title: step.title, text, extra, actions: [
      [!last ? 'Next' : questions ? 'Go to the questions' : 'Finish', go(() => { if (last) move(); else readStep(list, index + 1, words); }), true],
      ...other(place - 1, 'Simpler'), ...other(place + 1, 'More detail'), ['Listen', () => app.speak(text)],
      ...(!last && questions ? [['Skip to the questions', () => move()]] : []),
    ] });
  }
  function move() {
    app.stopSpeaking();
    const now = coach.next();
    if (!now) finishSession(); else if (now.kind === 'teach') explain(); else askNow();
  }
  const at = () => ({ count: `${Math.min(coach.done + (coach.results.has(coach.now.step.title) ? 0 : 1), coach.total)} / ${coach.total}`, progress: coach.done / coach.total });
  const line = (text, className = 'learn-why') => Object.assign(document.createElement('p'), { textContent: text, className });
  const from = (fact) => { const small = Object.assign(document.createElement('small'), { className: 'learn-source' }); small.append('From ', Object.assign(document.createElement('a'), { href: fact.url, textContent: fact.title, target: '_blank', rel: 'noreferrer' })); return small; };

  function explain() {
    const { step, why, level: words } = coach.now, fact = step.facts?.[0], text = step[words] || step.text || '';
    const extra = document.createElement('div'), levels = ['simple', 'school', 'expert'], place = levels.indexOf(words);
    extra.append(...(why ? [line(why)] : []), ...(fact ? [line(`“${fact.text}”`, 'learn-fact'), from(fact)] : []));
    panel.point(step.parts || []);
    const other = (to, label) => (levels[to] && step[levels[to]] && step[levels[to]] !== text ? [[label, () => { app.stopSpeaking(); coach.setLevel(levels[to]); explain(); }]] : []);
    panel.show({ kicker: 'LEARN', ...at(), title: step.title, text, extra, actions: [['Ask me', () => { app.stopSpeaking(); coach.read(); askNow(); }, true], ...other(place - 1, 'Simpler'), ...other(place + 1, 'More detail'), ['Listen', () => app.speak([text, fact?.text].filter(Boolean).join(' '))]] });
  }

  function askNow() {
    const { step, why, kind } = coach.now, question = coach.question(), extra = document.createElement('div');
    const { ask, list, reveal } = options(question.ask, (right, picked) => {
      const result = coach.answer(picked), said = [right ? 'Right.' : picked ? 'Not quite.' : 'That is fine. Now you know.'];
      if (!right) said.push(`The answer is: ${result.answer}.`);
      if (result.mixed) { const about = firstSentences(result.mixed.simple || result.mixed.text || result.mixed.facts?.[0]?.text || '', 170); if (about && about.length < 190) said.push(`You chose “${picked}”, which is different: ${about}`); }
      if (result.changed && (step.simple || result.changed === 'harder')) said.push(result.changed === 'easier' ? 'FORM will use simpler words now.' : 'You are doing well, so FORM will go deeper now.');
      panel.point(step.parts || []);
      panel.say(said.join(' '), [button(coach.queue.length ? 'Next' : 'See result', move, true)]);
      if (question.fact) list.after(from(question.fact));
    });
    panel.point(question.kind === 'look' ? step.parts : []);
    extra.append(...(why && kind === 'ask' && coach.now.item.teach === false ? [line(why)] : []), list);
    panel.show({ kicker: 'QUESTION', ...at(), title: ask, text: '', extra, actions: [['I don’t know', reveal]] });
  }

  function finishSession() {
    const { known, back, left } = coach.summary(), next = progress.nextObject(object());
    coach = null;
    panel.point([]);
    if (!known.length && !back.length) { panel.show({ kicker: 'RESULT', title: 'You have read how it works', text: `FORM has no safe questions to ask here now.${next ? ` A good next one: ${next.name}. ${next.why}` : ''}`, actions: [...(next ? [[`Open ${next.name}`, () => openObject(next.name), true]] : []), ['My learning', openMine], ['Close', panel.close]] }); return; }
    const more = back.length || left;
    panel.show({
      kicker: 'RESULT', count: `${known.length} / ${known.length + back.length}`, progress: known.length / Math.max(1, known.length + back.length),
      title: back.length ? `${count(known.length, 'idea')} right, ${back.length} to practise` : `All ${known.length} right`,
      text: back.length ? 'These come first next time:' : left ? `${count(left, 'idea')} left in this object. FORM will ask you today’s ones again tomorrow.` : `You have been through everything here. FORM will ask you again tomorrow, so that you remember it.${next ? ` A good next one: ${next.name}. ${next.why}` : ''}`,
      list: back,
      actions: [...(more ? [[back.length ? 'Practise these now' : 'Keep going', startSession, true]] : next ? [[`Open ${next.name}`, () => openObject(next.name), true]] : []), ['My learning', openMine], ['Close', panel.close]],
    });
  }

  // ---- In the lesson panel: questions one after another
  const ideas = () => (steps() || []).filter((item) => item.question);
  /** items: [{ object, title, question, why }] */
  function startIdeas(items, after) {
    intro = false;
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

  /** What to say and offer when the lesson panel opens on a model. */
  function start(partsActions) {
    intro = true;
    const again = () => { if (intro) { const now = start(partsActions); if (now) panel.show(now); } };
    readFacts(again);
    if (looked !== modelKey()) { looked = modelKey(); openSaved().then((found) => { if (found) again(); }); }
    const all = ideas(), name = object(), plan = newCoach(), unread = reading();
    if (!plan.ready && !unread.length) return null;
    const titles = [...plan.asks.keys()], next = progress.next(name, titles), first = plan.queue[0], begun = titles.some((title) => progress.state(name, title) !== 'new');
    const items = [...all].sort((a, b) => rank(name, a.title) - rank(name, b.title)).map((item) => ({ object: name, title: item.title, question: item.question, why: item.simple }));
    return {
      kicker: 'LESSON', title: `Learn the ${name.toLowerCase()}`,
      text: unread.length ? `First how it works, in ${count(unread.length, 'step')}.${plan.queue.length ? ` Then questions about ${count(plan.queue.length, 'part')}.` : ''}` : `${count(titles.length, 'idea')}: ${describeState(progress.summary(name, titles))}. ${first ? `First: ${first.step.title}.${first.why ? ` ${first.why}` : ''}` : `You know all of this for now.${next?.kind === 'object' ? ` ${next.why}` : ''}`}`,
      actions: [...(first || unread.length ? [[begun ? 'Carry on learning' : 'Start learning', startSession, true]] : next?.kind === 'object' ? [[`Open ${next.name}`, () => openObject(next.name), true]] : []), ...(items.length ? [[`Answer ${count(items.length, 'question')}`, () => startIdeas(items)]] : []), ...partsActions, ['My learning', openMine]],
    };
  }
  const rank = (name, title) => ['weak', 'due', 'new', 'learning', 'known'].indexOf(progress.state(name, title));

  function openMine() {
    intro = false;
    panel.open();
    const due = progress.repeat(), all = progress.objects(), topics = Object.values(progress.data.topics);
    const names = [...new Map([...all.map((item) => item.name), ...topics.map((item) => item.object)].map((name) => [name.toLowerCase(), name])).values()];
    if (!names.length) { panel.show({ kicker: 'MY LEARNING', title: 'Nothing here yet', text: 'Open a model, press How it works, and answer Check yourself. FORM then remembers what you know and what to repeat. The record stays in this browser on this computer.', actions: [['Close', panel.close, true]] }); return; }
    const list = names.slice(0, 12).map((name) => {
      const mine = topics.filter((item) => item.object.toLowerCase() === name.toLowerCase()), read = progress.data.objects[name.toLowerCase()]?.steps.filter((title) => !progress.topic(name, title)).length || 0;
      return `${name}: ${[mine.length && describeState(progress.summary(name, mine.map((item) => item.title))), read && `${read} read but not checked`].filter(Boolean).join(', ')}`;
    });
    const ready = due.filter((item) => item.kind !== 'part').map((item) => item.kind === 'doubt' || (item.check && !questionFor(item.object, item.title)) ? { object: item.object, title: item.title, question: item.check && [item.check.question, item.check.right, ...item.check.wrong], why: item.why } : { object: item.object, title: item.title, ...(({ ask, why }) => ({ question: ask, why }))(questionFor(item.object, item.title) || {}) }).filter((item) => item.question).slice(0, 10);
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
    stop() { run = null; coach = null; intro = false; open = null; },
    leave() { intro = false; },
    /** True while a question waits for its answer, so that names on the model do not give it away. */
    asking: () => !!open?.isConnected && open.checkVisibility(),
  };
}
