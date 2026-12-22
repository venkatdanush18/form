// Dots that travel from part to part while a step is explained, in the order the step names them.
// The colour says what is passed on. It is a drawing of the explanation, not a simulation.
import * as THREE from 'three';

/** Parts that hold, cover or measure are not on the way from what goes in to what comes out. */
const HOLDS = /\b(housing|frame|tower|foundation|base|body|case|casing|nacelle|cover|guard|grille|bolts?|bearings?|stand|feet|foot|badge|chassis|seat|mount|bracket|handle|grips?|sensor|anemometer|brake|yaw|buttons?|key|plate|shell|panel|door|window|spring|fins?|wall|roof)\b/i;
const CARRIES = [
  ['electricity', '#ffd75e', /\b(generator|alternator|transformer|cables?|cord|wir(?:e|ing)|batter(?:y|ies)|plug|magnetron|windings?|stator|capacitor|circuit|inverter|power lines?|transmission)\b/i],
  ['water', '#5fb4ff', /\b(penstocks?|intake towers?|water|pump|reservoir|coolant|spillways?|outlet)\b/i],
  ['fuel', '#ffab5e', /\b(fuel|carburet\w*|injector)\b/i],
  ['heat', '#ff7a5c', /\b(heating elements?|combust\w*|burner|reactor core|core|boiler|steam|exhaust\w*|filament)\b/i],
  ['air', '#c9f1ff', /\b(air|compressors?|fans?|propellers?|impellers?|blades)\b/i],
];
const LONG = /\b(cables?|cord|wire|pipes?|penstocks?|hose|duct|tube|shafts?|chain|belt|exhaust)\b/i;
const DOTS = 12;

export const holds = (name) => HOLDS.test(name);
/** What leaves a part for the next one. A turning or sliding part hands on its movement. */
export function carried(name, moves) {
  if (moves && !/\b(generator|alternator|compressors?)\b/i.test(name)) return ['movement', '#ffffff'];
  const found = CARRIES.find(([, , pattern]) => pattern.test(name));
  return found ? found.slice(0, 2) : ['movement', '#ffffff'];
}

/** The parts the dots run through for one step: the last working part before it, then its own. */
export function chain(steps, index, nameOf) {
  const working = (step) => (step?.parts || []).filter((id) => nameOf(id) && !HOLDS.test(nameOf(id)));
  const own = working(steps[index]).slice(0, 4);
  if (!own.length) return [];
  for (let at = index - 1; at >= 0; at -= 1) {
    const before = working(steps[at]).filter((id) => !own.includes(id));
    if (before.length) return [before.at(-1), ...own];
  }
  return own;
}

export class Pass {
  constructor(app) { this.app = app; this.mesh = null; this.links = []; this.carries = []; this.at = 0; }

