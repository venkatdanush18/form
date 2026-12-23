// The moving background: a galaxy with a new mix of objects, and FORM's own features, drifting far away.
// It has its own small canvas behind the app, so models, exports and recordings never contain it.
import * as THREE from 'three';
import { features } from './features.js';
import { makers } from './shapes.js';
import { pick, seeded, spiral, wrap } from './layout.js';

const FRAME = 1000 / 30;
const KEY = 'form-background';
const CLOUD = `varying vec2 at; uniform float wide;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p){ float sum = 0., size = .5; for (int i = 0; i < 6; i++) { sum += noise(p) * size; p = mat2(1.6, 1.2, -1.2, 1.6) * p; size *= .5; } return sum; }
void main(){
  vec2 p = vec2(at.x * wide, at.y);
  vec2 bend = vec2(cloud(p * 1.7 + 3.), cloud(p * 1.7 + 11.));
  float mist = cloud(p * 1.9 + bend * 1.9), dust = cloud(p * 3.4 + bend * 2.6 + 20.);
  float band = exp(-pow((at.y - .5 - (at.x - .5) * .42) * 2.5, 2.));
  float light = smoothstep(.36, .86, mist) * (.28 + band);
  vec3 colour = mix(vec3(.05, .2, .42), vec3(.27, .17, .46), smoothstep(.35, .65, bend.x));
  colour = mix(colour, vec3(.06, .36, .4), smoothstep(.5, .75, bend.y) * .7) + vec3(.5, .26, .2) * pow(light, 3.) * .55;
  vec3 base = mix(vec3(.012, .02, .05), vec3(.02, .035, .08), at.y);
  gl_FragColor = vec4(base + colour * light * .8 * (1. - smoothstep(.45, .8, dust) * .75), 1.);
}`;
const STARS = `attribute float size; attribute vec3 tint; attribute float phase; uniform float time, ratio; varying vec3 colour;
void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); colour = tint * (.78 + .22 * sin(time * (.5 + fract(phase) * .9) + phase * 6.3)); gl_PointSize = size * ratio; gl_Position = projectionMatrix * p; }`;
const DOT = 'varying vec3 colour; void main(){ float d = length(gl_PointCoord - .5) * 2.; float light = exp(-d * d * 4.) * (1. - smoothstep(.8, 1., d)); gl_FragColor = vec4(colour * light, light); }';

