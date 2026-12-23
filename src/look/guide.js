// A short guide for new people. It points at the real buttons, so what a person learns here is what they use later.
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };

export function guideSteps() {
  return [
    { at: '.look-search-box', title: 'Name it', text: 'Type any object here, like Eiffel Tower or ceiling fan. FORM finds or builds a 3D model of it.' },
    { at: '#anotherModelButton', or: '.scene-heading', title: 'Check it is the right one', text: 'The model\'s maker is named here. If FORM ever brings the wrong object, press "Wrong object?" here to get another one.', model: true },
    { at: '#explodeButton', title: 'Pull it apart', text: 'Press Explode. Then tap any part to learn its name.', model: true },
    { at: '#howButton', title: 'Learn how it works', text: 'Press this and FORM explains the object step by step, out loud. Run makes it move.', model: true },
  ];
}

const KEY = 'form-guide-seen';
const seen = () => { try { return !!localStorage.getItem(KEY); } catch (error) { return true; } };

export function installGuide({ stage, sample, isOpen, isShowing }) {
  const card = make(`<div class="look-guide" id="formGuide" role="dialog" aria-label="How to use FORM" hidden><div class="look-guide-ring"></div>
    <div class="look-guide-card"><div class="look-guide-top"><span></span><button type="button" data-do="skip">Skip</button></div><h3 tabindex="-1"></h3><p></p><div class="look-guide-foot"><button type="button" data-do="back">Back</button><button type="button" class="look-main" data-do="next">Next</button></div></div></div>`);
  stage.append(card);
  const box = card.querySelector('.look-guide-card'), halo = card.querySelector('.look-guide-ring');
  let at = -1, steps = [], frame = 0, target = null;

  function follow() {
    frame = requestAnimationFrame(follow);
    const all = stage.getBoundingClientRect(), spot = target?.getBoundingClientRect();
    if (!spot?.width) { halo.hidden = true; box.style.cssText = `left:${(all.width - box.offsetWidth) / 2}px;top:${(all.height - box.offsetHeight) / 2}px`; return; }
    halo.hidden = false;
    halo.style.cssText = `left:${spot.left - all.left - 8}px;top:${spot.top - all.top - 8}px;width:${spot.width + 16}px;height:${spot.height + 16}px`;
    const x = Math.min(all.width - box.offsetWidth - 16, Math.max(16, spot.left - all.left + spot.width / 2 - box.offsetWidth / 2));
    const below = spot.bottom - all.top + 22, y = below + box.offsetHeight < all.height - 12 ? below : spot.top - all.top - box.offsetHeight - 22;
    box.style.cssText = `left:${x}px;top:${Math.max(12, y)}px`;
  }
  function stop() { if (at >= 0) { try { localStorage.setItem(KEY, '1'); } catch (error) { /* the note is optional */ } } cancelAnimationFrame(frame); target?.removeEventListener('click', used); target = null; at = -1; card.hidden = true; }
  const used = () => setTimeout(() => { if (at >= 0) go(at + 1); }, 900); // they pressed the real button, so carry on
  function go(next) {
    target?.removeEventListener('click', used);
    if (next >= steps.length) { stop(); return; }
    at = Math.max(0, next);
    const step = steps[at];
    if (step.model && !isOpen()) sample();
    // A step whose button this object does not have is left out.
    const usable = (node) => node && !node.disabled && node.getClientRects().length > 0;
    target = [step.at, step.or].map((name) => name && stage.querySelector(name)).find(usable);
    if (step.model && isOpen() && !target) { steps.splice(at, 1); go(at); return; }
    if (step.model) target?.addEventListener('click', used);
    card.querySelector('.look-guide-top span').textContent = `${at + 1} of ${steps.length}`;
    box.querySelector('h3').textContent = step.title;
    box.querySelector('p').textContent = step.text;
    box.querySelector('[data-do=back]').hidden = at === 0;
    box.querySelector('[data-do=next]').textContent = at + 1 < steps.length ? 'Next' : 'Done';
    card.hidden = false;
    box.querySelector('h3').focus({ preventScroll: true });
  }
  card.addEventListener('click', (event) => {
    const what = event.target.closest('button')?.dataset.do;
    if (what === 'skip') stop();
    if (what === 'back') go(at - 1);
    if (what === 'next') go(at + 1);
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && at >= 0) { event.stopImmediatePropagation(); stop(); } }, true);
  return {
    start() { stop(); steps = guideSteps(); go(0); follow(); },
    /** A new person opened their first object without the guide, so it starts with what to do next. */
    modelReady() { if (at < 0 && !seen()) setTimeout(() => { if (isShowing()) { this.modelReady(); return; } if (at < 0 && isOpen() && !stage.querySelector('#projectOverlay:not(.hidden)')) { steps = guideSteps().filter((step) => step.model); go(0); follow(); } }, 1500); },
  };
}
