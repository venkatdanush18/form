// Works out how each part of a model could move, and moves it. Motion is a teaching illustration:
// what turns, slides or swings is planned in machines.js, and nothing here is a physics simulation.
import * as THREE from 'three';
import { lungs } from './breath.js';
import { machineFor, mightMove, motionNote, pistonDrop, planMotions } from './machines.js';
import { LOOSE, hangOnHubs, stretch } from './rotors.js';
import { isGuess } from '../teacher/names.js';

const GLOW = { heat: 0xff5a1c, light: 0xffe2a8, charge: 0x2fbf71 };

/** Split a mesh into its separate copies (four wheels in one mesh become four pieces). */
export function splitCopies(geometry, limit = 60) {
  const position = geometry.attributes.position;
  const index = geometry.index ? geometry.index.array : Uint32Array.from({ length: position.count }, (_, i) => i);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3()).length() || 1;
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const seen = new Map();
  const grid = 1e5 / size;
  for (let i = 0; i < position.count; i += 1) {
    const key = `${Math.round(position.getX(i) * grid)},${Math.round(position.getY(i) * grid)},${Math.round(position.getZ(i) * grid)}`;
    if (seen.has(key)) parent[find(i)] = find(seen.get(key)); else seen.set(key, i);
  }
  for (let i = 0; i < index.length; i += 3) { parent[find(index[i])] = find(index[i + 1]); parent[find(index[i + 1])] = find(index[i + 2]); }
  const islands = new Map();
  const point = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const root = find(index[i]);
    let island = islands.get(root);
    if (!island) islands.set(root, island = { box: new THREE.Box3(), triangles: [] });
    island.triangles.push(i);
    for (let corner = 0; corner < 3; corner += 1) island.box.expandByPoint(point.fromBufferAttribute(position, index[i + corner]));
  }
  let groups = [...islands.values()];
  if (groups.length > 400) return [{ geometry, whole: true }];
  // Pieces that sit inside or against each other are one copy, such as a hub and its bolts.
  for (let merged = true; merged;) {
    merged = false;
    for (let a = 0; a < groups.length && !merged; a += 1) for (let b = a + 1; b < groups.length; b += 1) {
      if (!groups[a].box.clone().expandByScalar(size * 0.004).intersectsBox(groups[b].box)) continue;
      groups[a].box.union(groups[b].box);
      groups[a].triangles = groups[a].triangles.concat(groups[b].triangles);
      groups.splice(b, 1);
      merged = true;
      break;
    }
  }
  if (groups.length < 2 || groups.length > limit) return [{ geometry, whole: true }];
  return groups.map((group) => {
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) piece.setAttribute(name, attribute);
    const corners = new Uint32Array(group.triangles.length * 3);
    group.triangles.forEach((start, i) => { for (let c = 0; c < 3; c += 1) corners[i * 3 + c] = index[start + c]; });
    piece.setIndex(new THREE.BufferAttribute(corners, 1));
    return { geometry: piece, whole: false };
  });
}

/** Area-weighted centre: the axle of a three-bladed rotor, where the bounding box centre is not. */
export function surfaceCentre(geometry) {
  const position = geometry.attributes.position;
  const count = geometry.index ? geometry.index.count : position.count;
  const at = (i) => (geometry.index ? geometry.index.getX(i) : i);
  const [a, b, c, ab, ac, total] = Array.from({ length: 6 }, () => new THREE.Vector3());
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(position, at(i)); b.fromBufferAttribute(position, at(i + 1)); c.fromBufferAttribute(position, at(i + 2));
    const weight = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length();
    area += weight;
    total.addScaledVector(a, weight / 3).addScaledVector(b, weight / 3).addScaledVector(c, weight / 3);
  }
  return area ? total.divideScalar(area) : total;
}

