/** Building an object from a description: at most three questions, a list of what was built, and changes in plain words. */
const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
const button = (textContent, onclick, className = '') => element('button', { type: 'button', textContent, onclick, className });
const IDEAS = ['make it bigger', 'paint it gold', 'add two lights'];

async function ask(fields, signal) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) form.append(key, item && typeof item === 'object' && !(item instanceof Blob) ? JSON.stringify(item) : item);
  const response = await fetch('/api/design', { method: 'POST', body: form, signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'FORM could not read the description. Check that it is running.');
  return data;
}

/** What was asked and what is there, in short lines. */
export function reportOf(assembly) {
  const { asked = [], built = 0, of = 0, left_out: missing = [] } = assembly?.asked || {};
  const lines = asked.map((item) => ({ good: item.built, text: `${item.asked}${item.usual ? ' (usual for this object)' : ''}${item.note ? `: ${item.note}` : item.built ? '' : ': not built'}` }));
  return { title: of ? `${built} of ${of} things from your description are in the model` : 'Only the main body was built', lines: [...lines, ...missing.map((text) => ({ good: false, text }))] };
}

export function installMaker(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/describe/describe.css' }));
  const dialog = document.querySelector('.project-dialog'), name = document.querySelector('#projectNameInput'), brief = document.querySelector('#projectBriefInput');

  // ---- In the dialog
  const panel = element('section', { className: 'maker-panel', hidden: true });
  panel.setAttribute('aria-live', 'polite');
  dialog.querySelector('.project-dialog-foot').before(panel);
  const start = button('Build what I describe', read, 'local-fallback-button maker-start');
  start.id = 'describeButton';
  start.title = 'FORM draws this object itself, part by part, from your words';
  brief.closest('.project-name-field').after(element('div', { className: 'maker-row' }, start, element('small', { textContent: 'FORM draws it from your words, part by part. For a real object, use “Build realistic model” below.' })));
  let asking = null;

  function leave() { asking?.abort(); asking = null; panel.hidden = true; dialog.classList.remove('is-making'); }
  const lead = () => start.classList.toggle('is-lead', brief.value.trim().length >= 40);
  brief.addEventListener('input', lead);

  async function read() {
    if (app.busy()) return;
    const words = brief.value.trim();
    if (words.length < 3) { brief.focus(); return app.toast('Describe the object first: its shape, its parts, what it is made of and how big it is.', true); }
    if (!name.value.trim()) name.value = words.split(/[.,;:\n]/)[0].split(/\s+/).slice(0, 6).join(' ').slice(0, 90);
    leave();
    asking = new AbortController();
    const { signal } = asking;
    dialog.classList.add('is-making');
    panel.hidden = false;
    document.querySelector('#projectDialogIntro').textContent = 'FORM reads your words, then draws every part itself.';
    panel.replaceChildren(element('p', { className: 'maker-wait', textContent: 'Reading your description… This can take a minute when the AI on this computer looks at new words or a photo.' }), button('Stop', leave, 'local-fallback-button'));
    try {
      const plan = await ask({ name: name.value.trim(), description: words, images: await app.photos() }, signal);
      if (signal.aborted) return;
      if (plan.questions.length || plan.warning || plan.photo_unread) questions(plan); else build(plan.design);
    } catch (error) {
      if (signal.aborted) return;
      leave();
      app.toast(error.message, true);
    }
  }

  function questions(plan) {
    const answers = {}, rows = [];
    if (plan.warning) rows.push(element('p', { className: 'maker-warning', textContent: plan.warning }));
    if (plan.photo_unread) rows.push(element('p', { className: 'maker-warning', textContent: 'The AI on this computer could not read the photo, so FORM uses only your words.' }));
    if (plan.questions.length) rows.push(element('p', { textContent: plan.questions.length > 1 ? 'A few quick questions. The marked answers are fine if you do not mind.' : 'One quick question. The marked answer is fine if you do not mind.' }));
    for (const { id, question, options, value } of plan.questions) {
      answers[id] = value;
      const set = element('div', { className: 'maker-options' });
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', question);
      for (const option of options) {
        const choice = button(option, () => { answers[id] = option; for (const other of set.children) other.setAttribute('aria-pressed', String(other === choice)); });
        choice.setAttribute('aria-pressed', String(option === value));
        set.append(choice);
      }
      rows.push(element('strong', { textContent: question }), set);
    }
    rows.push(element('details', {}, element('summary', { textContent: 'What FORM understood' }), element('ul', {}, ...plan.understood.map((textContent) => element('li', { textContent })))));
    const go = button(plan.warning ? 'Build it anyway' : 'Build it', async () => {
      go.disabled = true;
      try { build((await ask({ design: plan.design, answers })).design); } catch (error) { go.disabled = false; app.toast(error.message, true); }
    }, 'create-workspace-button');
    rows.push(element('div', { className: 'maker-foot' }, button('Change my words', leave, 'local-fallback-button'), go));
    panel.replaceChildren(...rows);
    (panel.querySelector('[aria-pressed="true"]') || go).focus();
  }

  function build(design) { leave(); app.build(design); }

  // ---- Beside the finished model
  const open = element('button', { type: 'button', className: 'control-button what-button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg><span>Change it</span>', title: 'Change this object in your own words', hidden: true });
  const close = element('button', { type: 'button', className: 'doubt-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close');
  const body = element('div', { className: 'what-body maker-body' });
  body.setAttribute('aria-live', 'polite');
  const board = element('section', { className: 'doubt-board what-board', hidden: true }, element('header', {}, element('strong', { textContent: 'Your object' }), close), body);
  board.setAttribute('aria-label', 'Change this object');
  (document.querySelector('.look-extras') || app.stage).prepend(open);
  app.stage.append(board);
  let past = [], said = null;

  function hide() { if (board.hidden) return; board.hidden = true; open.classList.remove('active'); app.closed(); }
  function show() { board.hidden = false; open.classList.add('active'); app.opened(); draw(); }
  open.addEventListener('click', () => (board.hidden ? show() : hide()));
  close.addEventListener('click', hide);

  function draw() {
    const { assembly } = app.info(), report = reportOf(assembly);
    const input = element('input', { type: 'text', maxLength: 300, placeholder: 'make the arms longer' });
    input.setAttribute('aria-label', 'What should change?');
    const status = element('small', { textContent: said?.text || '', className: said?.good === false ? 'is-unsure' : '' });
    const go = element('button', { type: 'submit', textContent: 'Change', className: 'is-main' });
    const form = element('form', { className: 'maker-change' }, input, go);
    const chips = element('div', { className: 'what-row' }, ...IDEAS.map((idea) => button(idea, () => { input.value = idea; form.requestSubmit(); })));
    if (past.length) chips.append(button('Undo the last change', () => { const design = past.pop(); said = { text: 'The last change is undone.' }; remake(design); }));
    const wait = (text) => { status.className = ''; status.textContent = text; for (const item of body.querySelectorAll('button, input')) item.disabled = true; };
    async function remake(design) {
      wait('Building it again…');
      try { await app.rebuild(design, wait); } catch (error) { said = { text: error.message, good: false }; if (!board.hidden) draw(); }
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const words = input.value.trim(), before = assembly.design;
      if (!words || app.busy()) return;
      wait('Reading your change…');
      try {
        const { design, changed } = await ask({ design: before, change: words });
        if (JSON.stringify(design) === JSON.stringify(before)) { said = { text: changed.length ? `${changed.join('. ')}.` : 'FORM did not understand that. Name one part and say what should happen, such as “remove the wheels” or “paint the arms red”.', good: false }; return draw(); }
        past.push(before);
        said = { text: `${changed.join('. ')}.` };
        await remake(design);
      } catch (error) { said = { text: error.message, good: false }; draw(); }
    });
    body.replaceChildren(
      element('p', { textContent: 'What should change?' }), form, status, chips,
      element('details', { open: !past.length }, element('summary', { textContent: report.title }), element('ul', {}, ...report.lines.map(({ good, text }) => element('li', { textContent: text, className: good ? 'is-there' : 'is-missing' })))),
      element('small', { textContent: 'AI-built concept, not an exact model. All sizes are estimates.' }),
    );
  }

  let shown = '';
  return {
    hide, leave,
    model(ready) {
      const { assembly, name: title } = (ready && app.info()) || {};
      const own = !!assembly?.design;
      open.hidden = !own;
      if (!own) { past = []; said = null; shown = ''; return hide(); }
      if (shown !== title) { past = []; said = null; }
      shown = title;
      if (!board.hidden) draw(); else if (app.stage.clientWidth >= 1180) show();
    },
  };
}
