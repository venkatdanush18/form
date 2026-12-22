// The About window: who made FORM, its licence and the credits.
const dialog = document.querySelector('#aboutDialog');
document.querySelector('#aboutButton').addEventListener('click', () => dialog.showModal());
document.querySelector('#closeAboutButton').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