const beatCurve = (t) => { const x = ((t % 1) + 1) % 1; return x < 0.32 ? Math.sin((x / 0.32) * Math.PI) : 0; };
export class Mechanism {
  constructor(app) { this.app = app; this.rigs = null; this.forget(); }

  anatomy() { return this.app.info()?.assembly?.kind === 'reference-anatomy'; }

  plan() {
    if (this.motions) return this.motions;
    const parts = this.app.components.map((part) => {
      const group = this.app.geometryById.get(part.id);
      const box = localBox(group);
      const measured = { id: part.id, name: part.name, parent: part.parent, size: box.getSize(new THREE.Vector3()).toArray(), center: box.getCenter(new THREE.Vector3()).add(part.home || group.position).toArray() };
      if (this.anatomy() || !group || !mightMove(part.name)) return measured;
      // Four wheels in one mesh are measured as one wheel, so they turn on their own axles.
      const pieces = this.split(group, part.id);
      const boxes = pieces.map(({ geometry }) => indexedBox(geometry).getSize(new THREE.Vector3()));
      const largest = boxes.sort((a, b) => b.length() - a.length())[0];
      if (largest) measured.piece = largest.toArray();
      measured.copies = pieces.length || 1;
      return measured;
    });
    this.motions = this.hang(planMotions(parts, this.anatomy(), this.app.info()?.name || ''));
    this.pistons = parts.filter((part) => /\bpistons?$/i.test(part.name) && this.motions.some((motion) => motion.id === part.id)).reduce((sum, part) => sum + part.copies, 0);
    this.machine = machineFor(this.app.info()?.name || '');
    return this.motions;
  }

  /** Loose blades turn around their hub. What cannot be placed for certain stays still. */
  hang(motions) {
    this.hubs = new Map();
    const partOf = new Map(this.app.components.map((part) => [part.id, part])), loose = [];
    for (const motion of motions) {
      const part = partOf.get(motion.id), group = this.app.geometryById.get(motion.id);
      const name = String(part?.name).replace(/\s*\d+$/, '');
      if (motion.kind !== 'spin' || motion.pivot || !group || !LOOSE.test(name)) continue;
      const home = (part.home || group.position).toArray();
      this.split(group, motion.id).forEach(({ geometry }, index) => loose.push({ motion, index, home, axis: motion.axis, lone: /\bblade$/i.test(name), ...stretch(pointsOf(geometry, home)) }));
    }
    hangOnHubs(loose).forEach((hub, i) => {
      const { motion, index, home } = loose[i];
      if (!hub) return;
      if (hub.still) { motion.unsure = true; return; }
      motion.axis = hub.axis;
      this.hubs.set(motion.id, [...(this.hubs.get(motion.id) || []), [index, new THREE.Vector3(...hub.pivot.map((value, k) => value - home[k]))]]);
    });
    // A name that is only a guess may be shown as moving when the shape agrees: a round part turning around its own middle.
    return motions.filter((motion) => !motion.unsure && !(isGuess(partOf.get(motion.id)) && !(motion.kind === 'spin' && this.round(motion))));
  }

  round({ id, axis }) {
    const pieces = this.split(this.app.geometryById.get(id), id);
    return pieces.every(({ geometry }) => { const size = indexedBox(geometry).getSize(new THREE.Vector3()).toArray().filter((_, i) => i !== axis); return Math.min(...size) > Math.max(...size) * 0.9; });
  }

  note() { return motionNote(this.app.info()?.name, this.plan(), this.anatomy()); }

