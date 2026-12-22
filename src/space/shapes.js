// The small objects that drift in the background: one for each kind of thing FORM teaches.
import * as THREE from 'three';

const metal = (color, roughness = 0.32) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
const matt = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, metalness: 0, roughness });
const mesh = (geometry, material, x = 0, y = 0, z = 0) => { const item = new THREE.Mesh(geometry, material); item.position.set(x, y, z); return item; };
const group = (...items) => { const all = new THREE.Group(); all.add(...items); return all; };

function gear() {
  const teeth = 22, shape = new THREE.Shape();
  for (let i = 0; i < teeth; i += 1) {
    const at = (part, radius) => { const angle = (i + part) / teeth * Math.PI * 2; return [Math.cos(angle) * radius, Math.sin(angle) * radius]; };
    if (!i) shape.moveTo(...at(0, 0.84));
    shape.lineTo(...at(0.12, 0.86)); shape.lineTo(...at(0.26, 1)); shape.lineTo(...at(0.5, 1)); shape.lineTo(...at(0.64, 0.86)); shape.lineTo(...at(1, 0.84));
  }
  const hole = (x, y, radius) => { const path = new THREE.Path(); path.absarc(x, y, radius, 0, Math.PI * 2, true); shape.holes.push(path); };
  hole(0, 0, 0.17);
  for (let i = 0; i < 6; i += 1) hole(Math.cos(i * Math.PI / 3) * 0.5, Math.sin(i * Math.PI / 3) * 0.5, 0.15);
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24 });
  body.translate(0, 0, -0.1);
  const hub = new THREE.CylinderGeometry(0.29, 0.29, 0.34, 40, 1, true);
  hub.rotateX(Math.PI / 2);
  const steel = metal(0xb4bdca);
  steel.side = THREE.DoubleSide;
  return group(new THREE.Mesh(body, steel), new THREE.Mesh(hub, steel));
}

/** The fan at the front of a jet engine, with twisted blades. */
function fan() {
  const all = new THREE.Group(), titanium = metal(0x8f9bad, 0.28), blade = new THREE.PlaneGeometry(0.3, 0.7, 4, 10), at = blade.attributes.position;
  for (let i = 0; i < at.count; i += 1) {
    const height = at.getY(i) + 0.35, turn = 0.5 + height * 0.95, across = at.getX(i) * (0.75 + height * 0.6), curve = 0.5 * across * across;
    at.setXYZ(i, across * Math.cos(turn) - curve * Math.sin(turn), height + 0.24, across * Math.sin(turn) + curve * Math.cos(turn));
  }
  blade.computeVertexNormals();
  titanium.side = THREE.DoubleSide;
  for (let i = 0; i < 20; i += 1) { const item = new THREE.Mesh(blade, titanium); item.rotation.z = i / 20 * Math.PI * 2; all.add(item); }
  const nose = new THREE.LatheGeometry([[0.27, -0.16], [0.27, 0], [0.24, 0.14], [0.15, 0.29], [0.06, 0.38], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
  nose.rotateX(Math.PI / 2);
  const ring = new THREE.LatheGeometry([[0.98, -0.3], [1.0, 0.18], [1.05, 0.25], [1.1, 0.18], [1.11, -0.3], [0.98, -0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 72);
  ring.rotateX(Math.PI / 2);
  const casing = metal(0xd5dbe4, 0.22);
  casing.side = THREE.DoubleSide;
  return group(all, new THREE.Mesh(nose, metal(0x3b424d, 0.4)), new THREE.Mesh(ring, casing));
}

function dna() {
  const all = new THREE.Group(), turns = 2.2, long = 2.5, strand = (shift) => new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => { const t = i / 59, a = t * turns * Math.PI * 2 + shift; return new THREE.Vector3(Math.cos(a) * 0.36, (t - 0.5) * long, Math.sin(a) * 0.36); }));
  const curves = [strand(0), strand(2.4)], colours = [0x4f8fc9, 0xc9785a].map((colour) => matt(colour, 0.38)), bases = [0xd8b45c, 0x6fae8b].map((colour) => matt(colour, 0.5));
  curves.forEach((curve, i) => all.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.055, 10), colours[i])));
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < 24; i += 1) {
    const [from, to] = curves.map((curve) => curve.getPoint(i / 24)), middle = from.clone().lerp(to, 0.5), half = from.distanceTo(to) / 2, way = to.clone().sub(from).normalize();
    [from, to].forEach((end, side) => { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, half, 8), bases[(i + side) % 2]); rod.position.copy(end).lerp(middle, 0.5); rod.quaternion.setFromUnitVectors(up, way); all.add(rod); });
  }
  return all;
}

function book() {
  const cover = matt(0x24466f, 0.55), paper = matt(0xe9e2d2, 0.9), gold = metal(0xc9a558, 0.35);
  const spine = new THREE.CylinderGeometry(0.19, 0.19, 1.6, 24, 1, false, Math.PI, Math.PI);
  return group(mesh(new THREE.BoxGeometry(1.16, 1.6, 0.045), cover, 0, 0, 0.17), mesh(new THREE.BoxGeometry(1.16, 1.6, 0.045), cover, 0, 0, -0.17), mesh(new THREE.BoxGeometry(1.08, 1.5, 0.3), paper, -0.01),
    mesh(spine, cover, -0.57), mesh(new THREE.BoxGeometry(0.7, 0.03, 0.01), gold, 0.04, 0.42, 0.196), mesh(new THREE.BoxGeometry(0.7, 0.03, 0.01), gold, 0.04, 0.3, 0.196), mesh(new THREE.TorusGeometry(0.17, 0.014, 8, 40), gold, 0.04, -0.15, 0.194));
}

/** A small round temple with a dome. */
function temple() {
  const stone = matt(0xd9d2c4, 0.8), all = new THREE.Group();
  [[0.98, 0], [0.9, 0.07], [0.82, 0.14]].forEach(([radius, y]) => all.add(mesh(new THREE.CylinderGeometry(radius, radius, 0.07, 56), stone, 0, y)));
  const column = new THREE.LatheGeometry([[0.085, 0], [0.085, 0.04], [0.06, 0.07], [0.05, 0.72], [0.085, 0.77], [0.085, 0.82]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  for (let i = 0; i < 12; i += 1) all.add(mesh(column, stone, Math.cos(i * Math.PI / 6) * 0.68, 0.175, Math.sin(i * Math.PI / 6) * 0.68));
  all.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.82, 40), stone, 0, 0.58), mesh(new THREE.CylinderGeometry(0.8, 0.78, 0.13, 56), stone, 0, 1.06), mesh(new THREE.CylinderGeometry(0.6, 0.62, 0.14, 56), stone, 0, 1.19));
  all.add(mesh(new THREE.SphereGeometry(0.57, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), matt(0x7e9aa0, 0.45), 0, 1.26), mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.16, 20), stone, 0, 1.87));
  all.children.forEach((item) => { item.position.y -= 0.9; });
  return all;
}

/** A water molecule, to scale in its angle. */
function water() {
  const oxygen = matt(0xb8433c, 0.25), hydrogen = matt(0xe8ecf2, 0.25), angle = THREE.MathUtils.degToRad(104.5 / 2);
  return group(mesh(new THREE.SphereGeometry(0.56, 40, 28), oxygen), ...[-1, 1].map((side) => mesh(new THREE.SphereGeometry(0.38, 36, 24), hydrogen, side * Math.sin(angle) * 0.7, -Math.cos(angle) * 0.7)));
}

export const makers = [gear, fan, dna, book, temple, water];
