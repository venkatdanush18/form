// Walk through a place at the height of a person's eyes. Distances are real when the model's size is known.
import * as THREE from 'three';

const EYE = 1.6, STEP = 0.55, BODY = 1, DROP = 2.5; // metres
const UP = new THREE.Vector3(0, 1, 0);
const KEYS = { w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back', a: 'left', arrowleft: 'turnLeft', d: 'right', arrowright: 'turnRight', shift: 'fast' };

/** Where a move ends: straight on, or along the wall when something is in the way. blocked(from, x, z) tests one move. */
export function slide(from, x, z, blocked) {
  if (!blocked(from, x, z)) return [x, z];
  if (Math.abs(x) > 1e-9 && !blocked(from, x, 0)) return [x, 0];
  if (Math.abs(z) > 1e-9 && !blocked(from, 0, z)) return [0, z];
  return [0, 0];
}

/**
 * heights: the surfaces of the model at one spot, any order. The lowest one with room for a person's head.
 * The ground under the model only counts where the model has no floor, or only something high up, such as a roof.
 */
export function standOn(heights, ground, room, roof = Infinity) {
  const all = [...heights].sort((a, b) => a - b), floor = all.find((height, i) => i + 1 >= all.length || all[i + 1] - height >= room);
  return floor == null || floor > roof ? ground : floor;
}

export class Walk {
  constructor(app) {
    this.app = app;
    this.on = false;
    this.held = new Set();
    this.canvas = app.renderer.domElement;
    this.ray = new THREE.Raycaster();
    const typing = (event) => event.target.closest?.('input, textarea, select, dialog');
    // Caught before the other shortcuts, which use some of the same letters.
    addEventListener('keydown', (event) => {
      if (!this.on || typing(event) || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') this.leave?.();
      else if (KEYS[key]) this.held.add(KEYS[key]);
      else if (key === 'tab' || ((key === 'enter' || key === ' ') && event.target.closest?.('button'))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    addEventListener('keyup', (event) => { const what = KEYS[event.key.toLowerCase()]; if (what) this.held.delete(what); }, true);
    addEventListener('blur', () => this.held.clear());
    let drag = null;
    this.canvas.addEventListener('pointerdown', (event) => { if (this.on) drag = { x: event.clientX, y: event.clientY, moved: 0 }; });
    addEventListener('pointermove', (event) => {
      if (!this.on || !drag) return;
      const x = event.clientX - drag.x, y = event.clientY - drag.y, turn = THREE.MathUtils.degToRad(this.app.camera.fov) / this.canvas.clientHeight;
      drag.moved += Math.abs(x) + Math.abs(y);
      this.yaw += x * turn;
      this.pitch = THREE.MathUtils.clamp(this.pitch + y * turn, -1.4, 1.4);
      Object.assign(drag, { x: event.clientX, y: event.clientY });
    });
    addEventListener('pointerup', () => { drag = null; });
    this.canvas.addEventListener('dblclick', (event) => { if (this.on) this.goTo(event); });
  }

  /** Model units in one metre, and whether that is known. */
  scale() {
    const info = this.app.info(), known = !!(info?.modelScale && info.metresPerUnit);
    return known ? { unit: info.modelScale, known } : { unit: this.box.getSize(new THREE.Vector3()).y / 15, known };
  }

  start() {
    const { app } = this, { camera, controls } = app;
    this.box = app.bounds();
    if (this.box.isEmpty()) return false;
    const { unit, known } = this.scale(), size = this.box.getSize(new THREE.Vector3()), centre = this.box.getCenter(new THREE.Vector3());
    this.unit = unit;
    this.known = known;
    this.meshes = [];
    app.modelRoot.traverse((mesh) => { if (mesh.isMesh && !mesh.userData.isHologramShell && !mesh.userData.formHelper) this.meshes.push(mesh); });
    this.before = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, near: camera.near, enabled: controls.enabled };
    // Crossing a big place should take about half a minute, not five.
    this.speed = Math.max(1.4 * unit, Math.max(size.x, size.z) / 30);
    const away = camera.position.clone().sub(centre).setY(0).normalize();
    if (!away.lengthSq()) away.set(0, 0, 1);
    // Start at the edge, from the side the camera is on, or a little round from there when a tower stands in the way.
    let reach = 0, best = -1;
    const seen = away.clone();
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7]) {
      const way = seen.clone().applyAxisAngle(UP, turn), far = Math.min(size.x / 2 / Math.max(1e-6, Math.abs(way.x)), size.z / 2 / Math.max(1e-6, Math.abs(way.z)));
      const feet = centre.clone().addScaledVector(way, far * 0.94);
      feet.y = this.stand(feet.x, feet.z);
      const clear = this.hits(feet.clone().setY(feet.y + EYE * unit), way.clone().negate(), far)[0]?.distance ?? far;
      if (clear <= best * 1.2) continue;
      best = clear; reach = far; away.copy(way); this.feet = feet;
      if (clear > far * 0.35) break;
    }
    // A model without any ground around it begins at its walls. Then a person starts far enough outside to see it.
    if (best < size.y * 0.5) {
      reach += size.y * 0.9;
      this.feet = centre.clone().addScaledVector(away, reach).setY(this.box.min.y);
    }
    this.edge = this.box.clone().expandByPoint(this.feet).expandByVector(new THREE.Vector3(1, 0, 1).multiplyScalar(Math.max(8 * unit, size.length() * 0.15)));
    this.eye = this.feet.y;
    this.yaw = Math.atan2(away.x, away.z);
    this.pitch = Math.min(0.5, Math.atan2(size.y * 0.35, reach));
    camera.fov = 62;
    camera.near = Math.min(0.1, unit * 0.08);
    camera.updateProjectionMatrix();
    controls.enabled = false;
    this.on = true;
    this.look();
    return true;
  }

  stop() {
    if (!this.on) return;
    const { camera, controls } = this.app;
    this.on = false;
    this.held.clear();
    camera.fov = this.before.fov;
    camera.near = this.before.near;
    camera.updateProjectionMatrix();
    camera.position.copy(this.before.position);
    controls.target.copy(this.before.target);
    controls.enabled = this.before.enabled;
    this.meshes = [];
  }

  hits(origin, way, far) {
    this.ray.near = 0;
    this.ray.far = far;
    this.ray.set(origin, way);
    return this.ray.intersectObjects(this.meshes, false).filter((hit) => hit.object.visible);
  }
  /** Something to stand on: flat, and facing up. */
  flat(hit) { return hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y > 0.6; }

  stand(x, z) {
    const top = this.box.max.y + this.unit, found = this.hits(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0), top - this.box.min.y + this.unit);
    return standOn(found.filter((hit) => this.flat(hit)).map((hit) => hit.point.y), this.box.min.y, 2 * this.unit, this.box.min.y + (this.box.max.y - this.box.min.y) * 0.4);
  }

  move(x, z) {
    const { unit } = this, climb = STEP * unit + Math.hypot(x, z); // a slope of 45 degrees, also in one long stride
    const below = (at) => this.hits(new THREE.Vector3(at.x, this.feet.y + climb, at.z), new THREE.Vector3(0, -1, 0), this.feet.y - this.box.min.y + climb + unit).find((hit) => this.flat(hit))?.point.y ?? this.box.min.y;
    const blocked = (from, dx, dz) => {
      const way = new THREE.Vector3(dx, 0, dz), long = way.length();
      way.normalize();
      if ([climb + 0.1 * unit, Math.max(climb + 0.1 * unit, 1.4 * unit)].some((height) => this.hits(new THREE.Vector3(from.x, from.y + height, from.z), way, long + BODY * unit).length > 0)) return true;
      // Nobody walks off a roof, or through the edge of the land.
      return from.y - below({ x: from.x + dx, z: from.z + dz }) > DROP * unit;
    };
    const [dx, dz] = slide(this.feet, x, z, blocked);
    if (!dx && !dz) return;
    const next = new THREE.Vector3(this.feet.x + dx, this.feet.y, this.feet.z + dz);
    const { min, max } = this.edge;
    if (next.x < min.x || next.x > max.x || next.z < min.z || next.z > max.z) return;
    next.y = below(next);
    this.feet.copy(next);
  }

  /** A double click on a floor takes you there, for example up onto a terrace without stairs. */
  goTo(event) {
    const area = this.canvas.getBoundingClientRect(), at = new THREE.Vector2((event.clientX - area.left) / area.width * 2 - 1, 1 - (event.clientY - area.top) / area.height * 2);
    this.ray.near = this.app.camera.near;
    this.ray.far = Infinity;
    this.ray.setFromCamera(at, this.app.camera);
    const hit = this.ray.intersectObjects(this.meshes, false).find((item) => item.object.visible);
    if (!hit || !this.flat(hit)) { this.app.toast('Double-click a floor or another flat place to go there.'); return; }
    this.feet.copy(hit.point);
  }

  look() {
    const { camera, controls } = this.app;
    camera.position.set(this.feet.x, this.eye + EYE * this.unit, this.feet.z);
    const way = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    controls.target.copy(camera.position).addScaledVector(way, this.unit);
    camera.up.copy(UP);
    camera.lookAt(controls.target);
  }

  tick(delta) {
    if (!this.on) return;
    const { held } = this, on = (key) => (held.has(key) ? 1 : 0);
    this.yaw += (on('turnLeft') - on('turnRight')) * delta * 1.5;
    const ahead = on('forward') - on('back'), side = on('right') - on('left');
    if (ahead || side) {
      const long = this.speed * (on('fast') ? 2.5 : 1) * delta / Math.hypot(ahead, side), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      this.move((-sin * ahead + cos * side) * long, (-cos * ahead - sin * side) * long);
    }
    // Steps and edges are taken smoothly.
    this.eye += (this.feet.y - this.eye) * Math.min(1, delta * 9);
    this.look();
  }
}