  /** The meshes of a part, each cut into its copies, in the part's own space. */
  split(group, id) {
    if (this.cuts.has(id)) return this.cuts.get(id);
    group.updateWorldMatrix(true, true);
    const inverse = group.matrixWorld.clone().invert(), pieces = [];
    for (const mesh of meshesOf(group)) for (const piece of splitCopies(mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)))) pieces.push({ geometry: piece.geometry, mesh });
    this.cuts.set(id, pieces);
    return pieces;
  }

  /** Swap moving parts for pieces that can turn around their own centres. Undone by rest(). */
  start() {
    if (this.rigs) return;
    this.rigs = [];
    this.level = 0;
    const partOf = (motion) => this.app.components.find((part) => part.id === motion.id);
    const beating = this.plan().filter((motion) => motion.kind === 'beat').map((motion) => partOf(motion)?.home).filter(Boolean);
    this.heart = beating.reduce((sum, home) => sum.add(home), new THREE.Vector3()).divideScalar(beating.length || 1);
    for (const motion of this.plan()) {
      const group = this.app.geometryById.get(motion.id);
      if (!group) continue;
      const rig = { motion, group, part: partOf(motion), pieces: [], removed: [], glowing: [] };
      this.rigs.push(rig);
      if (motion.kind === 'beat' || motion.kind === 'breathe') continue;
      if (motion.kind === 'glow') {
        for (const mesh of meshesOf(group)) {
          rig.removed.push({ mesh, material: mesh.material });
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map((item) => item.clone()) : mesh.material.clone();
          rig.glowing.push(...[mesh.material].flat().filter((item) => item.emissive));
        }
        for (const material of rig.glowing) material.emissive.setHex(GLOW[motion.colour]);
        continue;
      }
      const middle = motion.pivot && new THREE.Vector3(...motion.pivot).sub(rig.part.home || group.position);
      const hubs = new Map(this.hubs.get(motion.id));
      for (const [index, { geometry, mesh }] of this.split(group, motion.id).entries()) {
        const centre = surfaceCentre(geometry);
        const hinge = hubs.get(index)?.clone() || (middle && !motion.level ? middle.clone() : centre);
        const pivot = new THREE.Group();
        pivot.position.copy(hinge);
        const moving = new THREE.Mesh(geometry, mesh.material);
        moving.position.copy(hinge).negate();
        moving.castShadow = moving.receiveShadow = true;
        moving.userData = { componentId: motion.id, formRig: true };
        pivot.userData.formRig = true;
        pivot.add(moving);
        group.add(pivot);
        rig.pieces.push({ pivot, home: hinge.clone(), centre, middle });
      }
      for (const mesh of new Set(this.split(group, motion.id).map((piece) => piece.mesh))) { rig.removed.push({ mesh, parent: mesh.parent }); mesh.parent.remove(mesh); }
      if (motion.kind === 'slide') this.order(rig);
    }
  }

  /** Copies in a row take their places along the row, so pistons rise in firing order. */
  order({ motion, pieces }) {
    if (pieces.length < 2) { for (const piece of pieces) piece.phase = motion.phases[0]; return; }
    const spans = [0, 1, 2].map((axis) => { const at = pieces.map((piece) => piece.centre.getComponent(axis)); return Math.max(...at) - Math.min(...at); });
    const row = spans.indexOf(Math.max(...spans));
    [...pieces].sort((a, b) => a.centre.getComponent(row) - b.centre.getComponent(row)).forEach((piece, i) => { piece.phase = motion.phases[i % motion.phases.length]; });
  }

  /** Moves the clock on. turns counts how often the main shaft has gone round, for the sound as well. */
  advance(delta, speed, running) {
    this.level = running ? Math.min(1, this.level + delta / 1.2) : 0;
    this.time += delta * speed;
    this.turns += delta * speed * this.level * this.machine.shown;
  }

  /** Runs after the explode step has set each part's position for this frame. */
  tick() {
    if (!this.rigs) return;
    const axis = new THREE.Vector3(), turn = new THREE.Quaternion(), whole = Math.PI * 2;
    for (const { motion, group, part, pieces, glowing } of this.rigs) {
      if (motion.kind === 'spin') {
        const angle = (motion.rps ? this.time * motion.rps : this.turns * motion.turns) % 1 * whole;
        turn.setFromAxisAngle(axis.set(0, 0, 0).setComponent(motion.axis, 1), angle);
        // Pedals go round with the crank but stay level.
        for (const { pivot, centre, middle } of pieces) if (motion.level && middle) pivot.position.copy(centre).sub(middle).applyQuaternion(turn).add(middle); else pivot.quaternion.copy(turn);
      } else if (motion.kind === 'swing') {
        turn.setFromAxisAngle(axis.set(0, 0, 0).setComponent(motion.axis, 1), Math.sin(this.time / motion.period * whole) * motion.angle);
        for (const { pivot } of pieces) pivot.quaternion.copy(turn);
      } else if (motion.kind === 'slide') for (const { pivot, home, phase } of pieces) {
        const at = this.turns * (motion.half ? 0.5 : 1) + phase;
        const shift = motion.half ? -Math.max(0, Math.sin(at * whole)) * motion.reach : motion.reach * (1 - 2 * pistonDrop(at));
        pivot.position.copy(home).setComponent(motion.axis, home.getComponent(motion.axis) + shift);
      } else if (motion.kind === 'glow') for (const material of glowing) material.emissiveIntensity = (0.55 + Math.sin(this.time * 2) * 0.12) * this.level;
      else if (motion.kind === 'beat') {
        const scale = 1 - beatCurve(this.time * 1.1 - motion.phase) * motion.amount;
        group.scale.setScalar(scale);
        // Chambers squeeze toward the middle of the heart, so they stay joined.
        group.position.addScaledVector(axis.copy(part.home).sub(this.heart), scale - 1);
      } else if (motion.kind === 'breathe') group.scale.setScalar(1 + lungs(this.time) * motion.amount);
    }
  }

  /** Put every original mesh back, so saving, exporting and measuring see the untouched model. */
  rest() {
    if (!this.rigs) return;
    for (const { group, pieces, removed } of this.rigs) {
      for (const { pivot } of pieces) { group.remove(pivot); }
      for (const { pivot } of pieces) pivot.children[0].geometry.dispose(); // the graphics copy only
      for (const { mesh, parent, material } of removed) {
        if (parent) parent.add(mesh);
        else { for (const copy of [mesh.material].flat()) copy.dispose(); mesh.material = material; }
      }
      group.scale.setScalar(1);
    }
    this.rigs = null;
  }

  forget() {
    this.rigs = this.motions = null;
    this.cuts = new Map();
    this.hubs = new Map();
    this.machine = machineFor('');
    this.time = this.turns = this.level = this.pistons = 0;
  }
}

