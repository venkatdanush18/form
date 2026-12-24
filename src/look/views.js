// Real, Hologram and Both. One number says where the line between them is: 1 is all real, 0 is all hologram.
// Moving that number sweeps the light across the room, and Both simply stops it part of the way.
import * as THREE from 'three';
import { Hologram } from './hologram.js';
import { Cinema } from './cinema.js';
import { Glow } from './glow.js';
import { FINELY, Surfaces } from './surface.js';
import { Cover } from './cover.js';

export const VIEWS = ['real', 'hologram', 'both'];
const still = matchMedia('(prefers-reduced-motion: reduce)');

export class Views {
  constructor({ scene, camera, renderer, root, bounds }) {
    Object.assign(this, { scene, camera, renderer, root, bounds });
    this.view = 'real';
    this.half = 0.5; // where the line stands in Both
    this.split = 1;
    this.hologram = new Hologram(root);
    this.size = new THREE.Vector2();
    this.cinema = new Cinema(renderer);
    this.glow = new Glow(renderer);
    this.surfaces = new Surfaces(root);
    this.centre = new THREE.Vector3();
    this.blur = 0;
    this.calm = true; // false while a person studies parts, so that nothing they look at is out of focus
    this.film = true;
    this.hidden = 0;
    this.unseen = false;
    this.quality = 0; // 0 is the full film look, 1 leaves out the focus blur, 2 and 3 are a plain picture. src/pace.js decides
    this.cover = new Cover(scene, renderer);

    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ color: 0x0a2550, opacity: 0.4 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.grid = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 at; void main(){ at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 at; void main(){ vec2 g = at * 11., w = fwidth(g), d = abs(fract(g - .5) - .5) / w; float line = 1. - min(min(d.x, d.y), 1.);
        gl_FragColor = vec4(.45, .75, 1., (line * .42 + .05) * smoothstep(1., .25, length(at)) + .3 * pow(1. - smoothstep(0., .62, length(at)), 2.)); }`,
    }));
    this.grid.rotation.x = -Math.PI / 2;
    // A shiny floor shows the object upside down. The picture of that is drawn first, at a third of the size.
    this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.gloss = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { picture: { value: this.mirror.texture }, screen: { value: new THREE.Vector2() }, strength: { value: 0.5 }, spread: { value: 0.004 } },
      vertexShader: 'varying vec3 seen; varying vec2 at; void main(){ at = position.xy; vec4 v = modelViewMatrix * vec4(position, 1.); seen = v.xyz; gl_Position = projectionMatrix * v; }',
      fragmentShader: `uniform sampler2D picture; uniform vec2 screen; uniform float strength, spread; varying vec3 seen; varying vec2 at;
        void main(){ vec2 p = gl_FragCoord.xy / screen; vec4 sum = vec4(0.); float turn = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.28;
          for (int i = 0; i < 14; i++) { float k = sqrt((float(i) + .5) / 14.), a = float(i) * 2.39996 + turn; sum += texture2D(picture, p + vec2(cos(a) * .6, sin(a) * 1.7) * k * spread); }
          gl_FragColor = sum / 14. * strength * smoothstep(.95, .3, length(at)); }`,
    }));
    this.gloss.rotation.x = -Math.PI / 2;
    this.gloss.renderOrder = -2;
    for (const item of [this.floor, this.grid, this.gloss]) { item.userData.formHelper = true; item.raycast = () => {}; item.visible = false; scene.add(item); }
  }

  /** Put the floor under the object, or under a box that is given. */
  ground(box = this.bounds()) {
    if (box.isEmpty()) { this.radius = 0; return; }
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    this.radius = Math.max(size.x, size.y, size.z) * 1.9;
    this.centre.copy(centre);
    this.deep = size.length() / 2;
    for (const item of [this.floor, this.grid, this.gloss]) {
      item.position.set(centre.x, box.min.y - size.y * 0.004, centre.z);
      item.scale.setScalar(this.radius);
    }
  }

  forget() { this.hologram.forget(); this.radius = 0; }

  /** The object is ready: the cloth slides off, if there is one, and the lights come on. */
  reveal() {
    this.ground();
    if (!this.radius) this.cover.end();
    else if (this.cover.on) { this.cover.uncover(this.root, this.bounds(), this.camera); if (this.cover.held) this.prepare(this.root); }
    else if (this.view === 'real') this.cover.dim();
  }

  /**
   * The first picture of anything new stops everything while the graphics chip builds its programs. So they are built on
   * the side first, and then one picture is drawn that nobody sees. Until that is done, the cloth stands still.
   */
  async prepare(thing) {
    const { renderer, scene, camera, cinema } = this, film = this.film && this.quality < 2, turn = this.turn = {};
    this.hidden = 0;
    this.surfaces.all(thing); // it changes the programs, so it comes first
    if (film) cinema.fit();
    try {
      // The programs for the film look are not the same as those for a plain picture.
      renderer.setRenderTarget(film ? cinema.main : null);
      const built = [renderer.compileAsync(thing, camera, scene)];
      renderer.setRenderTarget(null);
      if (film) built.push(...cinema.prepare());
      await Promise.all(built);
    } catch (error) { console.warn('The object could not be made ready early.', error); } finally { renderer.setRenderTarget(null); }
    if (this.turn === turn) this.hidden = 4; // pictures until the show begins; the first of them is the unseen one
  }

  /** At a quiet moment, before the first object is made: get the cloth, the floor and the film look ready. */
  async warm() {
    const { cover } = this;
    if (cover.on || this.radius || still.matches) return;
    cover.make();
    const box = Cover.room(), thing = new THREE.Group();
    // The most common kinds of surface, so that much of the work for a new object is done as well.
    thing.add(cover.mesh.clone(), this.floor.clone(), this.gloss.clone(), ...[0, 1].map((metalness) => new THREE.Mesh(this.floor.geometry, new THREE.MeshStandardMaterial({ metalness }))));
    for (const item of thing.children) item.receiveShadow = true;
    await this.prepare(thing);
    if (cover.on || this.radius) return;
    this.hidden = 0;
    this.ground(box);
    cover.mesh.visible = true;
    try { this.render(0); } finally { cover.mesh.visible = cover.on; this.radius = 0; }
    this.renderer.clear();
  }

  /** Is anything in the picture still changing by itself? */
  get busy() { return this.cover.busy || this.split !== this.target() || Math.abs(this.blur - (this.calm && !still.matches ? 1 : 0)) > 0.01; }

  /** Someone wants to use FORM now. */
  hurry() { if (this.cover.showing) { this.cover.end(); this.split = this.target(); } }

  /** The colour of shadows on the floor belongs to the light (light.js). In the warehouse they are blue. */
  shade(colour = 0x0a2550) { this.floor.material.color.setHex(colour); this.cinema.uniforms.dusk.value.set(...(colour === 0x0a2550 ? [0.010, 0.028, 0.075] : this.floor.material.color.toArray())); }

  target() { return this.cover.on ? 1 : this.view === 'real' ? 1 : this.view === 'hologram' ? 0 : this.half; }

  set(view) { if (VIEWS.includes(view)) this.view = view; }

  render(delta) {
    const { renderer, scene, camera, floor, grid, cover, root } = this, seen = root.visible;
    cover.tick(delta);
    if (cover.held && this.hidden > 0 && !this.unseen) {
      this.hidden -= 1;
      if (this.hidden === 3) { this.unseen = true; try { this.render(0); } finally { this.unseen = false; } }
      else if (this.hidden === 0) cover.begin();
    }
    const goal = this.target();
    if (cover.on) this.split = 1;
    if (cover.hides && !this.unseen) root.visible = false;
    this.split += (goal - this.split) * (still.matches ? 1 : Math.min(1, delta * (this.view === 'real' ? 3.4 : 5)));
    if (Math.abs(goal - this.split) < 0.002) this.split = goal;
    const { split } = this, { x: width, y: height } = renderer.getSize(this.size), line = Math.round(width * split);
    const both = line > 0 && line < width, shown = (seen || cover.on) && this.radius > 0;
    if (!both) renderer.setScissorTest(false);
    if (line > 0) {
      if (both) { renderer.setScissorTest(true); renderer.setScissor(0, 0, line, height); }
      floor.visible = shown;
      this.blur += ((this.calm && !still.matches ? 1 : 0) - this.blur) * Math.min(1, delta * 3);
      this.surfaces.tick();
      FINELY.value = this.quality < 2 ? 1 : 0;
      floor.material.opacity = this.placed ? this.world.about.shadow ?? 0.5 : 0.4;
      if (this.placed && shown && this.quality < 2 && this.world.about.gloss) this.reflect(this.world.about.gloss);
      // Close up, shade reaches less far and everything stays sharp, or it turns black and grainy.
      const far = THREE.MathUtils.smoothstep(this.centre.distanceTo(camera.position) / (this.deep || 1), 1.3, 2.9);
      const level = this.quality;
      if (this.film && shown && level < 2) this.cinema.render(scene, camera, { part: split, radius: this.deep * (0.2 + 0.8 * far), blur: level > 0 ? 0 : this.blur * far, shade: true, focus: { at: this.centre.distanceTo(camera.position) - this.deep * 0.25, deep: this.deep * 0.62 } });
      else renderer.render(scene, camera);
      floor.visible = false;
      this.gloss.visible = false;
    }
    if (line < width) {
      if (both) renderer.setScissor(line, 0, width - line, height);
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      grid.visible = shown && !this.plain; // a mirror or a video shows the object alone
      this.hologram.begin(delta);
      try { renderer.render(scene, camera); } finally { this.hologram.end(); grid.visible = false; renderer.shadowMap.autoUpdate = shadows; }
      if (shown && this.quality < 3) this.glow.render(split, 0.62);
      else if (this.glow.copy) this.glow.dispose();
    }
    if (both) renderer.setScissorTest(false);
    root.visible = seen;
    return split;
  }

  /** A shiny floor. */
  reflect(strength) {
    const { scene, renderer, root, floor, gloss, camera } = this, things = this.cover.on ? [root, this.cover.mesh] : [root];
    if (camera.position.y < floor.position.y) return; // from below there is no floor to see
    const { x, y } = renderer.getDrawingBufferSize(new THREE.Vector2()), wide = Math.round(x / 3), high = Math.round(y / 3);
    if (this.mirror.width !== wide || this.mirror.height !== high) this.mirror.setSize(wide, high);
    const low = floor.position.y, shadows = renderer.shadowMap.autoUpdate, seen = floor.visible;
    const turnOver = () => { for (const thing of things) { thing.scale.y *= -1; thing.position.y = 2 * low - thing.position.y; } };
    turnOver();
    floor.visible = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.mirror); renderer.render(scene, camera); renderer.setRenderTarget(null);
    turnOver();
    for (const thing of things) thing.updateMatrixWorld(true);
    floor.visible = seen; renderer.shadowMap.autoUpdate = shadows;
    gloss.material.uniforms.screen.value.set(x, y); gloss.material.uniforms.strength.value = strength * (0.3 + 0.7 * this.cover.lit); gloss.visible = true;
  }

  /** The room behind the object, for pictures and videos, which are made from the canvas alone. */
  paint(context, width, height, place = null) {
    const line = width * this.split;
    if (line > 0 && place) {
      context.save();
      context.beginPath();
      context.rect(0, 0, line, height);
      context.clip();
      context.drawImage(place, 0, 0, width, height);
      context.restore();
    } else if (line > 0) {
      const day = context.createLinearGradient(0, 0, 0, height);
      for (const [at, colour] of [[0, '#1b62d2'], [0.38, '#5e9df0'], [0.6, '#cfe3fb'], [1, '#dfe9f6']]) day.addColorStop(at, colour);
      context.fillStyle = day;
      context.fillRect(0, 0, line, height);
    }
    if (line < width) {
      const night = context.createRadialGradient(width / 2, height * 0.46, 0, width / 2, height * 0.46, width * 0.62);
      for (const [at, colour] of [[0, '#0d4bb5'], [0.6, '#051c50'], [1, '#020b24']]) night.addColorStop(at, colour);
      context.fillStyle = night;
      context.fillRect(line, 0, width - line, height);
    }
  }
}
