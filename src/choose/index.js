/** Suggestions while typing, and pictures of the matching models so a person can tap the right one. */
import { waitText } from './text.js';

const WAIT = 8; // seconds before a match that FORM is sure of opens by itself
const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

export function installChooser({ input, panel, submit }) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/src/choose/choose.css' }));

  // ---- Suggestions from the library on this computer
  let lists = 0;
  /** Suggest names while a person types in this box. slot: where the list goes, or nothing to put it under the box. */
  function suggest(input, submit, slot = null) {
  const number = lists += 1;
  const list = element('div', { className: 'name-suggestions', id: `nameSuggestions${number}`, role: 'listbox', hidden: true });
  list.setAttribute('aria-label', 'Suggested names');
  if (slot) slot.append(list); else input.after(list);
  for (const [key, value] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', list.id], ['aria-expanded', 'false']]) input.setAttribute(key, value);
  input.autocomplete = 'off';
  let timer, asked = 0, at = -1;
  function close() { asked += 1; clearTimeout(timer); at = -1; list.hidden = true; list.replaceChildren(); input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
  function take(name) { input.value = name; close(); input.focus(); }
  function mark(next) {
    const all = [...list.children];
    at = (next + all.length) % all.length;
    all.forEach((node, index) => node.setAttribute('aria-selected', String(index === at)));
    input.setAttribute('aria-activedescendant', all[at].id);
  }
  input.addEventListener('input', (event) => {
    clearTimeout(timer);
    if (!event.isTrusted) return close();
    timer = setTimeout(async () => {
      const mine = ++asked, text = input.value.trim();
      if (text.length < 3) return close();
      const found = await fetch(`/api/suggest?q=${encodeURIComponent(text)}`).then((response) => (response.ok ? response.json() : [])).catch(() => []);
      if (mine !== asked || document.activeElement !== input) return;
      const names = found.filter((item) => item.name.toLowerCase() !== text.toLowerCase());
      if (!names.length) return close();
      at = -1;
      list.replaceChildren(...names.map((item, index) => {
        const option = element('button', { type: 'button', id: `nameSuggestion${number}-${index}`, tabIndex: -1 }, element('span', { textContent: item.name }), element('small', { textContent: `${item.count} ${item.count === 1 ? 'model' : 'models'}` }));
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.addEventListener('pointerdown', (press) => press.preventDefault());
        option.addEventListener('click', () => take(item.name));
        return option;
      }));
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }, 180);
  });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (list.hidden) { if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.isComposing) { event.preventDefault(); submit(); } return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); mark(at + (event.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1)); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) { event.preventDefault(); if (at >= 0) take(list.children[at].querySelector('span').textContent); else { close(); submit(); } }
  });
  }
  suggest(input, submit);

  // ---- Pictures of the matches
  const board = element('div', { className: 'model-choices', hidden: true });
  (document.querySelector('#formPicker') || panel).append(board);
  const post = (body) => fetch('/api/model-choice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const remember = (name, picked = '', wrong = '') => post({ name, picked, wrong });

  async function search(name, description, { progress, started }) {
    const payload = new FormData();
    for (const [key, value] of Object.entries({ name, description, style: 'find' })) payload.append(key, value);
    const read = async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The search could not start.'); return data; };
    let job = await read(await fetch('/api/assembly', { method: 'POST', body: payload })), missed = 0;
    started(job.id);
    while (job.state === 'queued' || job.state === 'running') {
      progress(job);
      await new Promise((resolve) => setTimeout(resolve, 600));
      try { job = await read(await fetch(`/api/assembly/${job.id}`, { cache: 'no-store' })); missed = 0; } catch (error) { if ((missed += 1) > 20) throw error; }
    }
    if (job.state !== 'done') throw new Error(job.error || 'The search did not finish.');
    return job.result;
  }

  /** Resolves with { pick }, { style: 'schematic' }, {} to let FORM decide, or { cancelled }. */
  async function choose(name, description, hooks) {
    const result = await search(name, description, hooks);
    if (result.process) return { process: true };
    if (result.skip) return result.pick ? { pick: result.pick } : {};
    if (!result.options.length) {
      if (!result.place || result.kit) return { style: 'schematic' }; // FORM creates it, from a kit or as a parts diagram
      return { cancelled: true, message: `FORM found no free 3D model of ${name}, so it did not build a wrong one.` };
    }
    return new Promise((resolve) => {
      let clock, left = WAIT;
      const finish = (answer) => { clearInterval(clock); board.hidden = true; board.replaceChildren(); panel.classList.remove('is-choosing'); resolve(answer); };
      const text = waitText(name, result);
      const wait = element('p', { className: 'model-choices-wait' });
      const cards = result.options.map((item, index) => {
        const card = element('button', { type: 'button', className: 'model-choice' },
          item.picture ? element('img', { src: item.picture, alt: '' }) : element('span', { className: 'model-choice-blank', textContent: 'No picture' }),
          element('strong', { textContent: item.name }), element('small', { textContent: item.wrong ? 'You said this was wrong' : result.similar_only ? 'Similar only' : index === 0 ? 'Best match' : `by ${item.author}` }));
        card.addEventListener('click', () => { remember(name, item.uid); finish({ pick: item.uid }); });
        return card;
      });
      const none = element('button', { type: 'button', className: 'local-fallback-button', textContent: result.kit ? 'None of these. Let FORM create it' : result.place && !result.own_layout ? 'None of these' : 'None of these. Draw a parts diagram' });
      none.addEventListener('click', () => finish(result.place && !result.own_layout && !result.kit ? { cancelled: true } : { style: 'schematic' }));
      board.replaceChildren(element('h3', { textContent: text.title }), element('p', { textContent: text.about }), element('div', { className: 'model-choice-grid' }, ...cards), wait, none);
      board.hidden = false;
      panel.classList.add('is-choosing');
      cards[0].focus({ preventScroll: true });
      if (!result.sure || result.options.some((item) => item.wrong)) return; // after "Wrong object" the person decides
      const tick = () => { if (left <= 0) return finish({ pick: result.options[0].uid }); wait.textContent = `FORM opens the best match in ${left} ${left === 1 ? 'second' : 'seconds'}.`; left -= 1; };
      tick();
      clock = setInterval(tick, 1000);
      // Someone who is looking around needs more time.
      const hold = () => { clearInterval(clock); wait.textContent = 'Tap the right one.'; };
      board.addEventListener('pointermove', hold, { once: true });
      board.addEventListener('keydown', hold, { once: true });
    });
  }
  return { choose, remember, suggest };
}