function points(list, uniforms) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((star) => star.at), 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((star) => star.tint), 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(list.map((star) => star.size), 1));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(list.map((star) => star.phase), 1));
  return new THREE.Points(geometry, new THREE.ShaderMaterial({ vertexShader: STARS, fragmentShader: DOT, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
}

class Space {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 1, 200);
    this.uniforms = { time: { value: 0 }, ratio: { value: this.renderer.getPixelRatio() } };
    this.time = 0;
    this.back = 0;
    const random = seeded(7);
    this.paintClouds();
    const stars = Array.from({ length: 1500 }, () => {
      const warm = random(), bright = random() ** 7;
      return { at: [(random() - 0.5) * 230, (random() - 0.5) * 130, -110 - random() * 40], tint: [0.72 + warm * 0.28, 0.82 + warm * 0.08, 1 - warm * 0.22].map((value) => value * (0.35 + bright * 0.9)), size: 1.6 + bright * 5.5, phase: random() * 10 };
    });
    this.galaxy = points(spiral(9000, random), this.uniforms);
    const tilt = new THREE.Group();
    tilt.add(this.galaxy);
    tilt.position.set(25, 17, -92);
    tilt.rotation.set(1.02, 0.12, -0.42);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(52, 30), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 at; void main(){ at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 at; void main(){ float d = dot(at, at), edge = 1. - smoothstep(.5, 1., d); gl_FragColor = vec4((vec3(1., .78, .52) * exp(-d * 42.) * .75 + vec3(.3, .42, .75) * exp(-d * 5.) * .2) * edge, 1.); }' }));
    glow.position.copy(tilt.position);
    glow.rotation.z = -0.42;
    this.scene.add(points(stars, this.uniforms), glow, tilt);
    this.addObjects(Math.random);
  }

  /** The clouds do not change, so they are drawn once into a picture. */
  paintClouds() {
    const target = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType, depthBuffer: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { wide: { value: 16 / 9 } }, vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: CLOUD }));
    this.renderer.setRenderTarget(target);
    this.renderer.render(new THREE.Scene().add(quad), this.camera);
    this.renderer.setRenderTarget(null);
    quad.geometry.dispose();
    quad.material.dispose();
    this.scene.background = target.texture;
  }

  addObjects(random) {
    // Bright panels to reflect, so metal looks like metal.
    const room = new THREE.Scene(), panel = (colour, power, x, y, z, w, h) => { const item = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide })); item.position.set(x, y, z); item.lookAt(0, 0, 0); room.add(item); };
    room.background = new THREE.Color(0x2b3c5e);
    panel(0xdcebff, 9, -6, 7, 4, 9, 6); panel(0x6fa8ff, 3, 8, 1, -3, 4, 8); panel(0xffb48a, 2, 3, -7, 5, 8, 2);
    const maker = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = maker.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 1.5;
    maker.dispose();
    const sun = new THREE.DirectionalLight(0xe6f0ff, 2.6), rim = new THREE.DirectionalLight(0x5d8cff, 1.4);
    sun.position.set(-5, 6, 4);
    rim.position.set(6, -1, -5);
    this.scene.add(sun, rim);
    this.scene.fog = new THREE.Fog(0x070d1f, 14, 62);
    // Five features, three objects near by and four far away. Each has its own height, so they do not meet,
    // and the features pass above and below the panel in the middle.
    const heights = [2, 10, 3, 9, 1, 11, 6, 5, 8, 4, 7, 0], shows = pick(features, features.length, random).map((make) => make()), others = pick(makers, 7, random).map((make) => ({ item: make() }));
    this.objects = [...shows, ...others].map((thing, i) => {
      const show = i < shows.length, holder = new THREE.Group(), depth = show ? 17 + (i % 3) * 3 : i < shows.length + 3 ? 20 + random() * 5 : 32 + random() * 12;
      holder.add(thing.item);
      this.scene.add(holder);
      // Features stay upright enough to be understood. Plain objects tumble freely.
      if (show) holder.rotation.set(...thing.tilt); else holder.rotation.set(random() * 6, random() * 6, random() * 6);
      return { item: holder, own: thing.own, tick: thing.tick, depth, lane: (heights[i] + 0.5) / 12 - 0.5, start: (i * 0.618 + 0.26 + random() * 0.12) % 1, speed: (0.14 + random() * 0.14) * (random() < 0.5 ? 1 : -1), turn: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(show ? 0 : 0.1 + random() * 0.08), bob: random() * 6 };
    });
  }

  /** away: a model is open, so everything flies far back and cannot be taken for one of its parts. */
  draw(delta, away = false) {
    this.time += delta;
    this.back += ((away ? 1 : 0) - this.back) * (delta ? Math.min(1, delta * 0.9) : 1);
    this.uniforms.time.value = this.time;
    this.galaxy.rotation.y += delta * 0.006;
    const high = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2;
    for (const { item, depth: near, lane, start, speed, turn, bob, tick, own } of this.objects) {
      const depth = near + this.back * (near > 30 ? 6 : 27), tall = high * depth, wide = tall * this.camera.aspect + 5;
      item.position.set(wrap(start * wide + speed * this.time, wide), lane * tall * 0.86 + Math.sin(this.time * 0.13 + bob) * 0.35, -depth);
      if (own) item.visible = this.back < 0.4; // its names must not be read as names of the open model
      tick?.(this.time + bob);
      item.rotation.x += turn.x * delta; item.rotation.y += turn.y * delta; item.rotation.z += turn.z * delta;
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / Math.max(1, innerHeight);
    this.camera.updateProjectionMatrix();
    this.draw(0);
  }
}

export function installSpace() {
  const canvas = Object.assign(document.createElement('canvas'), { id: 'spaceCanvas' });
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), stage = document.querySelector('#experience'), building = document.querySelector('#projectOverlay');
  let on = true, space = null, last = 0, frame = 0;
  try { on = localStorage.getItem(KEY) === 'on'; } catch (error) { /* the setting is optional */ }
  const button = document.querySelector('#backgroundButton');

  // The local model needs the graphics chip while it plans, and the hologram views have a black background.
  const resting = () => !!building?.querySelector('.is-building') || building?.classList.contains('is-building') || stage.classList.contains('hologram-view') || stage.classList.contains('pepper-ghost') || document.body.classList.contains('is-light') || document.body.classList.contains('is-resting');
  const open = () => !stage.classList.contains('no-model');
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (now - last < FRAME - 2) return;
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!resting()) space.draw(delta, open());
  }
  function update() {
    cancelAnimationFrame(frame);
    button?.setAttribute('aria-pressed', String(on));
    if (button) button.querySelector('span:last-child').textContent = `Galaxy background: ${on ? 'on' : 'off'}`;
    if (on && !space) {
      try { space = new Space(canvas); space.resize(); } catch (error) { space = null; on = false; canvas.remove(); if (button) button.hidden = true; return; }
    }
    document.body.classList.toggle('has-space', on);
    if (!on || document.hidden) return;
    if (calm.matches) space.draw(0, open()); else { last = performance.now(); frame = requestAnimationFrame(loop); }
  }
  button?.addEventListener('click', () => { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (error) { /* the setting is optional */ } update(); });
  document.addEventListener('visibilitychange', update);
  calm.addEventListener('change', update);
  addEventListener('resize', () => { if (on && space) space.resize(); });
  update();
}
installSpace();
