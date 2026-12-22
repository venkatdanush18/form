// FORM as a film: opening titles, the light that gathers while an object is made, and the reveal when it is ready.
// Nothing here makes a person wait. Any click or key ends a scene at once, and reduced motion leaves them all out.
import * as THREE from 'three';
import { speck } from './speck.js';
import { play } from './score.js';

const make = (html) => { const holder = document.createElement('template'); holder.innerHTML = html.trim(); return holder.content.firstElementChild; };
const still = matchMedia('(prefers-reduced-motion: reduce)');
const KEY = 'form-titles-seen';

/** The titles are long once and short after that. Returns when they are over. */
export function playTitles(stage, focus) {
  if (still.matches) return Promise.resolve();
  let seen = true;
  try { seen = !!localStorage.getItem(KEY); localStorage.setItem(KEY, '1'); } catch (error) { /* short titles then */ }
  const skip = make('<button type="button" class="look-skip">Skip</button>');
  stage.style.setProperty('--titles', seen ? '1.7s' : '4.6s');
  stage.classList.add('is-titles');
  stage.append(skip);
  play('titles');
  return new Promise((done) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      for (const kind of ['pointerdown', 'keydown']) document.removeEventListener(kind, end, true);
      skip.remove();
      stage.classList.remove('is-titles');
      stage.classList.add('is-arriving');
      setTimeout(() => stage.classList.remove('is-arriving'), 1500);
      focus?.();
      done();
    };
    const timer = setTimeout(end, seen ? 1700 : 4600);
    for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, end, true);
  });
}

