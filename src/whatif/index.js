/** "What if?": change something or break it, guess first, then see what happens and put it back. */
import * as THREE from 'three';
import { isGuess, isUnknown } from '../teacher/names.js';
import { guessFor, ruleFor, shown } from './rules.js';

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
const WAYS = [['missing', 'Take it away'], ['jam', 'Jam it'], ['worn', 'Wear it out'], ['bigger', 'Make it bigger'], ['smaller', 'Make it smaller']];
const SAY = { stops: 'It stops working', better: 'It works better', worse: 'It works, but not as well', same: 'It makes little difference' };
const SCALE = { bigger: 1.4, smaller: 0.7 };

export function installWhatIf(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/whatif/whatif.css' }));
  const open = element('button', { type: 'button', className: 'control-button what-button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"/></svg><span>What if?</span>', title: 'Change something or break it, and see what happens', hidden: true });
  const body = element('div', { className: 'what-body' });
  body.setAttribute('aria-live', 'polite');
  const close = element('button', { type: 'button', className: 'doubt-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close');
  const board = element('section', { className: 'doubt-board what-board', hidden: true }, element('header', {}, element('strong', { textContent: 'What if…?' }), close), body);
  board.setAttribute('aria-label', 'What if?');
  (document.querySelector('.look-extras') || app.stage).prepend(open);
  app.stage.append(board);

  let undo = null, asking = null, pace = 1;
  const button = (textContent, onclick, className = '') => element('button', { type: 'button', textContent, onclick, className });
  const small = (textContent, className = '') => element('small', { textContent, className });
  const parts = () => app.components.filter((part) => !isUnknown(part) && !isGuess(part) && !part.userHidden);

  function restore() { asking?.abort(); asking = null; pace = 1; undo?.(); undo = null; }
  function hide() { restore(); board.hidden = true; open.classList.remove('active'); app.closed(); }
  function show() { board.hidden = false; open.classList.add('active'); app.opened(); menu(); }

  function menu() {
    restore();
    const rule = ruleFor(app.info().name), list = parts(), rows = [];
    if (rule) rows.push(element('p', { textContent: 'Change a number' }), element('div', { className: 'what-row' }, button(rule.change, () => number(rule), 'is-main')), small('Worked out with a formula.'));
    if (list.length) {
      const pick = element('select');
      pick.setAttribute('aria-label', 'Part');
      const names = [...new Map(list.map((part) => [part.name, part])).values()];
      pick.append(...names.map((part) => element('option', { value: part.id, textContent: part.name })));
      const chosen = app.selectedPart();
      if (chosen && names.some((part) => part.name === chosen.name)) pick.value = names.find((part) => part.name === chosen.name).id;
      const chips = element('div', { className: 'what-row' });
      const fill = () => {
        const part = list.find((item) => item.id === pick.value), moves = app.moving().includes(part.id);
        chips.replaceChildren(...WAYS.filter(([way]) => way !== 'jam' || moves).map(([way, label]) => button(label, () => change(part, way, label))));
        app.point([part.id]);
      };
      pick.addEventListener('change', fill);
      rows.push(element('p', { textContent: rule ? 'Or change one part' : 'Change one part' }), pick, chips, small('Estimated by the AI on this computer.'));
      fill();
    } else rows.push(small('FORM is not sure what the parts of this model are called, so it cannot say what happens when one breaks. Tap a part and name it, then come back.', 'is-unsure'));
    body.replaceChildren(...rows);
  }

  /** Three or four answers. Nothing is shown before one is picked. */
  function guess(question, options, picked) {
    const list = element('div', { className: 'what-options' });
    for (const text of options) list.append(button(text, () => { for (const other of list.children) other.disabled = true; picked(text, list); }));
    body.replaceChildren(element('p', { className: 'what-ask', textContent: question }), element('p', { textContent: 'What do you think will happen?' }), list);
  }
  const mark = (list, text, right) => { for (const option of list.children) option.classList.add(...(option.textContent === right ? ['is-right'] : option.textContent === text ? ['is-wrong'] : ['is-rest'])); };
  const back = () => element('div', { className: 'what-row' }, button('Put it back', menu, 'is-main'));

  function number(rule) {
    const { question, right, options } = guessFor(rule), name = app.info().name;
    guess(question, options, (text, list) => {
      mark(list, text, right);
      const table = element('table'), unit = rule.unit ? ` ${rule.unit}` : '';
      const slider = element('input', { type: 'range', min: rule.min, max: rule.max, step: rule.step, value: rule.to });
      slider.setAttribute('aria-label', rule.change);
      const said = element('strong');
      const draw = () => {
        const value = Number(slider.value), before = rule.out(rule.from, name), after = rule.out(value, name);
        said.textContent = `${rule.change}: ${shown(value)}${unit}`;
        const row = (kind, cells) => element('tr', {}, ...cells.map((cell) => element(kind, { textContent: cell })));
        table.replaceChildren(row('th', ['', 'Before', 'Now']), row('td', [rule.change, `${shown(rule.from)}${unit}`, `${shown(value)}${unit}`]), ...before.map(([label, was, kind], i) => row('td', [label, `${shown(was)} ${kind}`, `${shown(after[i][1])} ${kind}`])));
        pace = rule.pace ? Math.max(0.2, Math.min(3, rule.pace(value))) : 1;
      };
      slider.addEventListener('input', draw);
      draw();
      if (rule.pace && app.moving().length) app.run(true);
      const note = typeof rule.note === 'function' ? rule.note(name) : rule.note;
      body.append(element('p', { textContent: `${text === right ? 'Right.' : `Not quite. The answer is: ${right.toLowerCase()}.`} ${rule.law}` }), said, slider, table,
        element('small', {}, `Worked out with a formula. ${note} `, element('a', { href: rule.source.url, target: '_blank', rel: 'noreferrer', textContent: `Read more: ${rule.source.title}` })), back());
      list.nextElementSibling.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  function change(part, way, label) {
    const mine = asking = new AbortController(), object = app.info().name, options = [WAYS.findIndex(([key]) => key === way) > 2 ? 'better' : 'stops', 'worse', 'same'];
    const moving = [...new Set(parts().filter((item) => app.moving().includes(item.id)).map((item) => item.name.slice(0, 90)))].slice(0, 40);
    // The answer is written while the student thinks.
    const answer = fetch('/api/what-if', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: mine.signal, body: JSON.stringify({ name: object.replace(/\s+sample$/i, '').slice(0, 90), part: part.name.slice(0, 90), change: way, moving }) })
      .then(async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not work this out.'); return data; });
    answer.catch(() => {});
    guess(`${label}: ${part.name.toLowerCase()}`, options.map((key) => SAY[key]), async (text, list) => {
      const wait = small('Working it out on this computer. This can take up to a minute.');
      body.append(wait);
      apply(part, way);
      try {
        const data = await answer;
        if (mine.signal.aborted) return;
        wait.remove();
        mark(list, text, SAY[data.outcome]);
        const held = new Set(data.stopped), ids = parts().filter((item) => held.has(item.name)).map((item) => item.id);
        if (data.outcome === 'stops') app.run(false); else if (app.moving().length) { app.hold([...(way === 'jam' ? [part.id] : []), ...ids]); app.run(true); }
        const source = data.source ? element('small', {}, 'Closest sentence FORM found, in ', element('a', { href: data.source.url, target: '_blank', rel: 'noreferrer', textContent: data.source.title }), `: “${data.source.quote}”`) : small('FORM found no sentence that backs this up, so check it with a teacher or a book.', 'is-unsure');
        body.append(element('p', { textContent: `${text === SAY[data.outcome] ? 'FORM thinks so too.' : `FORM thinks: ${SAY[data.outcome].toLowerCase()}.`} ${data.effect}` }), data.fix ? element('p', {}, element('strong', { textContent: SCALE[way] ? 'What else must change: ' : 'How to fix it: ' }), data.fix) : null, small('This is an estimate by the AI on this computer, not a test or a measurement.'), source, back());
        list.nextElementSibling?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch (error) {
        if (error.name === 'AbortError') return;
        wait.replaceWith(small(error.message, 'is-unsure'), back());
      }
    });
  }

  /** Shows the change on the model. Everything is put back by undo(). */
  function apply(part, way) {
    const group = app.geometryById.get(part.id), home = part.home?.clone(), scale = group.scale.clone();
    undo = () => { group.visible = true; group.scale.copy(scale); if (home) part.home.copy(home); else if (SCALE[way]) group.position.copy(place); app.hold([]); app.point([]); };
    const place = group.position.clone();
    if (way === 'missing') { group.visible = false; app.point([]); return; }
    if (SCALE[way]) {
      group.updateWorldMatrix(true, true);
      const middle = group.parent.worldToLocal(new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3()));
      const moved = middle.clone().add(place.clone().sub(middle).multiplyScalar(SCALE[way]));
      group.scale.multiplyScalar(SCALE[way]);
      if (home) part.home.add(moved.sub(place)); else group.position.copy(moved);
      app.point([part.id]);
    } else app.point([part.id], { tint: 0xd8321e });
  }

  open.addEventListener('click', () => (board.hidden ? show() : hide()));
  close.addEventListener('click', hide);
  board.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Escape') hide(); });
  return {
    pace: () => pace, hide: () => { if (!board.hidden) hide(); },
    model(ready) { asking?.abort(); undo = null; pace = 1; board.hidden = true; open.classList.remove('active'); open.hidden = !ready; },
  };
}
