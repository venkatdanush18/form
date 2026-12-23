// The starter library: a shelf of objects that were looked at and approved. A tap builds one.
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };

/** Objects by group, in the order the list has them. */
export function shelves(items) {
  const groups = new Map();
  for (const item of items) { if (!groups.has(item.group)) groups.set(item.group, []); groups.get(item.group).push(item); }
  return [...groups];
}

export async function installLibrary({ create }) {
  const items = await fetch('/api/starters').then((response) => (response.ok ? response.json() : [])).catch(() => []);
  const place = document.querySelector('#formStarters');
  if (!items.length || !place) return;
  document.head.append(make('<link rel="stylesheet" href="/src/library/library.css">'));
  const dialog = make(`<dialog class="library-dialog" aria-labelledby="libraryTitle"><header><div><h2 id="libraryTitle">Library</h2><p>${items.length} objects whose model was checked by eye. Tap one to build it.</p></div><button type="button" class="library-close" aria-label="Close">×</button></header>
    <nav aria-label="Groups"></nav><div class="library-shelves"></div></dialog>`);
  const nav = dialog.querySelector('nav'), shelf = dialog.querySelector('.library-shelves');
  for (const [group, list] of shelves(items)) {
    const part = make('<section><h3></h3><div></div></section>'), jump = make('<button type="button"></button>');
    part.querySelector('h3').textContent = jump.textContent = group;
    jump.addEventListener('click', () => part.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    nav.append(jump);
    for (const { name, picture, credit } of list) {
      const card = make('<button type="button" class="library-card"><img alt="" loading="lazy" width="240" height="180"><span></span></button>');
      if (picture) card.querySelector('img').src = `/brand/library/${picture}`; else card.querySelector('img').remove();
      card.querySelector('span').textContent = name;
      card.title = credit;
      card.addEventListener('click', () => { dialog.close(); create(name); });
      part.querySelector('div').append(card);
    }
    shelf.append(part);
  }
  dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('.library-close')) dialog.close(); });
  document.body.append(dialog);
  const open = make(`<button type="button" id="libraryButton">Browse ${items.length} ready objects</button>`);
  open.addEventListener('click', () => dialog.showModal());
  place.append(open);
}