/** While an object is made, light gathers over the ring. How tightly it gathers is the real progress. */
export function installForge(stage) {
  const layer = make('<div class="look-forge" aria-hidden="true" hidden><canvas></canvas><div class="look-forge-text"><strong></strong><span></span></div></div>');
  stage.append(layer);
  const canvas = layer.querySelector('canvas'), pen = canvas.getContext('2d'), [name, now] = layer.querySelectorAll('strong, span');
  const overlay = document.getElementById('projectOverlay'), bar = document.querySelector('.live-build-progress'), detail = document.getElementById('liveBuildTitle');
  let running = false, near = 0, last = 0, time = 0;
  const glow = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
  const ink = glow.getContext('2d'), ball = ink.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (const [at, colour] of [[0, '#fff'], [0.25, '#bfe0ffcc'], [1, '#3f8dff00']]) ball.addColorStop(at, colour);
  ink.fillStyle = ball; ink.fillRect(0, 0, 32, 32);

  function draw(stamp) {
    if (!running) return;
    requestAnimationFrame(draw);
    if (stamp - last < 48 || document.hidden) return; // the model that plans parts shares this computer, so this stays light
    const delta = Math.min(0.1, (stamp - last) / 1000);
    last = stamp;
    time += still.matches ? 0 : delta;
    near += (Number(bar.getAttribute('aria-valuenow')) / 100 - near) * Math.min(1, delta * 1.5);
    const width = Math.round(stage.clientWidth * 0.7), height = Math.round(stage.clientHeight * 0.7);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    pen.globalCompositeOperation = 'source-over';
    pen.clearRect(0, 0, width, height);
    pen.globalCompositeOperation = 'lighter';
    const size = Math.min(width * 0.4, height * 0.62), cx = width / 2, cy = height * 0.5, core = size * (0.32 + near * 0.55) * (1 + Math.sin(time * 1.6) * 0.04);
    pen.globalAlpha = 0.22 + near * 0.4;
    pen.drawImage(glow, cx - core, cy - core, core * 2, core * 2);
    for (let i = 0; i < 260; i += 1) {
      const seed = (i * 0.61803399) % 1, at = speck(seed + i * 0.001, time, near), dot = (2 + (i % 5)) * (at.back ? 0.7 : 1) * (1 + near * 0.6);
      pen.globalAlpha = (at.back ? 0.35 : 0.9) * (0.55 + 0.45 * Math.sin(time * 2 + i));
      if (pen.globalAlpha > 0) pen.drawImage(glow, cx + at.x * size - dot, cy + at.y * size - dot, dot * 2, dot * 2);
    }
  }
  function look() {
    const on = !!overlay?.classList.contains('is-building') && !overlay.classList.contains('hidden');
    if (on === running) return;
    running = on;
    layer.hidden = !on;
    stage.classList.toggle('is-forging', on);
    if (!on) return;
    near = 0;
    last = performance.now();
    requestAnimationFrame(draw);
  }
  const write = () => { name.textContent = document.getElementById('projectNameInput').value.trim(); now.textContent = detail.textContent; };
  new MutationObserver(() => { look(); write(); }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(write).observe(detail, { childList: true, characterData: true, subtree: true });
}

const COUNT = 9000, FORMING = 1.5;

/** The object forms out of light: specks fly in and land on its real surface, then the room lights come up. */
export class Forming {
  constructor(scene) {
    this.time = 1;
    const shape = new THREE.BufferGeometry();
    this.to = new Float32Array(COUNT * 3);
    this.from = new Float32Array(COUNT * 3);
    shape.setAttribute('position', new THREE.BufferAttribute(this.to, 3));
    shape.setAttribute('origin', new THREE.BufferAttribute(this.from, 3));
    this.points = new THREE.Points(shape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { time: { value: 0 }, size: { value: 4 } },
      vertexShader: `attribute vec3 origin; uniform float time, size; varying float glow;
        void main() { float wait = fract(sin(dot(position.xz, vec2(12.9, 78.2))) * 43758.5) * .4, t = clamp((time - wait) / .5, 0., 1.), k = 1. - pow(1. - t, 3.);
          float turn = (1. - k) * 1.6; vec3 o = origin; o.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (o.xz - position.xz) + position.xz;
          glow = smoothstep(0., .15, time) * (1. - smoothstep(.78, 1., time)); gl_Position = projectionMatrix * viewMatrix * vec4(mix(o, position, k), 1.); gl_PointSize = size * (1.6 - .8 * k); }`,
      fragmentShader: 'varying float glow; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(.62, .84, 1., (1. - smoothstep(0., 1., d)) * glow); }',
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.raycast = () => {};
    this.points.userData.formHelper = true;
    scene.add(this.points);
  }

  get busy() { return this.time < 1; }

  start(root, centre, radius, pixels) {
    if (still.matches) return false;
    const meshes = [], at = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverseVisible((mesh) => { if (mesh.isMesh && mesh.geometry.attributes.position?.count && !mesh.userData.formHelper) meshes.push(mesh); });
    if (!meshes.length) return false;
    // Bigger parts get more light, and even the smallest part gets some.
    const box = new THREE.Box3(), size = new THREE.Vector3();
    const share = meshes.map((mesh) => box.setFromObject(mesh).getSize(size).length() ** 1.5 + radius * 0.02), all = share.reduce((sum, item) => sum + item, 0);
    let i = 0;
    meshes.forEach((mesh, k) => {
      const last = k === meshes.length - 1 ? COUNT : Math.min(COUNT, i + Math.ceil(share[k] / all * COUNT)), place = mesh.geometry.attributes.position;
      for (; i < last; i += 1) {
        if (mesh.isSkinnedMesh) mesh.getVertexPosition(Math.floor(Math.random() * place.count), at); else at.fromBufferAttribute(place, Math.floor(Math.random() * place.count));
        at.applyMatrix4(mesh.matrixWorld).toArray(this.to, i * 3);
        const angle = Math.random() * 6.2832, far = radius * (0.9 + Math.random() * 1.1);
        this.from.set([centre.x + Math.cos(angle) * far, centre.y + (Math.random() - 0.5) * radius * 1.1, centre.z + Math.sin(angle) * far], i * 3);
      }
    });
    for (const item of Object.values(this.points.geometry.attributes)) item.needsUpdate = true;
    this.points.material.uniforms.size.value = 4.6 * pixels;
    this.time = 0;
    this.points.visible = true;
    return true;
  }

  stop() { this.time = 1; this.points.visible = false; }

  tick(delta) {
    if (!this.busy) return;
    this.time += delta / FORMING;
    this.points.material.uniforms.time.value = Math.min(1, this.time);
    if (this.time >= 1) this.stop();
  }
}
