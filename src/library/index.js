// Ready objects: they open without the 3D tools and without an AI. This also explains what the tools and the AI add, and gets them.
import { address, named, shelves, size } from './find.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const STORE = 'form-library';

/** openModel(file, manifest) shows a model. sample() opens the built-in V8 engine. */
export async function installLibrary({ openModel, sample, toast }) {
  document.head.append(make('<link rel="stylesheet" href="/src/library/library.css">'));
  const loaded = fetch('/library/index.json').then((response) => (response.ok ? response.json() : [])).catch(() => []);
  let items = [];
  let opening = false;

  /** The model file, from this computer when it was downloaded before. */
  async function model(item) {
    const place = address(item), kept = item.bundled ? null : await caches.open(STORE).catch(() => null);
    const saved = await kept?.match(place);
    if (saved) return saved.blob();
    if (!item.bundled) toast(`Downloading ${item.name}, ${size(item.bytes)}…`);
    const response = await fetch(place);
    if (!response.ok) throw new Error(`${item.name} could not be downloaded.`);
    const blob = await response.blob();
    await kept?.put(place, new Response(blob)).catch(() => {}); // a full disk must not stop the object from opening
    return blob;
  }

  async function openReady(id) {
    const item = items.find((one) => one.id === id);
    if (!item || opening) return false;
    opening = true;
    try {
      const [blob, manifest] = await Promise.all([model(item), fetch(`/library/${item.id}/manifest.json`).then((response) => { if (!response.ok) throw new Error(`${item.name} is not complete.`); return response.json(); })]);
      if (item.lesson && manifest.object?.assembly) manifest.object.assembly.lesson = item.id; // the teacher reads it from there
      return !!await openModel(new File([blob], `${item.id}.glb`, { type: 'model/gltf-binary' }), manifest);
    } catch (error) {
      toast(error instanceof TypeError ? `${item.name} could not be downloaded. Check the internet connection.` : error.message, true);
      return false;
    } finally { opening = false; }
  }

  // ---- The shelf
  const shelf = make(`<dialog class="library-dialog" aria-labelledby="libraryTitle"><header><div><h2 id="libraryTitle">Ready objects</h2><p>These open straight away. No setup and no AI needed.</p></div><button type="button" class="library-close" aria-label="Close">×</button></header><div class="library-shelves"></div></dialog>`);
  function fill() {
    const v8 = { name: 'V8 engine', group: 'Machines', picture: '/brand/welcome/v8-engine.webp', credit: 'FORM', sample: true };
    shelf.querySelector('.library-shelves').replaceChildren(...shelves([...items, v8]).map(([group, list]) => {
      const part = make('<section><h3></h3><div></div></section>');
      part.querySelector('h3').textContent = group;
      for (const item of list) {
        const card = make('<button type="button" class="library-card"><img alt="" loading="lazy" width="240" height="180"><span></span><small></small></button>');
        card.querySelector('img').src = item.picture;
        card.querySelector('span').textContent = item.name;
        card.querySelector('small').textContent = item.sample || item.bundled ? 'Ready' : `Download, ${size(item.bytes)}`;
        card.title = [item.credit, item.licence].filter(Boolean).join(' · ');
        card.addEventListener('click', () => { shelf.close(); if (item.sample) sample(); else openReady(item.id); });
        part.querySelector('div').append(card);
      }
      return part;
    }));
  }
  const browse = () => { fill(); if (!shelf.open) shelf.showModal(); };

  // ---- The tools and the AI
  const desktop = window.formDesktop;
  const tools = make(`<dialog class="library-dialog library-tools" aria-labelledby="toolsTitle"><header><div><h2 id="toolsTitle"></h2><p></p></div><button type="button" class="library-close" aria-label="Close">×</button></header><div class="library-shelves">
    <ul><li><strong>Ready objects</strong> work now, with nothing to download.</li><li><strong>3D tools</strong>, about 1 GB. They let you name any object and build it.</li><li><strong>Local AI</strong>, 1.9 to 6.2 GB: you choose the size. It writes lessons and answers questions about any object. It is free, runs on this computer, and you can add it later.</li></ul>
    ${desktop ? '' : '<p>FORM is running from its folder. Close it, run <code>npm run setup</code> there for the 3D tools, or <code>npm run setup -- --ai normal</code> for the local AI too, then start FORM again.</p>'}
    <div class="library-actions">${desktop ? '<button type="button" class="library-main" data-do="get">Choose what to download</button>' : ''}<button type="button" data-do="browse">See ready objects</button></div></div></dialog>`);
  tools.querySelector('[data-do="get"]')?.addEventListener('click', () => { tools.close(); desktop.tools(); });
  tools.querySelector('[data-do="browse"]').addEventListener('click', () => { tools.close(); browse(); });
  function explain(name = '') {
    tools.querySelector('h2').textContent = name ? `Building “${name}” needs the 3D tools` : '3D tools and local AI';
    tools.querySelector('header p').textContent = name ? 'They are not on this computer yet.' : 'Download only what you want.';
    if (!tools.open) tools.showModal();
  }
  for (const dialog of [shelf, tools]) {
    dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('.library-close')) dialog.close(); });
    document.body.append(dialog);
  }

  // ---- Where people find them
  const link = (id, text, path, act) => { const button = make(`<button type="button" id="${id}" class="sidebar-nav-button"><span class="sidebar-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></span><span>${text}</span></button>`); button.addEventListener('click', act); return button; };
  document.querySelector('#sidebarCreateButton').after(link('sidebarReadyButton', 'Ready objects', 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z', browse));
  document.querySelector('#aboutButton').before(link('sidebarToolsButton', '3D tools and local AI', 'M12 4v11m-4-4 4 4 4-4M5 20h14', () => explain()));
  items = await loaded;

  /** True when nothing on this computer can build. A slow start is not a missing tool. */
  const cannotBuild = async () => (await fetch('/api/live', { cache: 'no-store', signal: AbortSignal.timeout(1500) }).catch(() => null))?.status === 503;
  return {
    openReady, browse, explain,
    /** For a tap on a picture: open the ready object if there is one. */
    tapped(name) { const item = named(items, name); if (item) openReady(item.id); return !!item; },
    /** Before a build. True means that this name was dealt with here. */
    async instead(name) {
      if (!await cannotBuild()) return false;
      const item = named(items, name);
      if (item) openReady(item.id); else explain(name);
      return true;
    },
  };
}