const meshesOf = (group) => {
  const meshes = [];
  group.traverse((object) => { if (object.isMesh && !object.userData.isHologramShell && !object.userData.formRig && !object.userData.formHelper) meshes.push(object); });
  return meshes;
};

/** The box around the triangles a piece really uses: pieces of one mesh share its list of points. */
function indexedBox(geometry) {
  const box = new THREE.Box3(), point = new THREE.Vector3(), { position } = geometry.attributes, { index } = geometry;
  for (let i = 0; i < (index ? index.count : position.count); i += 1) box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i));
  return box;
}

/** Up to 1,500 points of a piece, moved by its part's place in the model. */
function pointsOf(geometry, home) {
  const { position } = geometry.attributes, { index } = geometry, count = index ? index.count : position.count, step = Math.max(1, Math.floor(count / 1500)), points = [];
  for (let i = 0; i < count; i += step) { const at = index ? index.getX(i) : i; points.push([position.getX(at) + home[0], position.getY(at) + home[1], position.getZ(at) + home[2]]); }
  return points;
}

function localBox(group) {
  const box = new THREE.Box3();
  if (!group) return box;
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  group.traverse((object) => {
    if (!object.isMesh || object.userData.isHologramShell || object.userData.formHelper) return;
    object.geometry.computeBoundingBox();
    box.union(object.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(object.matrixWorld)));
  });
  return box;
}
