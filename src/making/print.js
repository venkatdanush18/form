// The 3D print dialog: size, layout, colours and detail, with a plain check of what will and will not print.
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { bestTurn, bounds, closeHoles, facingOut, hex, layOut, openEdges, palette, separate, touching, turned, volume, weld } from './solid.js';
import { stl, threeMf } from './threemf.js';

const THIN = 0.8; // two lines of a normal 0.4 mm nozzle
const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const mm = (value) => (value >= 100 ? Math.round(value) : Math.round(value * 10) / 10);

/** The average colour of a material, with its texture. */
function colourOf(material, cache) {
  if (cache.has(material)) return cache.get(material);
  const tint = (material.color || new THREE.Color(0.7, 0.7, 0.7)).clone();
  let rgb = tint.clone().convertLinearToSRGB().toArray().map((value) => value * 255);
  const image = material.map?.image;
  if (image) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, 16, 16);
      const data = context.getImageData(0, 0, 16, 16).data;
      rgb = [0, 1, 2].map((channel) => { let sum = 0; for (let i = channel; i < data.length; i += 4) sum += data[i]; return Math.min(255, sum / 256 * (rgb[channel] / 255)); });
    } catch (error) { /* a texture that cannot be read keeps the plain colour */ }
  }
  cache.set(material, rgb);
  return rgb;
}

const upright = (points) => { const out = new Float64Array(points.length); for (let i = 0; i < points.length; i += 3) { out[i] = points[i]; out[i + 1] = -points[i + 2]; out[i + 2] = points[i + 1]; } return out; };

function meshOf(root) {
  const points = [], faces = [], point = new THREE.Vector3();
  let material = null;
  root.updateWorldMatrix(true, true);
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.formHelper) return;
    material ||= [mesh.material].flat()[0];
    const position = mesh.geometry.attributes.position, offset = points.length / 3, flip = mesh.matrixWorld.determinant() < 0;
    for (let i = 0; i < position.count; i += 1) { point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld); points.push(point.x, point.y, point.z); }
    const count = mesh.geometry.index?.count ?? position.count, at = (i) => offset + (mesh.geometry.index ? mesh.geometry.index.getX(i) : i);
    for (let i = 0; i < count; i += 3) faces.push(at(i), at(i + (flip ? 2 : 1)), at(i + (flip ? 1 : 2)));
  });
  return { points, faces, material };
}

