// While FORM makes an object, something stands under a cloth in the warehouse with the lights low, because the object is
// not there to be seen yet. When it is ready, the cloth sinks onto its real shape, slides off, and the lights come on.
// The same steps work for any object: all the cloth needs is a map of its heights, taken from above.
import * as THREE from 'three';
import { Cloth, Shape, unknownShape } from './cloth.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const THREADS = 60, FINE = THREADS * 2 - 1, STEP = 1 / 60;
const UNIT = 3.4; // FORM makes the longest side of an object this long
const FIT = 1, PULL = 1.9, LAMPS = 0.75; // seconds: sinking onto the object, sliding off, and when the lamps start in that slide
const PATIENCE = 4; // seconds to wait at most for the graphics chip
const LOW = 0.1; // how bright the room is while FORM works
const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** The threads of a woven cloth, as a small picture that repeats. */
function weave() {
  const size = 64, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d'), dots = pen.createImageData(size, size);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const over = ((x >> 3) + (y >> 3)) % 2, u = (x % 8) / 8 - 0.44, v = (y % 8) / 8 - 0.44, i = (y * size + x) * 4;
    dots.data.set([128 + (over ? u * 150 : u * 40), 128 + (over ? v * 40 : v * 150), 235, 255], i);
  }
  pen.putImageData(dots, 0, 0);
  return Object.assign(new THREE.CanvasTexture(canvas), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
}

/** The cut of the cloth: nearly round, so that no corners lie about on the floor. */
function cut() {
  const size = 512, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d');
  pen.fillRect(0, 0, size, size);
  pen.beginPath();
  for (let i = 0; i < 200; i += 1) { const a = i / 200 * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), far = (Math.abs(x) ** 2.6 + Math.abs(y) ** 2.6) ** (-1 / 2.6) * size * 0.497; pen.lineTo(size / 2 + x * far, size / 2 + y * far); }
  pen.fillStyle = '#fff';
  pen.fill();
  return new THREE.CanvasTexture(canvas);
}

export class Cover {
  constructor(scene, renderer) {
    this.renderer = renderer;
    this.phase = 'off'; // off, waiting, fitting, pulling
    this.lit = 1; // how many of the lamps are on, from 0 to 1
    this.progress = 0;
    this.held = false; // the object is ready, but the graphics chip is not
    this.scene = scene;
  }

