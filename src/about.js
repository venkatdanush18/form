// The About window: who made FORM, its licence and the credits.
const dialog = document.querySelector('#aboutDialog');
document.querySelector('#aboutButton').addEventListener('click', () => { dialog.showModal(); credits(); });
document.querySelector('#closeAboutButton').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

/** Everything FORM is made with, from the one list that is also checked by the tests. */
async function credits() {
  const list = document.querySelector('#aboutCredits');
  if (list.children.length) return;
  const entries = await fetch('/src/credits.json').then((answer) => answer.json()).catch(() => []);
  if (!entries.length) { list.append(Object.assign(document.createElement('li'), { textContent: 'The list could not be read. It is in the file src/credits.json.' })); return; }
  list.replaceChildren(...entries.map(({ name, use, licence, link, credit }) => {
    const row = document.createElement('li');
    row.append(Object.assign(document.createElement('a'), { href: link, target: '_blank', rel: 'noreferrer', textContent: name }), ` ${use}. ${credit}. ${licence}`);
    return row;
  }));
}