export function installPrint(app) {
  const dialog = make(`<dialog class="share-dialog print-dialog" aria-labelledby="printTitle">
    <button type="button" class="share-close" aria-label="Close">×</button><h2 id="printTitle">3D print this model</h2>
    <p>Makes a file for Bambu Studio, Orca Slicer, PrusaSlicer or Cura.</p>
    <div class="print-grid">
      <label><span>Longest side</span><div class="print-size"><input type="number" name="size" min="10" max="2000" step="1" value="180"><b>mm</b></div></label>
      <label><span>Printer bed</span><select name="bed"><option value="180">180 mm (A1 mini)</option><option value="256" selected>256 mm (A1, P1, P2, X1)</option><option value="325">325 mm (H2 series)</option></select></label>
      <label><span>Layout</span><select name="layout"><option value="together">Assembled, in one piece</option><option value="kit">Kit, parts laid flat</option></select></label>
      <label><span>Colours</span><select name="colours"><option>1</option><option>2</option><option>3</option><option selected>4</option><option>8</option><option>16</option></select></label>
    </div>
    <label class="print-check"><input type="checkbox" name="small" checked> Leave out parts too thin to print</label>
    <div class="print-colours" aria-label="Colours in the file"></div>
    <p class="print-report" role="status"></p>
    <section><button type="button" class="is-primary" data-save="3mf">Save 3MF with colours</button> <button type="button" data-save="stl">Save STL, no colours</button></section></dialog>`);
  document.body.append(dialog);
  const field = (name) => dialog.querySelector(`[name=${name}]`);
  const report = dialog.querySelector('.print-report');
  let parts = null; // { name, mesh in metres with z up, colour }
  let plan = null;
  let run = 0;

  function readParts() {
    const root = app.cleanClone(), cache = new Map(), found = [];
    app.realScale(root);
    root.updateMatrixWorld(true);
    for (const part of app.components) {
      if (part.userHidden) continue;
      let group = null;
      root.traverse((object) => { if (!group && object.isGroup && object.userData.componentId === part.id) group = object; });
      if (!group) continue;
      const { points, faces, material } = meshOf(group);
      if (faces.length) found.push({ id: part.id, name: part.name, mesh: weld(upright(points), faces), colour: colourOf(material, cache) });
    }
    return found;
  }

  /** Smoother meshes made again from the CAD solids, for parts that have not been changed since. */
  async function refine(size) {
    const job = app.info()?.assembly?.step ? app.info().assembly.job : '';
    if (!job) return false;
    const response = await fetch(`/api/assembly/${encodeURIComponent(job)}/print-mesh?size=${Math.round(size)}`, { method: 'POST' });
    if (!response.ok) return false;
    const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    const fine = new Map();
    scene.traverse((object) => { if (object.isMesh) fine.set(object.userData.part || object.name, object); });
    let used = 0;
    for (const part of parts) {
      const mesh = fine.get(part.name);
      if (!mesh) continue;
      const { points, faces } = meshOf(mesh), next = weld(upright(points), faces), a = bounds(part.mesh.points), b = bounds(next.points);
      const slack = Math.max(...a.size) * 0.02;
      if (openEdges(next).length || a.size.some((value, axis) => Math.abs(value - b.size[axis]) > slack)) continue;
      // The view centres its model, so the CAD position is moved to where the part is now.
      for (let i = 0; i < next.points.length; i += 1) { const axis = i % 3; next.points[i] += (a.low[axis] + a.high[axis] - b.low[axis] - b.high[axis]) / 2; }
      part.mesh = next;
      used += 1;
    }
    return used;
  }

  function work() {
    const size = Math.min(2000, Math.max(10, Number(field('size').value) || 180)), bed = Number(field('bed').value), kit = field('layout').value === 'kit';
    const all = parts.map((part) => bounds(part.mesh.points));
    const low = [0, 1, 2].map((axis) => Math.min(...all.map((box) => box.low[axis]))), high = [0, 1, 2].map((axis) => Math.max(...all.map((box) => box.high[axis])));
    const real = high.map((value, axis) => value - low[axis]), scale = size / Math.max(...real);
    const thin = parts.filter((_, i) => Math.min(...all[i].size) * scale < THIN);
    const kept = field('small').checked ? parts.filter((part) => !thin.includes(part)) : parts;
    const colours = kept.length ? palette(kept.map((part) => part.colour), kept.map((part) => Math.abs(volume(part.mesh)) ** (2 / 3) + 1e-12), Number(field('colours').value)) : { colours: [], of: [] };
    const tooBig = kit ? kept.filter((part) => { const [x, y, z] = [...bounds(part.mesh.points).size].map((value) => value * scale).sort((a, b) => a - b); return z > bed || y > bed || x > bed; }) : real.some((value) => value * scale > bed) ? [{ name: 'The whole model' }] : [];
    return plan = { size, bed, kit, scale, low, high, real, thin, kept, colours, tooBig };
  }

  function show() {
    const { scale, real, thin, kept, colours, tooBig, bed, kit } = work();
    const known = app.info()?.assembly && app.info()?.modelScale;
    const ratio = scale / 1000;
    dialog.querySelector('.print-colours').replaceChildren(...colours.colours.map((colour, i) => {
      const chip = make('<span><i></i><b></b></span>');
      chip.firstElementChild.style.background = hex(colour);
      const names = kept.filter((_, at) => colours.of[at] === i).map((part) => part.name);
      chip.lastElementChild.textContent = `${names.length} ${names.length === 1 ? 'part' : 'parts'}`;
      chip.title = names.join(', ');
      return chip;
    }));
    const names = (list) => `${list.slice(0, 3).map((part) => part.name).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;
    const lines = [`Printed size: ${real.map((value) => mm(value * scale)).join(' × ')} mm${known ? ` (${ratio >= 1 ? `${mm(ratio)} times real size` : `about 1:${mm(1 / ratio)}`})` : ''}. ${kept.length} parts.`];
    if (thin.length) lines.push(`${field('small').checked ? 'Left out' : 'Too thin to print well'} (under ${THIN} mm): ${names(thin)}. A bigger size keeps more.`);
    if (tooBig.length) lines.push(`Too big for a ${bed} mm bed: ${names(tooBig)}. Choose a smaller size, or cut it in your slicer.`);
    if (!kit) lines.push('Printed in one piece, inside parts stay hidden and nothing will turn. Turn on supports in your slicer.');
    report.textContent = lines.join(' ');
    dialog.querySelectorAll('[data-save]').forEach((button) => { button.disabled = !kept.length; });
  }

  /** Everything in millimetres, on the bed. */
  function arrange() {
    const { scale, low, high, kit, bed, kept, colours } = plan;
    let repaired = 0;
    const open = [];
    const ready = kept.map((part, i) => {
      let mesh = part.mesh;
      if (openEdges(mesh).length || touching(mesh)) { mesh = separate(closeHoles(mesh)); repaired += 1; if (openEdges(mesh).length || touching(mesh)) open.push(part.name); }
      return { name: part.name, colour: colours.of[i], mesh: facingOut(mesh) };
    });
    const move = (mesh, shift) => { const points = new Float64Array(mesh.points.length); for (let i = 0; i < points.length; i += 1) points[i] = mesh.points[i] * scale + shift[i % 3]; return { points, faces: mesh.faces }; };
    if (!kit) {
      // Left-out parts must not leave the model floating above the bed.
      const base = Math.min(...ready.map((part) => bounds(part.mesh.points).low[2]));
      const shift = [bed / 2 - (low[0] + high[0]) / 2 * scale, bed / 2 - (low[1] + high[1]) / 2 * scale, -base * scale];
      return { parts: ready.map((part) => ({ ...part, mesh: move(part.mesh, shift) })), plates: 1, repaired, open };
    }
    const flat = ready.map((part) => ({ ...part, mesh: turned(part.mesh, bestTurn(part.mesh)) }));
    const boxes = flat.map((part) => bounds(part.mesh.points));
    const { spots, plates } = layOut(boxes.map((box) => [box.size[0] * scale, box.size[1] * scale]), bed - 10);
    const across = Math.ceil(Math.sqrt(plates));
    return {
      // Slicers draw their beds a fifth of a bed apart, in rows going down.
      parts: flat.map((part, i) => ({ ...part, mesh: move(part.mesh, [5 + spots[i].x + (spots[i].plate % across) * bed * 1.2 - boxes[i].low[0] * scale, 5 + spots[i].y - Math.floor(spots[i].plate / across) * bed * 1.2 - boxes[i].low[1] * scale, -boxes[i].low[2] * scale]) })),
      plates, repaired, open,
    };
  }

  async function open() {
    if (!app.components.length) return;
    report.textContent = 'Reading the parts…';
    dialog.showModal();
    await new Promise((resolve) => setTimeout(resolve, 30));
    parts = readParts();
    if (!parts.length) { report.textContent = 'There are no visible parts to print.'; return; }
    show();
  }

  async function save(kind) {
    const mine = run += 1;
    const buttons = dialog.querySelectorAll('[data-save]');
    buttons.forEach((button) => { button.disabled = true; });
    try {
      report.textContent = 'Making smoother surfaces…';
      const fine = await refine(plan.size).catch(() => false);
      if (mine !== run) return;
      report.textContent = 'Checking the surfaces and writing the file…';
      await new Promise((resolve) => setTimeout(resolve, 30));
      work();
      const { parts: ready, plates, repaired, open: broken } = arrange();
      const name = app.info()?.name || 'FORM model';
      const artist = app.info()?.assembly?.kind === 'artist-model';
      const note = `${name}, longest side ${plan.size} mm. ${artist ? `Model: ${app.info().assetCredit} Sizes are for display and are not engineering tolerances.` : app.info()?.assembly?.kind === 'reference-anatomy' ? 'Anatomy: BodyParts3D, © The Database Center for Life Science, CC BY 4.0.' : 'Sizes are for display and are not engineering tolerances.'}`;
      const bytes = kind === 'stl' ? stl(ready) : threeMf({ name, parts: ready, colours: plan.colours.colours, together: !plan.kit, note });
      app.download(new Blob([bytes], { type: kind === 'stl' ? 'model/stl' : 'model/3mf' }), app.fileName(kind));
      report.textContent = [`Saved ${ready.length} parts${kind === 'stl' ? '' : ` in ${plan.colours.colours.length} ${plan.colours.colours.length === 1 ? 'colour' : 'colours'}`}${plan.kit ? ` for ${plates} ${plates === 1 ? 'bed' : 'beds'}. Press Arrange in your slicer to place them` : ''}.`,
        fine ? 'Curves were made smoother for printing.' : '', repaired ? `${repaired} ${repaired === 1 ? 'part had' : 'parts had'} a surface fault that FORM repaired.` : '',
        broken.length ? `Check ${broken.join(', ')} in your slicer: the surface still has a fault.` : 'Every part is a closed solid.', kind === 'stl' ? '' : 'In Bambu Studio 2.5 or later, confirm the colours when it asks.', artist ? `If you share the print, credit the artist: ${app.info().assetCredit}` : ''].filter(Boolean).join(' ');
    } catch (error) {
      report.textContent = `The file could not be made. ${error.message || ''}`;
    } finally { buttons.forEach((button) => { button.disabled = false; }); }
  }

  dialog.addEventListener('input', () => { if (parts?.length) show(); });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('.share-close')) { run += 1; dialog.close(); return; }
    const kind = event.target.closest('[data-save]')?.dataset.save;
    if (kind) save(kind);
  });
  dialog.addEventListener('close', () => { parts = null; });
  const button = make('<button class="control-button" id="printButton" type="button" title="Make a file for a 3D printer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v13h-3M7 17H4V4M12 4v4m-2 0h4l-2 3zM8 20h8v-6H8z"/></svg><span>3D print</span></button>');
  document.querySelector('#hologramButton').before(button);
  button.addEventListener('click', open);
  return { modelChanged(ready) { button.disabled = !ready; if (dialog.open) dialog.close(); } };
}