  /** The mesh is made the first time it is needed. */
  make() {
    if (this.mesh) return;
    this.cloth = new Cloth(THREADS);
    const shape = this.geometry = new THREE.BufferGeometry(), index = [], uv = new Float32Array(FINE * FINE * 2);
    this.shown = new Float32Array(THREADS * THREADS * 3);
    this.points = new Float32Array(FINE * FINE * 3);
    this.normals = new Float32Array(FINE * FINE * 3);
    for (let z = 0; z < FINE; z += 1) for (let x = 0; x < FINE; x += 1) {
      const i = z * FINE + x;
      uv.set([x / (FINE - 1), z / (FINE - 1)], i * 2);
      if (x < FINE - 1 && z < FINE - 1) index.push(i, i + FINE, i + 1, i + 1, i + FINE, i + FINE + 1);
    }
    shape.setIndex(index);
    shape.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    shape.setAttribute('position', new THREE.BufferAttribute(this.points, 3).setUsage(THREE.DynamicDrawUsage));
    shape.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage));
    const threads = weave();
    threads.repeat.set(60, 60);
    this.material = new THREE.MeshPhysicalMaterial({ color: 0x1a4aa6, roughness: 0.58, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.42, sheenColor: 0x6f9ef0, normalMap: threads, normalScale: new THREE.Vector2(0.22, 0.22), alphaMap: cut(), alphaTest: 0.5 });
    this.mesh = new THREE.Mesh(shape, this.material);
    Object.assign(this.mesh, { name: 'Cloth', castShadow: true, receiveShadow: true, frustumCulled: false, visible: false, raycast() {} });
    this.mesh.userData.formHelper = true;
    this.scene.add(this.mesh);
  }

  /** Is the cloth in the room? */
  get on() { return this.phase !== 'off'; }
  /** The object itself is not to be seen yet. */
  get hides() { return this.phase === 'waiting' || this.phase === 'fitting'; }
  /** The object is being shown. A click ends this. */
  get showing() { return this.phase === 'fitting' || this.phase === 'pulling' || (this.phase === 'off' && this.lit < 1); }
  /** Something moves. A cloth at rest costs nothing. */
  get busy() { return this.showing || (this.phase === 'waiting' && (this.awake || Math.abs(this.lit - this.low()) > 0.004)); }
  /** The lamps come up a little as the build goes on. */
  low() { return LOW + 0.16 * this.progress; }

  /** The room the thing under the cloth needs, until the real object is known. */
  static room() { return new THREE.Box3(new THREE.Vector3(-UNIT / 2, -1, -UNIT / 2), new THREE.Vector3(UNIT / 2, 1, UNIT / 2)); }

  wait() {
    this.make();
    const shape = unknownShape(), { cloth, mesh } = this;
    Object.assign(cloth, { held: null, grip: 0.35, keep: 0.985, lift: 1, wind: 0, time: 0 });
    cloth.size(5.9, 5.4);
    cloth.above(shape);
    mesh.position.set(0, -1, 0);
    mesh.scale.setScalar(1);
    mesh.visible = true;
    Object.assign(this, { phase: 'waiting', awake: true, time: 0, rest: 0, progress: 0, spare: 0 });
    if (still.matches) { for (let i = 0; i < 110; i += 1) cloth.step(); this.awake = false; this.lit = this.low(); }
    this.shown.set(cloth.at);
    this.draw();
  }

  /** The object is ready. box is the space it takes, eye is the camera. */
  uncover(root, box, eye) {
    this.held = false;
    if (this.phase !== 'waiting' || still.matches) { this.end(!still.matches); return; }
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3()), unit = (Math.max(size.x, size.y, size.z) || 1) / UNIT, { cloth, mesh } = this;
    const shape = this.measure(root, box, unit);
    mesh.position.set(centre.x, box.min.y, centre.z);
    mesh.scale.setScalar(unit);
    cloth.onto(shape);
    this.sizes = [[cloth.wide, cloth.deep], Cloth.fitting(shape, size.x / unit, size.z / unit)];
    // The cloth leaves to the right of the picture and away from the camera.
    const right = new THREE.Vector3().setFromMatrixColumn(eye.matrixWorld, 0), away = new THREE.Vector3().setFromMatrixColumn(eye.matrixWorld, 2);
    this.way = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((a, b) => score(b) - score(a))[0];
    function score([x, z]) { return x * right.x + z * right.z - 0.5 * (x * away.x + z * away.z); }
    Object.assign(this, { phase: 'fitting', time: 0, spare: 0, high: shape.high, held: true });
  }

  /** Everything stands still while the graphics chip gets ready, and then the show begins. */
  begin() { this.held = false; this.time = this.spare = 0; }

  /** How high the object is at each place, seen from above. */
  measure(root, box, unit) {
    const { renderer } = this, count = 44, fine = count * 4, size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3()), half = Math.max(size.x * 0.52, size.z * 0.52, unit * 0.9);
    const above = new THREE.OrthographicCamera(-half, half, half, -half, 0, size.y * 1.2);
    above.position.set(centre.x, box.max.y + size.y * 0.1, centre.z);
    above.up.set(0, 0, -1);
    above.lookAt(centre.x, box.min.y, centre.z);
    const ruler = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    ruler.onBeforeCompile = (shader) => {
      shader.uniforms.low = { value: box.min.y };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh;').replace('#include <project_vertex>', '#include <project_vertex>\nvHigh = position.y; { vec4 seen = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nseen = instanceMatrix * seen;\n#endif\nvHigh = (modelMatrix * seen).y; }');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHigh; uniform float low;').replace('#include <dithering_fragment>', 'gl_FragColor = vec4(max(vHigh - low, .0001), 0., 0., 1.);');
    };
    const target = new THREE.WebGLRenderTarget(fine, fine, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }), raw = new Uint16Array(fine * fine * 4), heights = new Float32Array(count * count);
    const helpers = [], shadows = renderer.shadowMap.autoUpdate, colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), scene = new THREE.Scene(), seen = root.visible;
    root.traverse((item) => { if (item.visible && item !== root && (item.userData.formHelper || item.isPoints || item.isLine || item.isSprite)) { helpers.push(item); item.visible = false; } });
    try {
      root.updateWorldMatrix(true, true);
      scene.overrideMaterial = ruler;
      scene.children.push(root); // only borrowed for one picture, so it keeps its parent
      root.visible = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, above);
      renderer.readRenderTargetPixels(target, 0, 0, fine, fine, raw);
    } finally {
      renderer.setRenderTarget(null);
      renderer.setClearColor(colour, alpha);
      renderer.shadowMap.autoUpdate = shadows;
      scene.children.length = 0;
      root.visible = seen;
      for (const item of helpers) item.visible = true;
      target.dispose(); ruler.dispose();
    }
    for (let y = 0; y < fine; y += 1) for (let x = 0; x < fine; x += 1) {
      const high = THREE.DataUtils.fromHalfFloat(raw[(y * fine + x) * 4]) / unit, i = (count - 1 - (y >> 2)) * count + (x >> 2); // the picture starts at the bottom
      if (high > heights[i]) heights[i] = high;
    }
    return new Shape(heights, count, half / unit);
  }

  /** The cloth is gone at once. With lamps, they still come on one after another. */
  end(lamps = false) {
    this.phase = 'off';
    this.held = false;
    if (this.mesh) this.mesh.visible = false;
    if (!lamps) this.lit = 1;
  }

  /** The lights go out for an object that opens straight away, and come on again over it. */
  dim() { this.lit = still.matches ? 1 : 0.3; }

  tick(delta) {
    const { cloth } = this;
    if (this.phase === 'off') { this.lit = Math.min(1, this.lit + delta / 1.1); return; }
    this.time += delta;
    if (this.held) { if (this.time > PATIENCE) this.begin(); return; }
    if (this.phase === 'waiting') {
      this.lit += (this.low() - this.lit) * Math.min(1, delta * 3);
      if (still.matches) return;
      if (!this.awake) {
        // Now and then a draught comes through the hall.
        this.rest += delta;
        if (this.rest < 2) return; // the picture is drawn slowly now, so this is some seconds
        this.rest = 0; this.awake = true; this.time = 0;
        cloth.wind = 2.2;
      }
      if (cloth.wind && this.time > 1.3) cloth.wind = 0;
      cloth.keep = this.time > 1.8 ? 0.9 : 0.985; // it calms down, and then rests
    } else if (this.phase === 'fitting') {
      const k = smooth(this.time / FIT), [from, to] = this.sizes;
      cloth.mix = k;
      cloth.size(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k);
      cloth.grip = 0.05; cloth.keep = 0.96; cloth.lift = 0.6;
      if (this.time >= FIT) { this.phase = 'pulling'; this.time = this.pulled = 0; cloth.grip = 0.015; cloth.keep = 0.985; cloth.lift = 1; cloth.hold(...this.way); cloth.carry(0, 0, 0); }
    }
    this.spare = Math.min(this.spare + delta, 4 * STEP);
    const calm = this.phase === 'waiting' && this.time > 1.2 && !cloth.wind;
    while (this.spare >= STEP) {
      this.spare -= STEP;
      if (this.phase === 'pulling') {
        const t = this.pulled += STEP, far = 5.2 * t * t, rise = this.high * 0.55 * Math.sin(Math.min(1, t / 1.1) * Math.PI);
        cloth.carry(this.way[0] * far, rise, this.way[1] * far);
      }
      cloth.step();
      this.follow(calm ? 0.12 : 0.75);
    }
    if (this.phase === 'waiting' && this.time > 3) this.awake = false;
    if (this.phase === 'pulling') {
      if (this.time > LAMPS) this.lit = Math.min(1, this.lit + delta / 1.1);
      if (this.time >= PULL) { this.end(true); return; }
    }
    this.draw();
  }

  /** What is drawn follows the threads softly, so that a cloth at rest does not tremble. */
  follow(ease) { const { shown, cloth: { at } } = this; for (let i = 0; i < at.length; i += 1) shown[i] += (at[i] - shown[i]) * ease; }

  /** A finer mesh than the threads, so that the folds are round. */
  draw() {
    const { points: p, normals: n, geometry, shown: at } = this, last = THREADS - 1;
    const mid = (a, b, c, d) => (9 * (b + c) - a - d) / 16;
    for (let z = 0; z < THREADS; z += 1) for (let x = 0; x < THREADS; x += 1) {
      const from = (z * THREADS + x) * 3, to = (z * 2 * FINE + x * 2) * 3;
      for (let k = 0; k < 3; k += 1) {
        p[to + k] = at[from + k];
        if (x < last) p[to + 3 + k] = mid(at[from + (x ? -3 : 0) + k], at[from + k], at[from + 3 + k], at[from + (x < last - 1 ? 6 : 3) + k]);
      }
    }
    const row = FINE * 3;
    for (let z = 1; z < FINE; z += 2) for (let i = z * row, end = i + row; i < end; i += 1) p[i] = mid(p[i - (z > 1 ? 3 : 1) * row], p[i - row], p[i + row], p[i + (z < FINE - 2 ? 3 : 1) * row]);
    for (let z = 0; z < FINE; z += 1) for (let x = 0; x < FINE; x += 1) {
      const i = (z * FINE + x) * 3, l = x ? i - 3 : i, r = x < FINE - 1 ? i + 3 : i, u = z ? i - row : i, d = z < FINE - 1 ? i + row : i;
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2];
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      n[i] = nx / size; n[i + 1] = ny / size; n[i + 2] = nz / size;
    }
    geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = true;
  }
}
