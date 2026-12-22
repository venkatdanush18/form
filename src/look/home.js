// The home screen: the FORM word, a few objects floating in front of it, and one box to name anything.
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
// The pictures were made by FORM from its own models. Each place is a share of the screen.
const OBJECTS = [
  { name: 'Jet engine', file: 'jet-engine', x: 17, y: 36, size: 26 },
  { name: 'Taj Mahal', file: 'taj-mahal', x: 82, y: 34, size: 25 },
  { name: 'Heart', file: 'heart', x: 12, y: 74, size: 11.5 },
  { name: 'Motorcycle', file: 'motorcycle', x: 86, y: 74, size: 19 },
  { name: 'Electric motor', file: 'electric-motor', x: 50, y: 22, size: 16 },
];

export function installHome({ stage, create, sample, openFile, showGuide }) {
  const home = make(`<section class="look-home" id="formHome" aria-label="Home" hidden>
    ${OBJECTS.map(({ name, file, x, y, size }, i) => `<button type="button" class="look-float" data-name="${name}" style="--x:${x}%;--y:${y}%;--size:${size}vw;--wait:${-i * 1.7}s"><img src="/brand/welcome/${file}.webp" alt="" draggable="false"><span>${name}</span></button>`).join('')}
    <div class="look-hello"><h2>Name anything. See how it works.</h2>
      <div class="look-hello-actions"><button type="button" class="look-main" data-do="guide">Show me how</button><button type="button" data-do="sample">Try the V8 engine</button><button type="button" data-do="file">Open a 3D model</button></div>
      <p>or tap an object</p><div id="formStarters"></div></div>
    <small class="look-credit">Taj Mahal by THE CUBE GUY, CC BY 4.0, via Sketchfab. Heart: BodyParts3D, © The Database Center for Life Science, CC BY 4.0.</small></section>`);
  stage.append(home);
  home.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.name) create(button.dataset.name);
    ({ guide: showGuide, sample, file: openFile })[button?.dataset.do]?.();
  });
  return { show(on) { home.hidden = !on; } };
}
