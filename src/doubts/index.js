/** "I have a doubt": ask about the model, a part or the open step, hear it another way, and be asked again later. */
import { isGuess, isUnknown } from '../teacher/names.js';

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
const WAYS = [['simpler', 'Simpler'], ['example', 'Everyday example'], ['steps', 'Step by step']];

export function installDoubts(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/doubts/doubts.css' }));
  const open = element('button', { type: 'button', className: 'doubt-button control-button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"/></svg><span>Ask a doubt</span>', title: 'Ask anything about this object', hidden: true });
  const input = element('input', { type: 'text', maxLength: 400, placeholder: 'Why does it…?' });
  input.setAttribute('aria-label', 'Your doubt');
  const send = element('button', { type: 'submit', textContent: 'Ask' });
  const form = element('form', { className: 'doubt-form' }, input, send);
  const about = element('small', { className: 'doubt-about' });
  const talk = element('div', { className: 'doubt-talk' });
  talk.setAttribute('aria-live', 'polite');
  const close = element('button', { type: 'button', className: 'doubt-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close');
  const board = element('section', { className: 'doubt-board', hidden: true }, element('header', {}, element('strong', { textContent: 'Ask your doubt' }), close), talk, about, form);
  board.setAttribute('aria-label', 'Ask your doubt');
  const slot = document.querySelector('.look-extras');
  if (slot) slot.prepend(open); else app.stage.append(open);
  app.stage.append(board);
  open.classList.toggle('is-floating', !slot);

  let asking = null; // cancels the answer being written
  let focus = {}; // the part and the step the doubt is about

  function look() {
    const part = app.selectedPart(), step = app.step();
    focus = { part: part && !isUnknown(part) ? part.name.replace(/ \d+$/, '') : '', step: step ? `${step.title}: ${step.text}`.slice(0, 500) : '' };
    about.textContent = focus.part ? `About the ${focus.part.toLowerCase()}` : step ? `About “${step.title}”` : `About the ${app.info().name.toLowerCase()}`;
  }
  function show() { look(); board.hidden = false; open.classList.add('active'); app.opened(); app.pauseLesson(); input.focus({ preventScroll: true }); }
  function hide() { asking?.abort(); asking = null; board.hidden = true; open.classList.remove('active'); app.point([]); app.closed(); }

  async function ask(question, way = 'plain', before = '', from = focus) {
    asking?.abort();
    const mine = asking = new AbortController(), object = app.info().name;
    const answer = element('div', { className: 'doubt-answer is-waiting', textContent: 'Thinking. This runs on your computer, so it can take up to a minute.' });
    if (way === 'plain') talk.append(element('p', { className: 'doubt-question', textContent: question }));
    talk.append(answer);
    answer.scrollIntoView({ block: 'nearest' });
    send.disabled = true;
    const certain = app.components.filter((part) => !isUnknown(part) && !isGuess(part));
    try {
      const response = await fetch('/api/doubt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: mine.signal,
        body: JSON.stringify({ name: object.slice(0, 90), question, way, before: before.slice(0, 1500), ...from, parts: [...new Set(certain.map((part) => part.name.slice(0, 90)))].slice(0, 60) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not answer this. Ask it in another way.');
      if (mine !== asking || app.info()?.name !== object) return;
      reply(answer, question, data, from, object);
      app.point(certain.filter((part) => data.parts.includes(part.name)).map((part) => part.id));
    } catch (error) {
      if (error.name === 'AbortError') { answer.remove(); return; }
      answer.className = 'doubt-answer is-error';
      answer.replaceChildren(error.message, element('button', { type: 'button', textContent: 'Try again', onclick: () => { answer.remove(); ask(question, way, before, from); } }));
    } finally { if (mine === asking) { asking = null; send.disabled = false; } }
  }

  function reply(answer, question, data, from, object) {
    answer.className = 'doubt-answer';
    const source = element('small', { className: data.sure ? '' : 'is-unsure' });
    if (data.source) source.append(data.sure ? 'Closest sentence FORM found, in ' : 'FORM is not fully sure. Closest sentence, in ', element('a', { href: data.source.url, target: '_blank', rel: 'noreferrer', textContent: data.source.title }), `: “${data.source.quote}”`);
    else source.textContent = 'FORM is not sure. It found no sentence that backs this up, so check it with a teacher or a book.';
    const more = element('div', { className: 'doubt-ways' });
    more.append(
      element('button', { type: 'button', className: 'is-main', textContent: 'I understand now', onclick: () => understood(more, question, data, object) }),
      element('button', { type: 'button', textContent: 'Listen', onclick: () => app.speak(data.answer) }),
      ...WAYS.filter(([way]) => way !== data.way).map(([way, label]) => element('button', { type: 'button', textContent: label, onclick: () => { more.remove(); ask(question, way, data.answer, from); } })),
    );
    answer.replaceChildren(...data.answer.split('\n').filter((line) => line.trim()).map((line) => element('p', { textContent: line.trim() })), source, more);
    answer.scrollIntoView({ block: 'nearest' });
  }

  /** Ask one question back, and keep the doubt so that it returns in My learning. */
  function understood(more, question, data, object) {
    if (!data.check || !data.sure) { more.replaceChildren(element('small', { textContent: 'Good. FORM was not sure enough of this answer to test you on it.' })); return; }
    app.remember(object, question, data.check, data.answer);
    const said = element('small');
    const list = element('div', { className: 'check-options' });
    for (const [, text, right] of [[0, data.check.right, true], ...data.check.wrong.map((text) => [0, text, false])].map((item) => [Math.random(), item[1], item[2]]).sort((a, b) => a[0] - b[0])) {
      const option = element('button', { type: 'button', textContent: text });
      option.dataset.right = right;
      option.addEventListener('click', () => {
        for (const other of list.children) { other.disabled = true; if (other.dataset.right === 'true') other.classList.add('is-right'); }
        if (!right) option.classList.add('is-wrong');
        app.answered(object, question, right);
        said.textContent = right ? 'Right. FORM will ask you once more later, so that you remember it.' : 'Not quite. The right answer is marked, and FORM will ask you again soon.';
      });
      list.append(option);
    }
    more.className = 'doubt-check';
    more.replaceChildren(element('p', { textContent: data.check.question }), list, said);
    more.scrollIntoView({ block: 'nearest' });
  }

  open.addEventListener('click', () => (board.hidden ? show() : hide()));
  close.addEventListener('click', hide);
  form.addEventListener('submit', (event) => { event.preventDefault(); const question = input.value.trim(); if (question.length < 2 || send.disabled) return; look(); input.value = ''; ask(question); });
  board.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Escape') hide(); });
  return {
    show, hide: () => { if (!board.hidden) hide(); },
    model(ready) { asking?.abort(); asking = null; send.disabled = false; talk.replaceChildren(); board.hidden = true; open.classList.remove('active'); open.hidden = !ready; },
    refresh() { if (!board.hidden && !asking) look(); },
  };
}
