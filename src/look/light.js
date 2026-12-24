// The light a person chooses, as on a film set. Each choice is one line of numbers: three lamps, how much of the room is seen,
// and the film colour. Everything is drawn by the same few steps as before, so no choice is slower than another.
//  mode: the room by day or by night. key, rim, fill: [colour, strength, place]. around: how strongly the room lights the object.
//  studio: the object reflects a photo studio instead of the room. sheet: [red, green, blue], a plain backdrop instead of the room.
//  shade: the colour of the shadow on the floor. room: changes to the picture of the room (see place.js). film: [contrast, colour, red, green, blue].
export const LIGHTS = {
  room: { name: 'Warehouse' },
  studio: { name: 'Studio', mode: 'dark', studio: true, sheet: [0.20, 0.225, 0.26], key: [0xfff3e4, 3.1, [-5, 6.2, 4.6]], rim: [0xe2ecff, 2.4, [3.6, 3.2, -6]], fill: 0.3, around: 0.8, shade: 0x14161a, film: [0.34, 1.05, 1, 1, 1] },
  dark: { name: 'Cinematic dark', mode: 'dark', key: [0xffd2a0, 4.4, [-6.2, 3.8, 1.2]], rim: [0xa9c6f5, 2.8, [4.4, 2.6, -5.4]], fill: 0.12, around: 0.62, shade: 0x060d1c, room: { bright: 0.42, edge: 1, film: 1 }, film: [0.5, 1.05, 1.02, 1, 0.98] },
  scifi: { name: 'Sci-fi blue', mode: 'dark', key: [0xa9d6ff, 2.4, [-4.6, 5.6, 4.4]], rim: [0x1f74ff, 7, [4.2, 2.2, -5.6]], fill: 0.12, around: 0.85, shade: 0x06163a, room: { blue: 1, bright: 0.8, tint: [0.7, 0.95, 1.25] }, film: [0.4, 1.16, 0.95, 1, 1.06] },
  warm: { name: 'Warm industrial', mode: 'dark', key: [0xffc88e, 3.5, [-5.6, 5, 3.6]], rim: [0xffe0b4, 2, [3.6, 3.4, -6]], fill: 0.14, around: 0.95, shade: 0x1e130a, room: { blue: 0, bright: 1.05, night: 0.55, lift: 0, tint: [1.22, 0.94, 0.66], air: [0.30, 0.17, 0.07] }, film: [0.38, 1.05, 1.05, 1, 0.92] },
  daylight: { name: 'Natural daylight', mode: 'light', key: [0xfff4e0, 4.2, [-3.4, 7.6, 4]], rim: [0xcfe2ff, 0.8, [3.2, 3, -6.5]], fill: 0.3, around: 1.25, shade: 0x2a2a2c, room: { blue: 0.12, bright: 1.45, lift: 0, tint: [1.02, 1, 0.97], air: [0.86, 0.9, 0.94] }, film: [0.28, 1.06, 1.01, 1, 0.99] },
  product: { name: 'Product', mode: 'light', studio: true, sheet: [0.62, 0.64, 0.67], key: [0xffffff, 1.7, [-4.2, 6.6, 5.2]], rim: [0xffffff, 1.1, [4, 3.6, -5.6]], fill: 0.2, around: 0.62, shade: 0x2b2e34, film: [0.26, 1.03, 1, 1, 1] },
  rim: { name: 'Rim light', mode: 'dark', studio: true, sheet: [0.012, 0.016, 0.026], key: [0xe6efff, 5.5, [-5.6, 3.4, -4.6]], rim: [0xffffff, 6.5, [4.6, 3.6, -5.2]], fill: 0.05, around: 0.15, shade: 0x020204, film: [0.42, 1.04, 1, 1, 1.02] },
};
const KEY = 'form-light';

export const lightNamed = (key) => LIGHTS[Object.hasOwn(LIGHTS, key) ? key : 'room'];

/** The button and its list. use(light) is called with the choice, now and after every change. */
export function installLight(holder, icon, use) {
  const make = (html) => { const box = document.createElement('template'); box.innerHTML = html.trim(); return box.content.firstElementChild; };
  let chosen = 'room';
  try { chosen = localStorage.getItem(KEY) || chosen; } catch { /* private window */ }
  if (!Object.hasOwn(LIGHTS, chosen)) chosen = 'room';
  const box = make(`<div class="control-more"><button type="button" class="control-button" id="lightButton" aria-haspopup="true" aria-expanded="false" title="Change the light">${icon('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.6.6.8 1.2.8 1.9h6c0-.7.2-1.3.8-1.9A6 6 0 0 0 12 3')}<span>Light</span></button>
    <div class="more-controls hidden" id="lightChoices" role="menu" aria-label="Light">${Object.entries(LIGHTS).map(([key, { name }]) => `<button type="button" class="control-button" role="menuitemradio" data-light="${key}"><span>${name}</span></button>`).join('')}</div></div>`);
  const [button, list] = [box.querySelector('#lightButton'), box.querySelector('#lightChoices')];
  const show = (open) => { list.classList.toggle('hidden', !open); button.setAttribute('aria-expanded', String(open)); };
  const mark = () => { for (const item of list.children) { const on = item.dataset.light === chosen; item.classList.toggle('active', on); item.setAttribute('aria-checked', String(on)); } };
  button.addEventListener('click', () => show(list.classList.contains('hidden')));
  list.addEventListener('click', (event) => {
    const next = event.target.closest('button')?.dataset.light;
    if (!next) return;
    chosen = next;
    try { localStorage.setItem(KEY, chosen); } catch { /* private window */ }
    mark();
    use(LIGHTS[chosen]);
  });
  document.addEventListener('click', (event) => { if (!box.contains(event.target)) show(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') show(false); });
  mark();
  holder.prepend(box);
  return { light: lightNamed(chosen) };
}
