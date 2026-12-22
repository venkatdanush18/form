// Shows one shared FORM model. Works from the local share server, or inside a single saved HTML file.
import * as THREE from 'three';
import { OrbitControls } from 'form/OrbitControls';
import { GLTFLoader } from 'form/GLTFLoader';

const $ = (id) => document.getElementById(id);
const embedded = window.FORM_MODEL || null; // { glb: base64, manifest } in a saved HTML file

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
const scene = new THREE.Scene();
scene.environmentIntensity = 1.5;
const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// A soft studio, drawn in code so the page needs no extra files.
const studio = new THREE.Scene();
studio.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: 0x39424c, side: THREE.BackSide })));
for (const [x, y, z, w, h, power] of [[0, 7, 0, 7, 7, 5], [-7, 2, 3, 3, 6, 3], [7, 3, 2, 2, 6, 2.4]]) {
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide }));
  panel.position.set(x, y, z); panel.lookAt(0, 0, 0); studio.add(panel);
}
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.03).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(3, 6, 5);
scene.add(sun);

const holder = new THREE.Group();
scene.add(holder);
const parts = [];
let amount = 0;

function named(root, name) {
  let match = null;
  const wanted = THREE.PropertyBinding.sanitizeNodeName(name);
  root.traverse((node) => { if (!match && (node.name === name || node.name === wanted || node.userData?.name === name)) match = node; });
  return match;
}

function choose(part) {
  $('part').hidden = !part;
  for (const item of parts) item.node.traverse((node) => {
    for (const material of [node.material].flat()) material?.emissive?.setHex(item === part ? 0x1c4a66 : 0);
  });
  if (!part) return;
  $('partName').textContent = part.info.mesh_name;
  $('partText').textContent = part.info.summary || part.info.role || '';
  $('partSize').textContent = [part.info.specs?.dimensions, part.info.specs?.accuracy].filter(Boolean).join(' · ');
}

function fit() {
  const box = new THREE.Box3().setFromObject(holder);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect) * 0.82;
  const direction = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(centre);
  camera.position.copy(centre).addScaledVector(direction.lengthSq() ? direction : new THREE.Vector3(0.55, 0.35, 0.75), distance);
  camera.near = radius / 200; camera.far = radius * 60; camera.updateProjectionMatrix();
}

async function load() {
  const manifest = embedded ? embedded.manifest : await (await fetch('manifest.json')).json();
  const bytes = embedded ? Uint8Array.from(atob(embedded.glb), (character) => character.charCodeAt(0)).buffer : await (await fetch('model.glb')).arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(bytes, '');
  holder.add(gltf.scene);
  document.title = `${manifest.object.name} · FORM`;
  $('name').textContent = manifest.object.name;
  $('about').textContent = `${manifest.parts.length} ${manifest.parts.length === 1 ? 'part' : 'parts'} · tap one to read about it`;
  $('credit').textContent = [manifest.object.asset_credit, manifest.object.asset_license].filter(Boolean).join(' · ');
  for (const info of manifest.parts) {
    const node = named(gltf.scene, info.mesh_name);
    if (!node) continue;
    node.traverse((child) => { if (child.isMesh) child.material = child.material.clone(); });
    parts.push({ info, node, home: node.position.clone(), away: new THREE.Vector3(...(info.explode_vector || [0, 0, 0])) });
  }
  camera.position.set(0.55, 0.35, 0.75);
  fit();
  if (parts.length < 2) $('explode').parentElement.hidden = true;
  if (!embedded) await offerAr();
}

async function offerAr() {
  const apple = document.createElement('a').relList.supports('ar');
  const android = /android/i.test(navigator.userAgent);
  for (const [id, file] of [['ar', 'assembled.usdz'], ['arExploded', 'exploded.usdz']]) {
    if (apple && (await fetch(file, { method: 'HEAD' })).ok) { $(id).href = file; $(id).hidden = false; }
  }
  if (android) {
    const link = $('ar');
    link.removeAttribute('rel');
    link.href = `intent://arvr.google.com/scene-viewer/1.0?file=${encodeURIComponent(new URL('model.glb', location.href).href)}&mode=ar_preferred#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(location.href)};end;`;
    link.hidden = false;
  }
}

$('explode').addEventListener('input', (event) => {
  amount = Number(event.target.value);
  for (const part of parts) part.node.position.copy(part.home).addScaledVector(part.away, amount);
  holder.updateMatrixWorld(true);
});
$('explode').addEventListener('change', fit);
$('closePart').addEventListener('click', () => choose(null));
let down = null;
renderer.domElement.addEventListener('pointerdown', (event) => { down = [event.clientX, event.clientY]; });
renderer.domElement.addEventListener('pointerup', (event) => {
  if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6) return;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2), camera);
  const hit = ray.intersectObjects(parts.map((part) => part.node), true)[0];
  let found = null;
  for (let node = hit?.object; node && !found; node = node.parent) found = parts.find((part) => part.node === node);
  choose(found || null);
});

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
load().catch(() => { $('name').textContent = 'This model could not be opened.'; $('about').textContent = 'It may no longer be shared. Ask for a new link.'; });
