// The home screen: the FORM word, a few objects floating in front of it, and one box to name anything.
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
// The pictures were made by FORM from its own models. Each place is a share of the screen.
const OBJECTS = [
  { name: 'Jet engine', file: 'jet-engine', x: 17, y: 36, size: 26 },
  { name: 'Drone', file: 'drone', x: 82, y: 34, size: 25 },
  { name: 'Heart', file: 'heart', x: 12, y: 74, size: 11.5 },
  { name: 'Scissor lift', file: 'scissor-lift', x: 87, y: 73, size: 12.5 },
  { name: 'Electric motor', file: 'electric-motor', x: 50, y: 22, size: 16 },
];

export function installHome({ stage, create, ready, openFile, showGuide }) {
  const home = make(`<section class="look-home" id="formHome" aria-label="Home" hidden>
    ${OBJECTS.map(({ name, file, x, y, size }, i) => `<button type="button" class="look-float" data-name="${name}" style="--x:${x}%;--y:${y}%;--size:${size}vw;--wait:${-i * 1.7}s"><img src="/brand/welcome/${file}.webp" alt="" draggable="false"><span>${name}</span></button>`).join('')}
    <div class="look-hello"><h2>Name anything. See how it works.</h2>
      <div class="look-hello-actions"><button type="button" class="look-main" data-do="guide">Show me how</button><button type="button" data-do="ready">Open a ready object</button><button type="button" data-do="file">Open a 3D model</button></div>
      <p>or tap an object</p></div>
    <small class="look-credit">Drone by ibellinc and Scissor lift by chwashere123, CC BY 4.0, via Sketchfab. Heart: BodyParts3D, © The Database Center for Life Science, CC BY 4.0.</small></section>`);
  stage.append(home);
  home.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.name) create(button.dataset.name);
    ({ guide: showGuide, ready, file: openFile })[button?.dataset.do]?.();
  });
  return { show(on) { home.hidden = !on; } };
}
