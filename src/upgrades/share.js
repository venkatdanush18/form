// Share a model: a link for phones and computers on the same Wi-Fi, or one file that opens anywhere.
import { USDZExporter } from '../../vendor/three/addons/exporters/USDZExporter.js';
import { qrcode } from '../../vendor/qrcode/qrcode.mjs';
import * as THREE from 'three';

const DESK_SIZE = 0.3; // metres, for models whose real size is unknown

/** Real-size copies for AR, whole and taken apart. AR files must be in metres and stand on the ground. */
async function arFile(app, apart) {
  const root = app.cleanClone();
  const known = app.realScale(root);
  if (apart) for (const part of app.components) {
    root.traverse((object) => { if (object.isGroup && object.userData.componentId === part.id && part.home && part.explode) object.position.copy(part.home).add(part.explode); });
  }
  const holder = new THREE.Group();
  holder.add(root);
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  if (!known) root.scale.multiplyScalar(DESK_SIZE / Math.max(size.x, size.y, size.z, 1e-6));
  holder.updateMatrixWorld(true);
  box.setFromObject(holder);
  const centre = box.getCenter(new THREE.Vector3());
  root.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
  holder.updateMatrixWorld(true);
  // The exporter accepts one-sided standard materials only.
  const materials = new Map();
  holder.traverse((object) => {
    if (!object.isMesh) return;
    const source = [object.material].flat()[0];
    if (!materials.has(source)) {
      const next = source.isMeshStandardMaterial ? source.clone() : new THREE.MeshStandardMaterial({ color: source.color || 0xaaaaaa });
      next.side = THREE.FrontSide;
      next.emissive?.setHex(0);
      materials.set(source, next);
    }
    object.material = materials.get(source);
  });
  const data = await new USDZExporter().parseAsync(holder, { maxTextureSize: 1024, quickLookCompatible: true });
  return new Blob([data], { type: 'model/vnd.usdz+zip' });
}

async function call(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || 'Sharing is not available. Restart FORM and try again.');
  return body;
}

export async function shareOnNetwork(app, progress) {
  progress('Preparing the model…');
  const [glb, manifest] = [await app.modelBlob(), app.manifest()];
  const { id } = await call('/form/share', { method: 'POST' });
  const put = (name, body) => call(`/form/share/${id}/${name}`, { method: 'PUT', body });
  await put('model.glb', glb);
  await put('manifest.json', new Blob([JSON.stringify(manifest)]));
  let ar = true;
  try {
    progress('Preparing the AR view for iPhone and iPad…');
    await put('assembled.usdz', await arFile(app, false));
    if (app.components.length > 1) await put('exploded.usdz', await arFile(app, true));
  } catch (error) { console.warn('AR files could not be made:', error); ar = false; }
  const { url } = await call(`/form/share/${id}/publish`, { method: 'POST' });
  return { url, ar };
}
export const stopSharing = () => call('/form/share', { method: 'DELETE' });

export function qrSvg(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  return code.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
}

const base64 = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.slice(reader.result.indexOf(',') + 1));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});

/** One HTML file holding the viewer and the model. It needs no server and no internet. */
export async function shareableFile(app) {
  const text = async (path) => { const response = await fetch(path); if (!response.ok) throw new Error('The viewer could not be read. Restart FORM and try again.'); return response.text(); };
  const three = '/vendor/three';
  const names = { './three.core.js': 'form/core', '../utils/BufferGeometryUtils.js': 'form/BufferGeometryUtils', '../utils/SkeletonUtils.js': 'form/SkeletonUtils' };
  const modules = { three: `${three}/three.module.js`, 'form/core': `${three}/three.core.js`, 'form/OrbitControls': `${three}/addons/controls/OrbitControls.js`, 'form/GLTFLoader': `${three}/addons/loaders/GLTFLoader.js`, 'form/BufferGeometryUtils': `${three}/addons/utils/BufferGeometryUtils.js`, 'form/SkeletonUtils': `${three}/addons/utils/SkeletonUtils.js` };
  const imports = {};
  for (const [name, path] of Object.entries(modules)) {
    const source = (await text(path)).replace(/(from\s*|import\s*)(['"])(\.[^'"]+)\2/g, (whole, lead, quote, target) => (names[target] ? `${lead}${quote}${names[target]}${quote}` : whole));
    imports[name] = `data:text/javascript;base64,${await base64(new Blob([source]))}`;
  }
  const [page, style, script, glb] = [await text('/viewer/index.html'), await text('/viewer/viewer.css'), await text('/viewer/viewer.js'), await base64(await app.modelBlob())];
  const safe = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
  const html = page
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, () => `<script type="importmap">${safe({ imports })}</script>`)
    .replace(/<script type="module"[^>]*><\/script>/, () => `<script>window.FORM_MODEL = ${safe({ glb, manifest: app.manifest() })};</script>\n<script type="module">${script}</script>`);
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
