// Works out how each part of a model could move, and moves it. Motion is a teaching illustration:
// it comes from part names and shapes, not from a physics simulation.
import * as THREE from 'three';

const FIXED = /\b(stator|housing|case|casing|guard|cage|shield|cover|frame|fork|mount|bracket|support|bearing|holder|seat|arch|body|box|stand|plate|cap|cowl|nacelle|duct|manifold|guide|vanes?|hub cap|steering|base|key|reduction housing|belt)\b/i;
const SPIN = /\b(rotor|armature|fans?|blades?|propellers?|impellers?|wheels?|tires?|tyres?|gears?|sprockets?|pinions?|shafts?|crankshaft|camshaft|cranks?|crankset|axles?|turbines?|chuck|drill bit|bit|casters?|beater bar|spinner|compressors?|pulleys?|flywheel|agitator|brush roll|roller|cassette|chainrings?|burrs?|discs?|rotors|hub|spindle|commutator)\b/i;
const SLIDE = /\b(pistons?|plungers?|rams?|needle|needle bar|connecting rods?|ejector|pump rod|valve stems?|shock absorbers?|damper|lifter|carriage)\b/i;
const GLOW = /\b(heating elements?|heater|filament|bulb|lamp|led|fuel rods?|fuel assemblies|reactor core|core|combustion chamber|combustor|burner|magnetron|battery|battery pack)\b/i;
const ELECTRIC = /\b(batter\w*|led)\b/i;
const HEART = /\b(atrium|ventricle|auricle|heart|papillary|myocardi\w*|interventricular|appendage|valve|coronary|cardiac|marginal vein)\b/i;
const VESSEL = /\b(aorta|artery|arteries|vein|veins|vena|trunk|pulmonary)\b/i;
const LUNG = /\b(lungs?|bronch\w*|lobe of (the )?(left|right) lung|diaphragm)\b/i;
const LONG = /\b(shafts?|crankshaft|camshaft|axles?|spindle|chuck|drill bit|roller|brush roll|rotor|armature)\b/i;

const spread = (a, b) => Math.min(a, b) / Math.max(a, b, 1e-9);

/** The axis a part turns around, from its bounding size: the other two sides are alike. */
export function spinAxis(size, name = '') {
  const order = [0, 1, 2].sort((a, b) => size[a] - size[b]);
  const [thin, middle, long] = order;
  if (size[thin] < size[middle] * 0.72 && spread(size[middle], size[long]) > 0.7) return thin;
  if (LONG.test(name) || size[long] > size[middle] * 1.5) return long;
  return [0, 1, 2].map((axis) => {
    const [a, b] = [0, 1, 2].filter((other) => other !== axis);
    return { axis, score: spread(size[a], size[b]) };
  }).sort((a, b) => b.score - a.score)[0].axis;
}

