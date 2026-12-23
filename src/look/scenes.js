// FORM as a film: the opening titles, and the words under the covered object while FORM makes it (cover.js has the cloth).
// Nothing here makes a person wait. Any click or key ends a scene at once, and reduced motion leaves them all out.
import { play } from './score.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const still = matchMedia('(prefers-reduced-motion: reduce)');
const KEY = 'form-titles-seen';

/** The titles are long once and short after that. Returns when they are over. */
export function playTitles(stage, focus) {
  if (still.matches) return Promise.resolve();
  let seen = true;
  try { seen = !!localStorage.getItem(KEY); localStorage.setItem(KEY, '1'); } catch (error) { /* short titles then */ }
  const skip = make('<button type="button" class="look-skip">Skip</button>');
  stage.style.setProperty('--titles', seen ? '1.7s' : '4.6s');
  stage.classList.add('is-titles');
  stage.append(skip);
  play('titles');
  return new Promise((done) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      for (const kind of ['pointerdown', 'keydown']) document.removeEventListener(kind, end, true);
      skip.remove();
      stage.classList.remove('is-titles');
      stage.classList.add('is-arriving');
      setTimeout(() => stage.classList.remove('is-arriving'), 1500);
      focus?.();
      done();
    };
    const timer = setTimeout(end, seen ? 1700 : 4600);
    for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, end, true);
  });
}

/** While an object is made, its name and what FORM is doing now stand under the covered object. changed(on, progress) tells the room. */
export function installForge(stage, changed) {
  const layer = make('<div class="look-forge" aria-hidden="true" hidden><div class="look-forge-text"><strong></strong><span></span></div></div>');
  stage.append(layer);
  const [name, now] = layer.querySelectorAll('strong, span');
  const overlay = document.getElementById('projectOverlay'), bar = document.querySelector('.live-build-progress'), detail = document.getElementById('liveBuildTitle');
  let running = false;
  function look() {
    const on = !!overlay?.classList.contains('is-building') && !overlay.classList.contains('hidden');
    if (on || running) changed(on, Number(bar.getAttribute('aria-valuenow')) / 100 || 0);
    if (on === running) return;
    running = on;
    layer.hidden = !on;
    stage.classList.toggle('is-forging', on);
  }
  const write = () => { name.textContent = document.getElementById('projectNameInput').value.trim(); now.textContent = detail.textContent; };
  new MutationObserver(() => { look(); write(); }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(look).observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'] });
  new MutationObserver(write).observe(detail, { childList: true, characterData: true, subtree: true });
}
