// Works out how each part of a model could move, and moves it. Motion is a teaching illustration:
// what turns, slides or swings is planned in machines.js, and nothing here is a physics simulation.
import * as THREE from 'three';
import { lungs } from './breath.js';
import { machineFor, mightMove, motionNote, pistonDrop, planMotions } from './machines.js';
import { LOOSE, hangOnHubs, stretch } from './rotors.js';
import { findBroadBlades, findRotors, findWheels, insideWheel, turning } from './round.js';
import { isGuess, isUnknown } from '../teacher/names.js';

// Named parts that never turn with a rotor. Any other name, also one in a language FORM does not know, may belong to a blade
// when the shape says so: alike, flat, in one plane and around one hub.
const FIXED = /\b(?:stand|guard|cage|grill|grille|frame|legs?|arms?|housing|case|casing|body|base|roof|doors?|windows?|pillar|tower|mount|bracket|pipe|rod|tail|fins?|skids?|panel|seat|floor|cover|shroud|duct|cable|wire|cord|switch|chains?|lamp|light|bulb|shade|glass)s?(?: \d+)?$/i;

const ROLLING = /\b(?:car|cab|taxi|truck|lorry|van|bus|jeep|suv|vehicle|rover|tractor|loader|dozer|digger|jcb|bike|scooter|moped|rickshaw|tuk|cart|kart|trolley|tram|train|wagon|carriage|chariot|buggy|ambulance|limousine|trailer|roller|mower|cannon|bogie)s?\b/i;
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
  const grid = 1e5 / size, { min } = geometry.boundingBox, place = (value, low) => Math.round((value - low) * grid);
  for (let i = 0; i < position.count; i += 1) {
    const key = (place(position.getX(i), min.x) * 131072 + place(position.getY(i), min.y)) * 131072 + place(position.getZ(i), min.z);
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

/** Movements that came with the design of an object: each part knows its line, its speed and the part that carries it. */
export function designedMotions(components) {
  const named = new Map(components.map((part) => [part.name, part]));
  const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  return components.filter(({ moves }) => moves && (moves.kind === 'ride' ? named.has(moves.on) : vector(moves.axis) && vector(moves.pivot) && Number.isFinite(moves.speed))).map((part) => {
    const { kind, axis = [0, 1, 0], pivot = [0, 0, 0], speed = 0, on = '', range = [0, 0], pulse = false } = part.moves;
    const size = axis.map(Math.abs), wide = Math.min(-range[0], range[1]);
    return {
      id: part.id, designed: true, kind: kind === 'hinge' ? 'swing' : kind, axis: size.indexOf(Math.max(...size)), turns: speed, on: named.get(on)?.id || '',
      line: new THREE.Vector3(...axis).normalize(), about: new THREE.Vector3(...pivot), pulse,
      // A joint inside an arm stays still, because its hydraulic cylinder would have to grow with it. A hand, a head or a turntable is free to turn.
      angle: kind === 'hinge' && wide >= 40 ? Math.min(0.45, wide * 0.0044) : 0,
    };
  });
}

/** Where each designed part is after `spun` seconds: its own turn, then everything that carries it. */
export function placeDesigned(motions, spun, places = new Map()) {
  const byId = new Map(motions.map((motion) => [motion.id, motion])), turn = new THREE.Matrix4();
  const place = (motion, depth) => {
    if (places.has(motion.id)) return places.get(motion.id);
    const own = new THREE.Matrix4(), carrier = depth < 40 && byId.get(motion.on);
    const angle = motion.kind === 'spin' ? (spun * motion.turns % 1) * Math.PI * 2 : motion.angle ? Math.sin(spun * 0.6) * motion.angle : 0;
    if (angle) own.makeTranslation(motion.about).multiply(turn.makeRotationAxis(motion.line, angle)).multiply(new THREE.Matrix4().makeTranslation(-motion.about.x, -motion.about.y, -motion.about.z));
    if (carrier) own.premultiply(place(carrier, depth + 1));
    places.set(motion.id, own);
    return own;
  };
  for (const motion of motions) place(motion, 0);
  return places;
}

const wheelName = /wheel|ty?i?re|\brim/i;
const beatCurve = (t) => { const x = ((t % 1) + 1) % 1; return x < 0.32 ? Math.sin((x / 0.32) * Math.PI) : 0; };
export class Mechanism {
  constructor(app) { this.app = app; this.rigs = null; this.forget(); }

  anatomy() { return this.app.info()?.assembly?.kind === 'reference-anatomy'; }

  plan() {
    if (this.motions) return this.motions;
    const kind = this.kind();
    this.machine = machineFor(kind);
    // The artist's own movement is always better than one worked out from names and shapes.
    const shown = this.anatomy() ? [] : this.app.artistMoves?.() || [];
    if (shown.length) { this.pistons = 0; this.hubs = new Map(); return this.motions = shown.map((id) => ({ id, kind: 'artist' })); }
    const designed = designedMotions(this.app.components);
    if (this.app.components.some((part) => part.moves)) { this.pistons = 0; this.hubs = new Map(); return this.motions = designed; }
    const parts = this.app.components.map((part) => {
      const group = this.app.geometryById.get(part.id);
      const box = localBox(group);
      const measured = { id: part.id, name: part.name, parent: part.parent, size: box.getSize(new THREE.Vector3()).toArray(), center: box.getCenter(new THREE.Vector3()).add(part.home || group.position).toArray() };
      if (this.anatomy() || !group || (!mightMove(part.name) && !this.machine.clock)) return measured;
      // Four wheels in one mesh are measured as one wheel, so they turn on their own axles.
      const pieces = this.split(group, part.id);
      const boxes = pieces.map(({ geometry }) => indexedBox(geometry).getSize(new THREE.Vector3()));
      const largest = boxes.sort((a, b) => b.length() - a.length())[0];
      if (largest) measured.piece = largest.toArray();
      measured.copies = pieces.length || 1;
      const shapes = pieces.map((piece) => this.shapeOf(piece)).filter(Boolean).sort((a, b) => b.radius - a.radius);
      if (shapes[0]?.round || shapes[0]?.blades > 2) measured.round = shapes[0].axis;
      if (pieces.length) measured.axle = pieces.reduce((sum, { geometry }) => sum.add(surfaceCentre(geometry)), new THREE.Vector3()).divideScalar(pieces.length).add(part.home || group.position).toArray();
      return measured;
    });
    this.motions = this.withHubs(this.hang(planMotions(parts, this.anatomy(), kind)));
    this.pistons = parts.filter((part) => /\bpistons?$/i.test(part.name) && this.motions.some((motion) => motion.id === part.id)).reduce((sum, part) => sum + part.copies, 0);
    if (!this.anatomy()) { const seen = this.byShape(); this.motions = this.withHubs([...this.motions, ...seen]); }
    if (!this.anatomy()) this.motions.push(...this.riders(this.motions));
    // A parts diagram does not have its rods in the right places, so nothing slides there.
    if (this.app.info()?.assembly?.recognisable === false) this.motions = this.motions.filter((motion) => motion.kind !== 'slide');
    return this.motions;
  }

  /** What this object is, in words FORM knows: its own name, or the kind FORM found it to be. */
  kind() {
    const info = this.app.info(), name = info?.name || '', made = info?.assembly?.kind === 'artist-model' && info.assembly.title;
    const own = [name, info?.assembly?.closest].filter(Boolean).find((item) => { const machine = machineFor(item); return machine.known || machine.still; });
    // An artist's title may be a pet's name or a place, so it only counts when it names a machine.
    return own || (made && machineFor(made).known ? made : name);
  }

  /** True for models FORM did not lay out itself, whose names and shapes can disagree. */
  foreign() { const kind = this.app.info()?.assembly?.kind; return kind !== 'cad-assembly' && kind !== 'reference-anatomy'; }

  shapeOf(piece, likely) {
    if (likely) return turning(piece.geometry, likely);
    if (piece.shape === undefined) piece.shape = turning(piece.geometry);
    return piece.shape;
  }

  /** Wheels and rotors that nobody named, found from their shape. Only in models FORM did not lay out itself. */
  byShape() {
    this.found = '';
    const { machine } = this;
    if (!this.foreign() || machine.still) return [];
    // An engine by itself has round caps and pulleys, but it does not roll on them.
    const loose = machine.engine && /\b(?:engine|motor)s?$/i.test((this.app.info()?.name || '').trim());
    const rolls = !loose && machine.known ? !!(machine.road || machine.pedals) : !loose, flies = /propeller|rotor|blade|fan/i.test(String(machine.main));
    if (!rolls && !flies) return [];
    const busy = new Set(this.motions.map((motion) => motion.id)), pieces = [], boxes = [];
    let budget = 1500000;
    for (const part of this.app.components) {
      const group = this.app.geometryById.get(part.id);
      if (!group || part.userHidden) continue;
      const home = part.home || group.position, box = localBox(group).translate(home);
      const size = box.getSize(new THREE.Vector3());
      boxes.push({ box, size });
      const count = meshesOf(group).reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3, 0);
      budget -= count;
      if (budget < 0) continue;
      this.split(group, part.id).forEach((piece, index) => {
        const shape = this.shapeOf(piece);
        pieces.push({ id: part.id, part, index, geometry: piece.geometry, home, low: indexedBox(piece.geometry).min.y + home.y, shape: shape && { ...shape, centre: shape.centre.clone().add(home) } });
      });
    }
    // A flat floor, or a room built around the object for its picture, is not part of the object.
    const spans = boxes.map(({ size }) => size.length()).sort((a, b) => a - b), usual = spans[Math.floor(spans.length * 0.75)] || 0;
    const whole = new THREE.Box3();
    for (const { box, size } of boxes) if (size.y > Math.max(size.x, size.z) * 0.02 && (boxes.length < 6 || size.length() < usual * 3)) whole.union(box);
    if (whole.isEmpty()) return [];
    const height = whole.max.y - whole.min.y, moving = new Map();
    const wheelish = (part) => /wheel|ty?i?re|\brim/i.test(part?.name || '');
    const add = (piece, turns) => {
      // A part somebody named knows better than its shape: a named stand, guard or housing stays still.
      if (busy.has(piece.id) || (!isUnknown(piece.part) && !isGuess(piece.part) && FIXED.test(piece.part.name))) return;
      const motion = moving.get(piece.id) || { id: piece.id, kind: 'spin', axis: piece.shape.axis, turns, only: new Map() };
      motion.only.set(piece.index, turns);
      moving.set(piece.id, motion);
    };
    if (rolls) {
      let wheels = findWheels(pieces, whole.min.y, height);
      // A camera lens is as round as a wheel. When FORM does not know that a thing rolls, its name or a part's name has to say so.
      if (!machine.known && !ROLLING.test(this.app.info()?.name || '') && !this.app.components.some(wheelish)) wheels = [];
      const widest = Math.max(0, ...wheels.map(([wheel]) => wheel.shape.radius));
      const named = this.motions.find((motion) => motion.kind === 'spin' && wheelish(this.app.components.find((part) => part.id === motion.id)));
      // Every wheel rolls over the same ground, so the shapes set the speeds, also for wheels with a name.
      const replaced = new Set(wheels.flat().filter((piece) => busy.has(piece.id) && wheelish(piece.part)).map((piece) => piece.id));
      this.motions = this.motions.filter((motion) => !replaced.has(motion.id));
      replaced.forEach((id) => busy.delete(id));
      for (const set of wheels) set.push(...insideWheel(set[0], pieces.filter((piece) => !set.includes(piece))));
      for (const set of wheels) for (const piece of set) add(piece, (named?.turns || machine.road || 1) * Math.min(4, widest / set[0].shape.radius));
      if ([...moving.keys()].some((id) => !replaced.has(id))) this.found = 'wheels';
    }
    if (flies && !this.motions.some((motion) => motion.kind === 'spin')) {
      const before = moving.size;
      // A square foot is as even as a rotor with four blades, so what somebody named as fixed is left out first.
      const free = pieces.filter((piece) => !busy.has(piece.id) && !(FIXED.test(piece.part.name) && !isGuess(piece.part)));
      const slim = findRotors(free, height);
      this.broad = !slim.length;
      for (const { items, pivot, way } of slim.length ? slim : findBroadBlades(free, height)) for (const piece of items) {
        const axis = [0, 1, 2].reduce((top, i) => (Math.abs(way.getComponent(i)) > Math.abs(way.getComponent(top)) ? i : top), 0), home = piece.part.home || this.app.geometryById.get(piece.id).position;
        const motion = moving.get(piece.id) || { id: piece.id, kind: 'spin', axis, turns: 1, only: new Map() };
        motion.only.set(piece.index, 1);
        moving.set(piece.id, motion);
        this.hubs.set(piece.id, [...(this.hubs.get(piece.id) || []), [piece.index, pivot.clone().sub(home), way.getComponent(axis) < 0 ? way.clone().negate() : way]]);
      }
      if (moving.size > before) this.found = this.found ? 'wheels and blades' : 'blades';
    }
    return [...moving.values()];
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
    return motions.filter((motion) => !motion.unsure && !(this.foreign() && !this.steady(motion, partOf.get(motion.id))));
  }

  /** What joins the blades to the hub turns with them: holders set around the hub as often as there are blades. */
  withHubs(motions) {
    const rotors = new Map();
    for (const motion of motions) for (const [index, pivot] of this.hubs.get(motion.id) || []) {
      const part = this.app.components.find((item) => item.id === motion.id), home = part.home || this.app.geometryById.get(motion.id).position;
      const centre = pivot.clone().add(home), key = centre.toArray().map((value) => value.toFixed(3)).join();
      const blade = surfaceCentre(this.split(this.app.geometryById.get(motion.id), motion.id)[index].geometry).add(home);
      const rotor = rotors.get(key) || { centre, motion, count: 0, reach: 0 };
      rotor.count += 1;
      rotor.reach = Math.max(rotor.reach, blade.distanceTo(centre));
      rotors.set(key, rotor);
    }
    // Broad blades sit on the hub itself. What stands around them in a ring is the cage.
    if (this.broad) return motions;
    const busy = new Set(motions.map((motion) => motion.id)), added = new Map();
    for (const { centre, motion, count, reach } of rotors.values()) {
      if (count < 2) continue;
      const rings = new Map();
      for (const part of this.app.components) {
        const group = this.app.geometryById.get(part.id);
        if (busy.has(part.id) || !group) continue;
        const home = part.home || group.position;
        if (localBox(group).getSize(new THREE.Vector3()).length() > reach * 12) continue;
        this.split(group, part.id).forEach(({ geometry }, index) => {
          const away = surfaceCentre(geometry).add(home).sub(centre), along = away.getComponent(motion.axis), across = away.clone().setComponent(motion.axis, 0).length();
          if (across < reach * 0.05 || across > reach * 6 || Math.abs(along) > reach) return;
          const ring = [...rings.values()].find((item) => Math.abs(item.across - across) < across * 0.06 && Math.abs(item.along - along) < across * 0.06) || { across, along, items: [], sum: new THREE.Vector3() };
          ring.items.push({ id: part.id, index, pivot: centre.clone().sub(home) });
          ring.sum.add(away.setComponent(motion.axis, 0));
          rings.set(`${ring.across},${ring.along}`, ring);
        });
      }
      for (const ring of rings.values()) {
        if (ring.items.length % count || ring.sum.length() > ring.items.length * ring.across * 0.04) continue;
        for (const { id, index, pivot } of ring.items) {
          const own = added.get(id) || { id, kind: 'spin', axis: motion.axis, turns: motion.turns, only: new Map() };
          own.only.set(index, motion.turns);
          added.set(id, own);
          this.hubs.set(id, [...(this.hubs.get(id) || []), [index, pivot]]);
        }
      }
    }
    return [...motions, ...added.values()];
  }

  /** What sits around the rim of a big upright wheel goes round with it. The cabins of a Ferris wheel hang level, buckets are fixed to it. */
  riders(motions) {
    const busy = new Set(motions.map((motion) => motion.id)), found = [];
    const free = this.app.components.filter((part) => !busy.has(part.id) && this.app.geometryById.get(part.id)).map((part) => {
      const box = localBox(this.app.geometryById.get(part.id));
      return { part, size: box.getSize(new THREE.Vector3()).length(), centre: box.getCenter(new THREE.Vector3()).add(part.home || this.app.geometryById.get(part.id).position) };
    });
    if (free.length < 5) return found;
    for (const motion of motions) {
      if (motion.kind !== 'spin' || motion.axis === 1 || motion.level) continue;
      const wheel = this.app.components.find((part) => part.id === motion.id), home = wheel.home || this.app.geometryById.get(motion.id).position;
      const shape = this.split(this.app.geometryById.get(motion.id), motion.id).map((piece) => this.shapeOf(piece)).filter(Boolean).sort((a, b) => b.radius - a.radius)[0];
      if (!shape) continue;
      const hub = shape.centre.clone().add(home);
      const near = free.filter((item) => {
        const away = item.centre.clone().sub(hub), along = Math.abs(away.getComponent(motion.axis));
        item.away = away.setComponent(motion.axis, 0);
        item.across = away.length();
        return !busy.has(item.part.id) && item.size < shape.radius * 0.8 && along < shape.radius * 0.6 && item.across > shape.radius * 0.6 && item.across < shape.radius * 1.4;
      });
      const alike = near.map((one) => near.filter((item) => Math.abs(item.size / one.size - 1) < 0.25 && Math.abs(item.across / one.across - 1) < 0.15)).sort((a, b) => b.length - a.length)[0] || [];
      const lean = alike.reduce((sum, item) => sum.add(item.away), new THREE.Vector3()).length();
      if (alike.length < 5 || lean > alike.reduce((sum, item) => sum + item.across, 0) * 0.15) continue;
      const hangs = /ferris|\b(?:big|giant|observation|sky) wheel|london eye/i.test(this.app.info()?.name || '') || alike.filter(({ part }) => /cabin|carriage|gondola|capsule|\bpod|basket|\bseat|\bcar\b/i.test(part.name)).length * 2 > alike.length;
      // A ring of bolts may as well belong to the housing, so only what is known to sit on a wheel turns with it.
      if (!hangs && !alike.every(({ part }) => /bucket|paddle|vane|scoop|\bcup|spoke|blade|float/i.test(part.name))) continue;
      for (const { part, away } of alike) {
        busy.add(part.id);
        found.push({ id: part.id, kind: 'spin', axis: motion.axis, turns: motion.turns, ...(hangs ? { rides: away.clone() } : {}) });
        if (!hangs) this.hubs.set(part.id, this.split(this.app.geometryById.get(part.id), part.id).map((_, index) => [index, hub.clone().sub(part.home || this.app.geometryById.get(part.id).position)]));
      }
    }
    return found;
  }

  /** Whether a movement planned from a name fits the shape of the part. Turning must not make it wobble. */
  steady(motion, part) {
    if (motion.kind === 'glow') return !isGuess(part);
    if (motion.kind !== 'spin') return !isGuess(part);
    if (motion.pivot || this.hubs.has(motion.id)) return !isGuess(part);
    const likely = new THREE.Vector3().setComponent(motion.axis, 1);
    const shapes = this.split(this.app.geometryById.get(motion.id), motion.id).map((piece) => piece.shape || (piece.shape = this.shapeOf(piece, likely)));
    const only = new Map();
    // Rotors are easy to see in a shape and are often guessed wrongly, so a guessed rotor is left to byShape().
    if (isGuess(part) && /rotor|blade|prop|fan|impeller|turbine|hub/i.test(part.name)) return false;
    const spoked = /wheel|ty?i?re|\brim|rotor|blade|prop|fan|impeller|turbine|gear|sprocket|cog|pulley|knob|valve/i.test(part.name);
    const fits = (shape) => shape && (shape.round || spoked) && (!isGuess(part) || (shape.width < shape.radius * 1.7 && !(wheelName.test(part.name) && shape.axis === 1)));
    shapes.forEach((shape, index) => { if (fits(shape)) only.set(index, motion.turns); });
    // One round bolt head among many other pieces does not make a guessed "shaft" true.
    const reach = Math.max(0, ...[...only.keys()].map((index) => shapes[index].radius * 2)), span = localBox(this.app.geometryById.get(motion.id)).getSize(new THREE.Vector3());
    if (isGuess(part) && !spoked && only.size * 2 < shapes.length && reach < Math.max(...span.toArray()) * 0.2) return false;
    // Some of its pieces may be fixed, such as the bracket that came with a wheel.
    if (only.size && only.size < shapes.length) motion.only = only;
    return only.size > 0 || (!isGuess(part) && /crank|cam ?shaft/i.test(part.name));
  }

  note() {
    if (this.plan().some((motion) => motion.designed)) return 'FORM planned these movements when it drew the object. The speeds are chosen so you can see them, and this is not a physics simulation.';
    const motions = this.plan(), { machine } = this, nameOf = (motion) => String(this.app.components.find((part) => part.id === motion.id)?.name);
    // A figure for the crankshaft says nothing about a model where only the wheels turn.
    const measured = !machine.main || motions.some((motion) => motion.kind === 'slide' || machine.main.test(nameOf(motion))) || (/blades/.test(this.found) && /blade|prop|rotor/i.test(machine.main.source));
    const turns = motions.some((motion) => motion.kind === 'spin' && !motion.rps);
    const note = turns && machine.known && !measured ? 'The speed is chosen so you can see it. It is not the real speed.' : motionNote(this.app.info()?.name, motions, this.anatomy(), this.kind(), !this.found);
    return this.found ? `FORM found the ${this.found} from their shape. ${note}` : note;
  }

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
      if (motion.designed) {
        rig.place = group.position.clone();
        if (motion.pulse) for (const mesh of meshesOf(group)) {
          rig.removed.push({ mesh, material: mesh.material });
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map((item) => item.clone()) : mesh.material.clone();
          rig.glowing.push(...[mesh.material].flat().filter((item) => item.emissive?.getHex()).map((item) => ({ item, usual: item.emissiveIntensity })));
        }
        continue;
      }
      if (motion.kind === 'beat' || motion.kind === 'breathe' || motion.kind === 'artist') continue;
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
      const hubs = new Map((this.hubs.get(motion.id) || []).map(([index, pivot, line]) => [index, { pivot, line }]));
      for (const [index, piece] of this.split(group, motion.id).entries()) {
        const { geometry, mesh } = piece, centre = surfaceCentre(geometry);
        // Artists tilt things. The shape says exactly which line it turns around.
        const own = motion.kind === 'spin' && !motion.pivot && !hubs.has(index) && piece.shape;
        const way = own && Math.abs(own.way.getComponent(motion.axis)) > 0.8 ? own.way : hubs.get(index)?.line || null;
        const hinge = hubs.get(index)?.pivot.clone() || (middle && !motion.level ? middle.clone() : centre);
        const pivot = new THREE.Group();
        pivot.position.copy(hinge);
        const moving = new THREE.Mesh(geometry, mesh.material);
        moving.position.copy(hinge).negate();
        moving.castShadow = moving.receiveShadow = true;
        moving.userData = { componentId: motion.id, formRig: true };
        pivot.userData.formRig = true;
        pivot.add(moving);
        group.add(pivot);
        rig.pieces.push({ pivot, home: hinge.clone(), centre, middle, way, still: motion.only && !motion.only.has(index), turns: motion.only?.get(index) });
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
    this.spun += delta * speed * this.level;
    this.turns += delta * speed * this.level * this.machine.shown;
  }

  /** Runs after the explode step has set each part's position for this frame. */
  tick() {
    if (!this.rigs) return;
    const axis = new THREE.Vector3(), turn = new THREE.Quaternion(), whole = Math.PI * 2;
    const places = this.rigs[0]?.motion.designed ? placeDesigned(this.rigs.map(({ motion }) => (this.held?.has(motion.id) ? { ...motion, turns: 0, angle: 0 } : motion)), this.spun) : null;
    for (const rig of this.rigs) {
      const { motion, group, part, pieces, glowing } = rig;
      if (places) {
        // The explode step has just put the part at its home plus a shift. The shift stays, the home moves.
        const home = part.home, way = places.get(motion.id);
        rig.place.copy(group.position);
        group.position.sub(home).add(axis.copy(home).applyMatrix4(way));
        group.quaternion.setFromRotationMatrix(way);
        for (const { item, usual } of glowing) item.emissiveIntensity = usual * (1 + Math.sin(this.time * 1.6) * 0.22 * this.level);
        continue;
      }
      if (this.held?.has(motion.id)) continue;
      if (motion.kind === 'spin') {
        // Pedals go round with the crank but stay level.
        for (const { pivot, home, centre, middle, way, still, turns } of pieces) {
          if (still) continue;
          const angle = (motion.rps ? this.time * motion.rps : this.turns * (turns ?? motion.turns)) % 1 * whole;
          turn.setFromAxisAngle(way || axis.set(0, 0, 0).setComponent(motion.axis, 1), angle);
          if (motion.rides) pivot.position.copy(motion.rides).applyQuaternion(turn).sub(motion.rides).add(home);
          else if (motion.level && middle) pivot.position.copy(centre).sub(middle).applyQuaternion(turn).add(middle); else pivot.quaternion.copy(turn);
        }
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
    for (const { group, pieces, removed, place } of this.rigs) {
      if (place) { group.position.copy(place); group.quaternion.identity(); }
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
    this.held = null;
    this.rigs = this.motions = null;
    this.cuts = new Map();
    this.hubs = new Map();
    this.machine = machineFor('');
    this.found = '';
    this.broad = false;
    this.time = this.spun = this.turns = this.level = this.pistons = 0;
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
    // Point by point: the box of a tilted mesh is larger than the mesh.
    const { position } = object.geometry.attributes, place = inverse.clone().multiply(object.matrixWorld), point = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(place));
  });
  return box;
}