/** parts: [{ id, name, size: [x, y, z], center: [x, y, z] }]. Returns one motion for each part that moves. */
export function planMotions(parts, anatomy = false) {
  const motions = [];
  for (const part of parts) {
    const { id, name } = part;
    if (anatomy) {
      if (HEART.test(name)) motions.push({ id, kind: 'beat', phase: /atri|auric|appendage/i.test(name) ? 0 : 0.16, amount: 0.055 });
      else if (LUNG.test(name)) motions.push({ id, kind: 'breathe', amount: 0.035 });
      else if (VESSEL.test(name)) motions.push({ id, kind: 'beat', phase: 0.24, amount: 0.012 });
      continue;
    }
    if (GLOW.test(name) && !/housing|holder|cover|case|barrel|shroud/i.test(name)) motions.push({ id, kind: 'glow' });
    else if (SLIDE.test(name) && !/housing|cylinder/i.test(name)) motions.push({ id, kind: 'slide', axis: part.size.indexOf(Math.max(...part.size)), amount: 0.16 });
    else if (/\bvalves\b/i.test(name)) motions.push({ id, kind: 'slide', axis: part.size.indexOf(Math.max(...part.size)), amount: 0.1 });
    else if (SPIN.test(name) && !FIXED.test(name)) motions.push({ id, kind: 'spin', axis: spinAxis(part.size, name), speed: 1 });
  }
  // Parts on one centre line turn together. Others turn faster when smaller, as a drive would.
  const spinning = motions.filter((motion) => motion.kind === 'spin');
  const lines = [];
  for (const motion of spinning) {
    const part = parts.find((item) => item.id === motion.id);
    const across = [0, 1, 2].filter((axis) => axis !== motion.axis);
    const radius = Math.max(...across.map((axis) => part.size[axis])) / 2;
    let line = lines.find((item) => item.axis === motion.axis && Math.hypot(...across.map((axis) => part.center[axis] - item.center[axis])) < Math.max(radius, item.radius) * 0.15);
    if (!line) lines.push(line = { axis: motion.axis, center: part.center, radius: 0, motions: [], gear: false });
    line.radius = Math.max(line.radius, radius);
    line.gear ||= /gear|pinion/i.test(part.name);
    line.motions.push(motion);
  }
  const main = [...lines].sort((a, b) => b.motions.length - a.motions.length || b.radius - a.radius)[0];
  lines.forEach((line, index) => {
    const ratio = line === main ? 1 : Math.min(2.5, Math.max(0.4, main.radius / line.radius));
    for (const motion of line.motions) motion.speed = ratio * (line !== main && line.gear && index % 2 ? -1 : 1);
  });
  return motions;
}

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
  constructor(app) { this.app = app; this.rigs = null; this.motions = null; this.time = 0; }

  plan() {
    if (this.motions) return this.motions;
    const parts = this.app.components.map((part) => {
      const group = this.app.geometryById.get(part.id);
      const box = localBox(group);
      const size = box.getSize(new THREE.Vector3()).toArray();
      return { id: part.id, name: part.name, size, center: box.getCenter(new THREE.Vector3()).add(part.home || group.position).toArray() };
    });
    const info = this.app.info();
    this.motions = planMotions(parts, info?.assembly?.kind === 'reference-anatomy');
    return this.motions;
  }

  /** Swap moving parts for pieces that can turn around their own centres. Undone by rest(). */
  start() {
    if (this.rigs) return;
    this.rigs = [];
    const beating = this.plan().filter((motion) => motion.kind === 'beat').map((motion) => this.app.components.find((part) => part.id === motion.id)?.home).filter(Boolean);
    this.heart = beating.reduce((sum, home) => sum.add(home), new THREE.Vector3()).divideScalar(beating.length || 1);
    for (const motion of this.plan()) {
      const group = this.app.geometryById.get(motion.id);
      if (!group) continue;
      const rig = { motion, group, part: this.app.components.find((part) => part.id === motion.id), pieces: [], removed: [], glowing: [] };
      this.rigs.push(rig);
      if (motion.kind === 'beat' || motion.kind === 'breathe') continue;
      group.updateWorldMatrix(true, true);
      const inverse = group.matrixWorld.clone().invert();
      const meshes = [];
      group.traverse((object) => { if (object.isMesh && !object.userData.isHologramShell && !object.userData.formRig && !object.userData.formHelper) meshes.push(object); });
      for (const mesh of meshes) {
        if (motion.kind === 'glow') {
          rig.removed.push({ mesh, material: mesh.material });
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map((item) => item.clone()) : mesh.material.clone();
          rig.glowing.push(...[mesh.material].flat().filter((item) => item.emissive));
          continue;
        }
        const matrix = inverse.clone().multiply(mesh.matrixWorld);
        const baked = mesh.geometry.clone().applyMatrix4(matrix);
        splitCopies(baked).forEach((piece, copy) => {
          const centre = surfaceCentre(piece.geometry);
          const pivot = new THREE.Group();
          pivot.position.copy(centre);
          const moving = new THREE.Mesh(piece.geometry, mesh.material);
          moving.position.copy(centre).negate();
          moving.castShadow = moving.receiveShadow = true;
          moving.userData = { componentId: motion.id, formRig: true };
          pivot.userData.formRig = true;
          pivot.add(moving);
          group.add(pivot);
          rig.pieces.push({ pivot, home: centre.clone(), copy });
        });
        rig.removed.push({ mesh, parent: mesh.parent });
        mesh.parent.remove(mesh);
      }
      if (motion.kind === 'slide') rig.travel = localBox(group).getSize(new THREE.Vector3()).getComponent(motion.axis) * motion.amount;
    }
  }

  /** Runs after the explode step has set each part's position for this frame. */
  tick(delta, speed = 1) {
    if (!this.rigs) return;
    this.time += delta * speed;
    const axis = new THREE.Vector3();
    for (const { motion, group, part, pieces, glowing, travel } of this.rigs) {
      if (motion.kind === 'spin') for (const { pivot } of pieces) pivot.quaternion.setFromAxisAngle(axis.set(0, 0, 0).setComponent(motion.axis, 1), this.time * 2.4 * motion.speed);
      else if (motion.kind === 'slide') for (const { pivot, home, copy } of pieces) pivot.position.copy(home).setComponent(motion.axis, home.getComponent(motion.axis) + Math.sin(this.time * 4 + copy * Math.PI * 0.75) * travel);
      else if (motion.kind === 'glow') for (const material of glowing) { material.emissive.setHex(ELECTRIC.test(part.name) ? 0x2fbf71 : 0xff5a1c); material.emissiveIntensity = 0.45 + Math.sin(this.time * 3) * 0.3; }
      else if (motion.kind === 'beat') {
        const scale = 1 - beatCurve(this.time * 1.1 - motion.phase) * motion.amount;
        group.scale.setScalar(scale);
        // Chambers squeeze toward the middle of the heart, so they stay joined.
        group.position.addScaledVector(axis.copy(part.home).sub(this.heart), scale - 1);
      } else if (motion.kind === 'breathe') group.scale.setScalar(1 + Math.sin(this.time * 1.4) * motion.amount);
    }
  }

  /** Put every original mesh back, so saving, exporting and measuring see the untouched model. */
  rest() {
    if (!this.rigs) return;
    for (const { group, pieces, removed } of this.rigs) {
      for (const { pivot } of pieces) { group.remove(pivot); pivot.children[0].geometry.dispose(); }
      for (const { mesh, parent, material } of removed) {
        if (parent) parent.add(mesh);
        else { for (const copy of [mesh.material].flat()) copy.dispose(); mesh.material = material; }
      }
      group.scale.setScalar(1);
    }
    this.rigs = null;
  }

  forget() { this.rigs = null; this.motions = null; this.time = 0; }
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
