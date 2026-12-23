/** Hold something up to the camera, or choose a photo, and FORM says what it is. The photo is read on this computer and is not kept. */
import { said } from './said.js';

const LONGEST = 896; // enough to name a thing, and quick for the local AI
const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
const button = (textContent, onclick, className = '') => element('button', { type: 'button', textContent, onclick, className });

export function installCamera(app) {
  document.head.append(element('link', { rel: 'stylesheet', href: '/src/camera/camera.css' }));
  const open = element('button', { type: 'button', className: 'look-search-camera', id: 'cameraButton', title: 'Show FORM a real thing', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.6"/></svg>' });
  open.setAttribute('aria-label', 'Show FORM a real thing');
  app.after.after(open);
  const video = element('video', { muted: true, playsInline: true }), still = element('img', { alt: 'Your photo' });
  const picture = element('div', { className: 'camera-picture' }, video, still, element('i', { ariaHidden: 'true' }));
  const side = element('div', { className: 'camera-side' });
  side.setAttribute('aria-live', 'polite');
  const file = element('input', { type: 'file', accept: 'image/*', hidden: true });
  const close = element('button', { type: 'button', className: 'camera-close', textContent: '×', title: 'Close', onclick: () => dialog.close() });
  close.setAttribute('aria-label', 'Close');
  const dialog = element('dialog', { className: 'camera-dialog' }, picture, side, file, close);
  dialog.setAttribute('aria-label', 'Show FORM a real thing');
  document.body.append(dialog);
  let stream = null, asking = null, turn = 0;

  const show = (state, ...nodes) => { dialog.dataset.state = state; side.replaceChildren(...nodes.filter(Boolean)); };
  const heading = (title, text) => [element('h2', { textContent: title }), text && element('p', { textContent: text })];
  const choose = (main) => button('Choose a photo', () => file.click(), main ? 'is-main' : '');
  function stop() { stream?.getTracks().forEach((track) => track.stop()); stream = video.srcObject = null; }

  async function start() {
    const mine = ++turn;
    asking?.abort();
    stop();
    still.removeAttribute('src');
    if (!navigator.mediaDevices?.getUserMedia) { // a phone on the same Wi-Fi may only hand over a photo
      file.setAttribute('capture', 'environment');
      return show('none', ...heading('Show FORM a real thing', 'Take or choose a photo with one thing in the middle.'), choose(true));
    }
    show('starting', ...heading('Starting the camera…', 'Your computer may ask you to allow it.'), choose());
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
      if (mine !== turn || !dialog.open) return got.getTracks().forEach((track) => track.stop());
      stream = video.srcObject = got;
      // A camera that looks at you is shown as a mirror, which makes aiming easier. The photo itself is not turned round.
      video.classList.toggle('is-mirror', got.getVideoTracks()[0]?.getSettings().facingMode !== 'environment');
      await video.play();
      show('live', ...heading('Hold it in the frame', 'One thing, close up, in good light.'), button('Take the picture', () => take(video, video.videoWidth, video.videoHeight), 'is-main'), choose(), element('small', { textContent: 'The picture is read by the AI on this computer. It is not saved or sent anywhere.' }));
      side.querySelector('.is-main').focus();
    } catch (error) {
      if (mine !== turn) return;
      stop();
      const why = error.name === 'NotFoundError' ? 'No camera was found.' : error.name === 'NotAllowedError' ? 'FORM may not use the camera. You can allow it in the privacy settings of your computer or browser.' : 'The camera could not be started. Another app may be using it.';
      show('none', ...heading('Use a photo instead', why), choose(true), button('Try the camera again', start));
    }
  }

  async function take(source, width, height) {
    if (!width) return;
    const mine = ++turn, scale = Math.min(1, LONGEST / Math.max(width, height)), canvas = element('canvas', { width: Math.round(width * scale), height: Math.round(height * scale) });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // a picture without a background would turn black
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    stop();
    still.src = canvas.toDataURL('image/jpeg', 0.88);
    show('reading', ...heading('Looking at it…', 'The AI on your computer is reading the picture. This takes about 10 seconds, longer the first time.'), element('div', { className: 'camera-wait' }), button('Stop', start));
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.88)), form = new FormData();
    form.append('photo', blob, 'photo.jpg');
    asking = new AbortController();
    try {
      const reply = await fetch('/api/recognise', { method: 'POST', body: form, signal: asking.signal }), answer = await reply.json().catch(() => ({}));
      if (mine !== turn) return;
      if (!reply.ok) throw new Error(typeof answer.detail === 'string' ? answer.detail : 'The picture could not be read.');
      result(answer);
    } catch (error) {
      if (mine !== turn || error.name === 'AbortError') return;
      show('done', ...heading('That did not work', error instanceof TypeError ? 'FORM could not reach its own engine. Try again in a moment.' : error.message), button('Try again', start, 'is-main'), other());
    }
  }

  function other() {
    const input = element('input', { type: 'text', maxLength: 90, placeholder: 'Type its name', ariaLabel: 'Type its name' });
    return element('form', { onsubmit: (event) => { event.preventDefault(); if (input.value.trim()) build(input.value.trim()); } }, input, element('button', { type: 'submit', textContent: 'Build it' }));
  }

  function result(answer) {
    const { title, text, names } = said(answer);
    show('done', ...heading(title, text), ...names.map((name, i) => button(name, () => build(name), i ? '' : 'is-main')), names.length > 0 && element('p', { textContent: 'Is it something else?' }), other(), button('Take another picture', start, 'is-quiet'));
    side.querySelector('button')?.focus();
  }

  function build(name) { dialog.close(); app.build(name); }

  file.addEventListener('change', async () => {
    const [photo] = file.files;
    file.value = '';
    if (!photo) return;
    asking?.abort();
    try {
      const image = await createImageBitmap(photo, { imageOrientation: 'from-image' });
      await take(image, image.width, image.height);
      image.close();
    } catch (error) { stop(); show('done', ...heading('That file is not a picture FORM can read', 'Use a JPEG, PNG or WebP photo.'), choose(true), button('Use the camera', start)); }
  });
  open.addEventListener('click', () => { app.opened?.(); dialog.showModal(); start(); });
  // However the window is closed, the camera goes off.
  dialog.addEventListener('close', () => { turn += 1; asking?.abort(); stop(); still.removeAttribute('src'); });
}
