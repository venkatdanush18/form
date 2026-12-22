// The objects that can drift in the background. A different handful is picked on every visit.
import * as THREE from 'three';

export const metal = (color, roughness = 0.32) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
export const matt = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, metalness: 0, roughness });
export const mesh = (geometry, material, x = 0, y = 0, z = 0) => { const item = new THREE.Mesh(geometry, material); item.position.set(x, y, z); return item; };
export const group = (...items) => { const all = new THREE.Group(); all.add(...items); return all; };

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

export const lathe = (points, material, segments = 48) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments), material);
export const turned = (item, x = 0, y = 0, z = 0) => { item.rotation.set(x, y, z); return item; };
const cylinder = (top, bottom, high, segments = 36) => new THREE.CylinderGeometry(top, bottom, high, segments);
const glass = (color = 0xbfe0ff, opacity = 0.28) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0, transparent: true, opacity, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
const both = (material) => { material.side = THREE.DoubleSide; return material; };

function bulb() {
  const wire = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3((i / 39 - 0.5) * 0.42, 0.3 + Math.sin(i * 1.3) * 0.05, Math.cos(i * 1.3) * 0.05)));
  return group(lathe([[0, 0.93], [0.25, 0.88], [0.45, 0.7], [0.53, 0.45], [0.48, 0.2], [0.34, -0.05], [0.25, -0.3], [0.24, -0.42]], glass(0xfff0d0, 0.3)),
    new THREE.Mesh(new THREE.TubeGeometry(wire, 80, 0.014, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb45c).multiplyScalar(3) })),
    ...[-0.2, 0.2].map((x) => mesh(cylinder(0.012, 0.012, 0.66, 8), metal(0x9aa3b0), x, -0.03)), mesh(cylinder(0.05, 0.1, 0.3), glass(), 0, -0.25),
    ...[0, 1, 2, 3].map((i) => turned(mesh(new THREE.TorusGeometry(0.235, 0.032, 10, 40), metal(0xc3a25a), 0, -0.46 - i * 0.075), Math.PI / 2)), mesh(cylinder(0.23, 0.2, 0.3), metal(0xb99a55), 0, -0.57), mesh(cylinder(0.13, 0.06, 0.09), matt(0x22262c), 0, -0.76));
}
function rocket() {
  const white = matt(0xe9edf3, 0.35), red = matt(0xb63a31, 0.4), all = group(lathe([[0, 1.3], [0.07, 1.2], [0.17, 1], [0.24, 0.72]], red), lathe([[0.24, 0.72], [0.28, 0.35], [0.28, -0.35], [0.22, -0.75]], white), lathe([[0.15, -0.74], [0.13, -0.8], [0.22, -1]], both(metal(0x6d7683))), turned(mesh(new THREE.TorusGeometry(0.1, 0.025, 10, 32), metal(0xcfd6df), 0, 0.42, 0.27)), turned(mesh(cylinder(0.09, 0.09, 0.03), matt(0x17324f, 0.1), 0, 0.42, 0.27), Math.PI / 2));
  const fin = new THREE.Shape([[0.2, 0], [0.55, -0.5], [0.55, -0.72], [0.2, -0.5]].map(([x, y]) => new THREE.Vector2(x, y))), plate = new THREE.ExtrudeGeometry(fin, { depth: 0.035, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
  for (let i = 0; i < 4; i += 1) all.add(turned(mesh(plate, red, 0, -0.2), 0, Math.PI / 4 + i * Math.PI / 2));
  return all;
}
export function camera() {
  const black = matt(0x20242b, 0.6), silver = metal(0xb9c1cc, 0.35), front = (geometry, material, z) => turned(mesh(geometry, material, 0.05, -0.02, z), Math.PI / 2);
  return group(mesh(new THREE.BoxGeometry(1.7, 0.72, 0.5), black, 0, -0.08), mesh(new THREE.BoxGeometry(1.7, 0.2, 0.5), silver, 0, 0.38), mesh(new THREE.BoxGeometry(0.5, 0.2, 0.46), silver, 0.05, 0.57), front(cylinder(0.42, 0.44, 0.16), silver, 0.32), front(cylinder(0.37, 0.37, 0.34), black, 0.48), front(cylinder(0.38, 0.38, 0.04), silver, 0.66),
    turned(mesh(new THREE.SphereGeometry(0.31, 36, 14, 0, Math.PI * 2, 0, 0.9), new THREE.MeshPhysicalMaterial({ color: 0x1b2f66, roughness: 0.03, metalness: 0.3, clearcoat: 1 }), 0.05, -0.02, 0.47), Math.PI / 2), mesh(cylinder(0.1, 0.1, 0.1), silver, -0.62, 0.52), mesh(cylinder(0.13, 0.13, 0.09), black, 0.62, 0.52));
}
function planet() {
  const picture = document.createElement('canvas'), pen = picture.getContext('2d');
  picture.width = 8; picture.height = 256;
  for (let y = 0; y < 256; y += 1) { const wave = Math.sin(y * 0.11) * 0.5 + Math.sin(y * 0.31 + 1) * 0.3 + Math.sin(y * 0.73) * 0.2; pen.fillStyle = `hsl(${32 + wave * 8} 42% ${62 + wave * 13}%)`; pen.fillRect(0, y, 8, 1); }
  const map = new THREE.CanvasTexture(picture);
  map.colorSpace = THREE.SRGBColorSpace;
  const ring = (from, to, colour, opacity) => turned(mesh(new THREE.RingGeometry(from, to, 96), new THREE.MeshStandardMaterial({ color: colour, transparent: true, opacity, side: THREE.DoubleSide, roughness: 0.9 })), Math.PI / 2);
  return group(new THREE.Mesh(new THREE.SphereGeometry(0.66, 56, 36), new THREE.MeshStandardMaterial({ map, roughness: 0.9 })), ring(0.82, 1.03, 0xc9b28c, 0.75), ring(1.06, 1.22, 0xa8967a, 0.5), ring(1.25, 1.3, 0xd8c8a8, 0.35));
}
function mug() {
  const clay = both(matt(0x2f6f7c, 0.28));
  return group(lathe([[0, -0.6], [0.46, -0.6], [0.52, -0.54], [0.54, 0.56], [0.51, 0.6], [0.47, 0.56], [0.45, -0.48], [0, -0.5]], clay), mesh(cylinder(0.465, 0.465, 0.01), matt(0x3a2115, 0.2), 0, 0.4), mesh(new THREE.TorusGeometry(0.33, 0.075, 14, 40, Math.PI * 1.1), clay, 0.52, 0.05).rotateZ(-Math.PI * 0.55));
}
function chess() {
  return group(lathe([[0, -0.95], [0.46, -0.95], [0.48, -0.86], [0.42, -0.78], [0.44, -0.7], [0.32, -0.62], [0.2, -0.4], [0.15, 0.1], [0.17, 0.34], [0.3, 0.38], [0.3, 0.43], [0.19, 0.47], [0.24, 0.72], [0.28, 0.8], [0.2, 0.88], [0, 0.94]], matt(0xd9c39a, 0.3)), mesh(new THREE.BoxGeometry(0.075, 0.3, 0.075), matt(0xd9c39a, 0.3), 0, 1.07), mesh(new THREE.BoxGeometry(0.22, 0.075, 0.075), matt(0xd9c39a, 0.3), 0, 1.1));
}
function headphones() {
  const all = group(mesh(new THREE.TorusGeometry(0.76, 0.06, 14, 56, Math.PI), matt(0x23272e, 0.5), 0, 0.05), mesh(new THREE.TorusGeometry(0.7, 0.05, 12, 56, Math.PI * 0.6), matt(0x8a5a3c, 0.8), 0, 0.05).rotateZ(Math.PI * 0.2));
  for (const side of [-1, 1]) all.add(turned(mesh(cylinder(0.34, 0.34, 0.16), matt(0x23272e, 0.45), side * 0.76, -0.2), 0, 0, Math.PI / 2), turned(mesh(cylinder(0.25, 0.25, 0.02), metal(0xc0c8d2, 0.25), side * 0.85, -0.2), 0, 0, Math.PI / 2), turned(mesh(new THREE.TorusGeometry(0.24, 0.1, 14, 40), matt(0x8a5a3c, 0.8), side * 0.65, -0.2), 0, Math.PI / 2));
  return all;
}
function telescope() {
  const brass = metal(0xc79f52, 0.28), wood = matt(0x5a3320, 0.45), tube = group(turned(mesh(cylinder(0.2, 0.2, 0.8), wood), 0, 0, Math.PI / 2), turned(mesh(cylinder(0.15, 0.15, 0.5), brass, -0.6), 0, 0, Math.PI / 2), turned(mesh(cylinder(0.1, 0.1, 0.4), brass, -0.98), 0, 0, Math.PI / 2), turned(mesh(cylinder(0.23, 0.23, 0.1), brass, 0.42), 0, 0, Math.PI / 2), turned(mesh(cylinder(0.19, 0.19, 0.02), matt(0x16294d, 0.05), 0.475), 0, 0, Math.PI / 2));
  tube.rotation.z = 0.45; tube.position.y = 0.45;
  const all = group(tube, mesh(new THREE.SphereGeometry(0.11, 24, 18), brass, -0.05, 0.22));
  for (let i = 0; i < 3; i += 1) { const leg = new THREE.Group(); leg.add(turned(mesh(cylinder(0.035, 0.025, 1.3, 14), wood, 0.24, -0.4), 0, 0, 0.36)); leg.rotation.y = i * Math.PI * 2 / 3; all.add(leg); }
  return all;
}
function clock() {
  const dark = matt(0x14181f, 0.4), all = group(turned(mesh(cylinder(0.86, 0.86, 0.16, 64), matt(0xf0ece2, 0.6)), Math.PI / 2), mesh(new THREE.TorusGeometry(0.88, 0.08, 16, 72), metal(0xb58a45, 0.3)), turned(mesh(cylinder(0.05, 0.05, 0.06), dark, 0, 0, 0.12), Math.PI / 2));
  for (let i = 0; i < 12; i += 1) { const angle = i * Math.PI / 6, tick = mesh(new THREE.BoxGeometry(i % 3 ? 0.025 : 0.05, i % 3 ? 0.1 : 0.17, 0.02), dark, Math.sin(angle) * 0.7, Math.cos(angle) * 0.7, 0.085); tick.rotation.z = -angle; all.add(tick); }
  for (const [angle, long, wide] of [[0.95, 0.4, 0.05], [-1.05, 0.62, 0.032]]) { const hand = mesh(new THREE.BoxGeometry(wide, long, 0.02), dark, Math.sin(angle) * long * 0.45, Math.cos(angle) * long * 0.45, 0.11); hand.rotation.z = -angle; all.add(hand); }
  return all;
}
function wheel() {
  const all = group(mesh(new THREE.TorusGeometry(0.95, 0.06, 14, 80), matt(0x16181c, 0.85)), mesh(new THREE.TorusGeometry(0.87, 0.03, 10, 80), metal(0xc4ccd6, 0.2)), turned(mesh(cylinder(0.05, 0.05, 0.36), metal(0xaab3bf)), Math.PI / 2)), spoke = metal(0xd3dae3, 0.3), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 28; i += 1) { const a = i / 28 * Math.PI * 2, b = a + (i % 4 < 2 ? 0.8 : -0.8), from = new THREE.Vector3(Math.cos(b) * 0.06, Math.sin(b) * 0.06, i % 2 ? 0.13 : -0.13), to = new THREE.Vector3(Math.cos(a) * 0.87, Math.sin(a) * 0.87, 0), rod = mesh(cylinder(0.006, 0.006, from.distanceTo(to), 5), spoke); rod.position.copy(from).lerp(to, 0.5); rod.quaternion.setFromUnitVectors(up, to.sub(from).normalize()); all.add(rod); }
  return all;
}
function lighthouse() {
  const white = matt(0xe8e6df, 0.7), red = matt(0xa9372f, 0.6), all = group(mesh(cylinder(0.62, 0.72, 0.18, 9), matt(0x59606a, 0.95), 0, -1.06), mesh(cylinder(0.3, 0.3, 0.04), matt(0x2a2f37), 0, 0.68), mesh(cylinder(0.15, 0.15, 0.28), glass(0xffe2a0, 0.4), 0, 0.84), mesh(new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(3) }), 0, 0.84), lathe([[0.22, 0.98], [0.15, 1.1], [0, 1.2]], red));
  for (let i = 0; i < 5; i += 1) { const low = 0.4 - i * 0.042, high = low - 0.042; all.add(mesh(cylinder(high, low, 0.33), i % 2 ? red : white, 0, -0.81 + i * 0.33)); }
  return all;
}
function crystal() {
  const stone = new THREE.MeshPhysicalMaterial({ color: 0x7e62c9, roughness: 0.08, metalness: 0.1, clearcoat: 1, flatShading: true }), all = group(mesh(new THREE.DodecahedronGeometry(0.42, 0), matt(0x4b4a55, 0.95), 0, -0.6));
  for (const [x, z, high, tilt, turn] of [[0, 0, 1.3, 0, 0], [0.24, 0.05, 0.9, -0.35, 0], [-0.24, 0.08, 0.8, 0.4, 0], [0.04, 0.26, 0.7, 0, 0.45], [-0.03, -0.25, 0.85, 0, -0.4]]) all.add(turned(mesh(lathe([[0, 0], [0.15, 0], [0.17, high * 0.78], [0, high]], stone, 6).geometry, stone, x, -0.5, z), turn, 0, tilt));
  return all;
}
function hourglass() {
  const wood = matt(0x6b3f24, 0.45), sand = matt(0xd9b36a, 0.95), all = group(lathe([[0.42, 0.72], [0.42, 0.5], [0.3, 0.22], [0.04, 0], [0.3, -0.22], [0.42, -0.5], [0.42, -0.72]], glass(0xd5e8ff, 0.24)), lathe([[0, 0.38], [0.36, 0.36], [0.28, 0.2], [0.02, 0]], sand), lathe([[0, -0.34], [0.38, -0.62], [0.39, -0.71], [0, -0.71]], sand));
  for (const y of [-0.77, 0.77]) all.add(mesh(cylinder(0.58, 0.58, 0.1, 48), wood, 0, y));
  for (let i = 0; i < 3; i += 1) all.add(mesh(cylinder(0.035, 0.035, 1.5, 14), wood, Math.cos(i * 2.094) * 0.5, 0, Math.sin(i * 2.094) * 0.5));
  return all;
}

export const makers = [gear, fan, dna, book, temple, water, bulb, rocket, planet, mug, chess, headphones, telescope, clock, wheel, lighthouse, crystal, hourglass];
