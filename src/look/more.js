// Everything that is not one of the four big buttons, in one sheet with short groups. The buttons are FORM's own, only moved.
const GROUPS = [
  ['See it', ['#motionButton', '#insideButton', '#partsButton', '#labelsButton', '#soundButton']],
  ['Try and ask', ['.what-button', '#compareButton', '.doubt-button', '#voiceModeButton', '#gestureButton']],
  ['Keep and share', ['#saveModelButton', '#shareButton', '#screenshotButton', '#recordClipButton', '#explainerVideoButton', '#printButton']],
];
const REST = 'Files and settings'; // a button that no group names stands here, so a new feature is never lost

/** groups: where each button goes, in order. all: every button that must have a place. Pure, so it can be tested. */
export function sorted(all, matches) {
  const left = new Set(all), groups = GROUPS.map(([title, wanted]) => [title, wanted.map((name) => all.find((one) => matches(one, name))).filter(Boolean)]);
  for (const [, list] of groups) for (const one of list) left.delete(one);
  return [...groups, [REST, [...left]]];
}

/** ring: the four big buttons, which stay out. */
export function installMore({ ring, extras }) {
  const sheet = document.querySelector('#moreControls'), open = document.querySelector('#moreControlsButton');
  sheet.querySelector('.more-divider')?.remove();
  const loose = [...ring.children].filter((one) => !one.classList.contains('look-disc')), all = [...loose, ...[...extras.children].filter((one) => !one.contains(open)), ...sheet.children];
  sheet.replaceChildren(...sorted(all, (one, name) => one.matches(name)).map(([title, list]) => {
    const group = Object.assign(document.createElement('div'), { className: 'more-group' });
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', title);
    for (const one of list) one.classList.toggle('control-button', one.localName === 'button');
    group.append(Object.assign(document.createElement('h3'), { textContent: title }), ...list);
    return group;
  }));
  const close = () => { sheet.classList.add('hidden'); open.setAttribute('aria-expanded', 'false'); };
  sheet.addEventListener('click', (event) => { if (event.target.closest('.more-group > button')) close(); });
  // Something that was switched on inside the sheet can be seen from outside.
  const tell = () => open.classList.toggle('has-on', !!sheet.querySelector('.control-button.active'));
  new MutationObserver(tell).observe(sheet, { subtree: true, attributes: true, attributeFilter: ['class'] });
  tell();
}
