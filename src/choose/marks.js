/** How far a model can be trusted, the "Wrong object?" button, and naming a part yourself. */
import { isGuess, isUnknown } from '../teacher/names.js';
import { trustOf } from './trust.js';

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

export function installMarks({ info, wrong, toast, renamed }) {
  // ---- Above the model
  const mark = element('span', { className: 'trust-mark', hidden: true });
  const button = element('button', { type: 'button', className: 'wrong-object', textContent: 'Wrong object?', title: 'FORM remembers that this one is wrong and shows the others', hidden: true });
  button.addEventListener('click', wrong);
  const slots = [document.querySelector('#formTrust'), document.querySelector('#formWrongObject')];
  if (slots[0] && slots[1]) { slots[0].append(mark); if (!slots[1].children.length) slots[1].append(button); } else document.querySelector('.scene-heading').append(element('div', { className: 'trust-row' }, mark, button));

  function model(ready) {
    const trust = ready ? trustOf(info()) : null;
    mark.hidden = !trust;
    button.hidden = !trust || info().assembly.kind !== 'artist-model';
    if (!trust) return;
    mark.textContent = trust.label;
    mark.title = trust.why;
    mark.dataset.trust = trust.key;
  }

  // ---- In the part panel
  let current = null;
  const input = element('input', { type: 'text', maxLength: 48, placeholder: 'What is this part?' });
  input.setAttribute('aria-label', 'Name of this part');
  const form = element('form', { className: 'name-part-form', hidden: true }, input, element('button', { type: 'submit', textContent: 'Save' }));
  const open = element('button', { type: 'button', className: 'name-part-button' });
  const box = element('div', { className: 'name-part' }, open, form);
  const slot = document.querySelector('#formNamePart');
  if (slot) slot.append(box); else document.querySelector('#partDescription').after(box);
  open.addEventListener('click', () => { form.hidden = false; open.hidden = true; input.value = isUnknown(current) ? '' : current.name; input.focus(); input.select(); });
  input.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Escape') { form.hidden = true; open.hidden = false; open.focus(); } });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = input.value.replace(/[<>“”]/g, '').replace(/\s+/g, ' ').trim(), about = info(), target = current;
    if (!name || !target) return;
    try {
      const response = await fetch('/api/part-name', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: about.assembly.uid || about.assetId || about.assembly.job, part: target.sourceId, name }) });
      if (!response.ok) throw new Error();
    } catch { return toast('The name could not be saved. Check that FORM is running.', true); }
    target.name = name;
    target.description = `You named this part “${name}”.`;
    renamed(target);
    toast(`Saved. FORM now calls this part “${name}”, also in lessons.`);
  });
  function part(next) {
    current = next;
    const kind = info()?.assembly?.kind;
    box.hidden = !next?.sourceId || !['artist-model', 'cad-assembly'].includes(kind);
    form.hidden = true;
    open.hidden = false;
    open.textContent = isUnknown(next) ? 'Name this part' : isGuess(next) ? 'Is this name right? Change it' : 'Change the name';
  }
  return { model, part };
}