  clear() { if (this.mesh) { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); } this.mesh = null; this.links = []; this.carries = []; }

  /** ids in order; boxOf gives a part's box in the world; stream is air or water through the first part. */
  show(ids, boxOf, moves, stream = null, carry = null) {
    this.clear();
    const { app } = this, parts = ids.map((id) => app.components.find((part) => part.id === id)).filter(Boolean);
    app.modelRoot.updateWorldMatrix(true, true);
    const local = (point, part) => { const group = app.geometryById.get(part.id); return { group, point: group.worldToLocal(point.clone()) }; };
    const stops = parts.map((part) => {
      const box = boxOf([part.id]), size = box.getSize(new THREE.Vector3()).toArray(), centre = box.getCenter(new THREE.Vector3());
      const axis = size.indexOf(Math.max(...size));
      const ends = LONG.test(part.name) && size[axis] > 3 * [...size].sort((a, b) => b - a)[1] ? [-1, 1].map((side) => centre.clone().setComponent(axis, centre.getComponent(axis) + side * size[axis] * 0.48)) : null;
      return { part, centre, ends };
    });
    const add = (a, b, colour, spread = 0) => {
      // Short ways get fewer dots, so they stay dots and do not run together.
      const far = a.group.localToWorld(a.point.clone()).distanceTo(b.group.localToWorld(b.point.clone()));
      this.links.push({ a, b, colour: new THREE.Color(colour), spread, dots: spread ? DOTS : Math.max(2, Math.min(DOTS, Math.round(far / near * 9))) });
    };
    const near = Math.max(1e-6, boxOf(ids).getSize(new THREE.Vector3()).length());
    let last = null;
    if (stream && stops.length) {
      const [first] = stops, size = boxOf([first.part.id]).getSize(new THREE.Vector3()), reach = Math.max(size.x, size.y, size.z);
      const along = new THREE.Vector3().setComponent(stream.axis, stream.towards);
      const [from, to] = stream.out ? [first.centre, first.centre.clone().addScaledVector(along, reach * 0.9)] : [first.centre.clone().addScaledVector(along, -reach * 0.9), first.centre];
      for (let ring = 0; ring < 4; ring += 1) add(local(from, first.part), local(to, first.part), stream.colour, reach * (0.12 + 0.11 * ring));
      this.carries.push(stream.what);
    }
    for (const stop of stops) {
      const [what, colour] = last ? carry || carried(last.part.name, moves.has(last.part.id)) : [];
      let entry = stop.centre, exit = stop.centre;
      if (stop.ends) {
        const start = last?.exit || stops[stops.indexOf(stop) + 1]?.centre || stop.centre;
        [entry, exit] = stop.ends[0].distanceTo(start) <= stop.ends[1].distanceTo(start) ? stop.ends : [...stop.ends].reverse();
        if (!last && stops.length > 1) [entry, exit] = [exit, entry];
      }
      if (last && last.exit.distanceTo(entry) > 1e-6) { add(local(last.exit, last.part), local(entry, stop.part), colour); this.carries.push(what); }
      if (stop.ends) { const [inside, tint] = carry || carried(stop.part.name, moves.has(stop.part.id)); add(local(entry, stop.part), local(exit, stop.part), tint); if (carry || !moves.has(stop.part.id)) this.carries.push(inside); }
      last = { part: stop.part, exit };
    }
    this.carries = [...new Set(this.carries)];
    if (!this.links.length) return;
    const count = this.links.length * DOTS, geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.links.forEach((link, i) => { for (let k = 0; k < DOTS; k += 1) link.colour.toArray(geometry.attributes.color.array, (i * DOTS + k) * 3); });
    const material = new THREE.PointsMaterial({ size: 6 * Math.min(2, devicePixelRatio || 1), sizeAttenuation: false, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, map: disc() });
    this.mesh = new THREE.Points(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
    this.mesh.userData.formHelper = true;
    app.modelRoot.add(this.mesh);
    this.tick(0);
  }

  tick(delta) {
    if (!this.mesh) return;
    this.at += delta;
    const { array } = this.mesh.geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), root = this.app.modelRoot;
    this.links.forEach((link, i) => {
      // Ends are kept with their parts, so the dots stay right when the model is taken apart.
      root.worldToLocal(link.a.group.localToWorld(a.copy(link.a.point)));
      root.worldToLocal(link.b.group.localToWorld(b.copy(link.b.point)));
      side.subVectors(b, a).normalize();
      up.set(Math.abs(side.y) > 0.9 ? 1 : 0, Math.abs(side.y) > 0.9 ? 0 : 1, 0).cross(side).normalize();
      side.cross(up);
      for (let k = 0; k < DOTS; k += 1) {
        const t = ((k % link.dots) / link.dots + this.at * 0.42) % 1, turn = k * 2.399 + i * 1.3, away = link.spread / (root.scale.x || 1) * Math.sqrt(((k * 7) % DOTS + 0.5) / DOTS), j = (i * DOTS + k) * 3;
        for (let c = 0; c < 3; c += 1) array[j + c] = a.getComponent(c) * (1 - t) + b.getComponent(c) * t + (up.getComponent(c) * Math.cos(turn) + side.getComponent(c) * Math.sin(turn)) * away;
      }
    });
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

let picture = null;
function disc() {
  if (picture) return picture;
  const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }), pen = canvas.getContext('2d');
  const shade = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
  shade.addColorStop(0, '#fff'); shade.addColorStop(0.55, '#fff'); shade.addColorStop(1, 'rgb(255 255 255 / 0)');
  pen.fillStyle = shade; pen.fillRect(0, 0, 32, 32);
  return picture = new THREE.CanvasTexture(canvas);
}
