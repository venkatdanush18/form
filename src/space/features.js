// Small moving scenes that show what FORM can do: take apart, hologram, cut open, name the parts, and 3D print.
// Each returns { item, tick(seconds) }.
import * as THREE from 'three';
import { camera, group, lathe, matt, mesh, metal, turned } from './shapes.js';

const cylinder = (top, bottom, high, segments = 44) => new THREE.CylinderGeometry(top, bottom, high, segments);
const smooth = (value) => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };
/** 0 to 1 and back, resting at both ends. */
const breathe = (time, long) => { const t = (time / long) % 1; return smooth(t * 3.4 - 0.4) - smooth(t * 3.4 - 2.2); };

/** An electric motor that comes apart along its shaft. */
function apart() {
  const steel = metal(0xb6bfcb), copper = metal(0xc77b48, 0.35), blue = matt(0x2d6290, 0.4), dark = metal(0x4a525e, 0.4), item = new THREE.Group();
  const cap = () => group(new THREE.Mesh(cylinder(0.52, 0.52, 0.12), blue), new THREE.Mesh(cylinder(0.2, 0.2, 0.2), steel)), ring = (outer, inner, high, material) => lathe([[inner, -high / 2], [outer, -high / 2], [outer, high / 2], [inner, high / 2], [inner, -high / 2]], material);
  const housing = group(ring(0.52, 0.46, 0.8, blue), ...Array.from({ length: 20 }, (_, i) => { const fin = mesh(new THREE.BoxGeometry(0.08, 0.76, 0.02), blue, Math.cos(i * Math.PI / 10) * 0.55, 0, Math.sin(i * Math.PI / 10) * 0.55); fin.rotation.y = -i * Math.PI / 10; return fin; }));
  const coils = group(ring(0.44, 0.33, 0.5, dark), ...Array.from({ length: 12 }, (_, i) => mesh(new THREE.CapsuleGeometry(0.05, 0.5, 4, 10), copper, Math.cos(i * Math.PI / 6) * 0.37, 0, Math.sin(i * Math.PI / 6) * 0.37)));
  const rotor = group(new THREE.Mesh(cylinder(0.27, 0.27, 0.48), steel), ...Array.from({ length: 14 }, (_, i) => mesh(new THREE.BoxGeometry(0.03, 0.49, 0.03), copper, Math.cos(i * Math.PI / 7) * 0.27, 0, Math.sin(i * Math.PI / 7) * 0.27)), new THREE.Mesh(cylinder(0.06, 0.06, 1.5), steel));
  const parts = [[cap(), 0.46, 1.42], [housing, 0, 0.62], [coils, 0, -0.18], [rotor, 0, -0.95], [cap(), -0.46, -1.62]];
  item.add(...parts.map(([part]) => part));
  return { item, tick(time) { const open = breathe(time, 14); for (const [part, home, away] of parts) part.position.y = home + (away - home) * open; rotor.rotation.y = time * 1.5; }, tilt: [0.25, 0, 1.15] };
}

/** A light figure standing over its projector. */
function hologram() {
  const light = (opacity) => new THREE.MeshBasicMaterial({ color: 0x58d6ff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const knot = new THREE.IcosahedronGeometry(0.52, 2), figure = group(new THREE.LineSegments(new THREE.WireframeGeometry(knot), new THREE.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, fog: false })), new THREE.Mesh(knot, light(0.1)), new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), light(0.4)), turned(new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.008, 6, 80), light(0.8)), 1.2));
  figure.position.y = 0.45;
  const scan = turned(mesh(new THREE.RingGeometry(0.5, 0.54, 64), light(0.9)), Math.PI / 2);
  const beam = mesh(new THREE.CylinderGeometry(0.8, 0.34, 1.35, 48, 1, true), light(0.09), 0, -0.1);
  const item = group(figure, scan, beam, lathe([[0, -0.8], [0.44, -0.8], [0.62, -0.92], [0.66, -1.02], [0, -1.02]], metal(0x5b6573, 0.35)), turned(mesh(new THREE.RingGeometry(0.33, 0.39, 64), light(1), 0, -0.79), Math.PI / 2));
  return { item, tick(time) { figure.rotation.y = time * 0.5; scan.position.y = 0.45 + Math.sin(time * 0.9) * 0.5; scan.scale.setScalar(Math.sqrt(Math.max(0.05, 1.3 - (Math.sin(time * 0.9) ** 2)))); }, tilt: [0.28, 0, 0.06] };
}

/** A made-up planet like the Earth, with a quarter taken out, so its layers show. */
function cutOpen() {
  const picture = document.createElement('canvas'), pen = picture.getContext('2d'), item = new THREE.Group();
  picture.width = 512; picture.height = 256;
  const pixels = pen.createImageData(512, 256);
  const land = (x, y, z) => Math.sin(x * 3.1 + 1.3 * Math.sin(y * 2.3)) + Math.sin(y * 4.1 + 1.7 * Math.sin(z * 2.9)) + Math.sin(z * 3.7 + 1.1 * Math.sin(x * 3.3)) + 0.35 * Math.sin(x * 11 + y * 9) + 0.25 * Math.sin(z * 19 - x * 13);
  for (let v = 0; v < 256; v += 1) for (let u = 0; u < 512; u += 1) {
    const a = u / 512 * Math.PI * 2, b = v / 256 * Math.PI, high = land(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)), ice = Math.abs(v - 128) > 112 + high * 3, colour = ice ? [232, 240, 246] : high > 0.45 ? [70 + high * 18, 104 + high * 6, 62] : [22, 62 + high * 7, 122 + high * 10];
    pixels.data.set([...colour, 255], (v * 512 + u) * 4);
  }
  pen.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(picture);
  map.colorSpace = THREE.SRGBColorSpace;
  const cut = Math.PI * 1.5, hot = (colour, power) => new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: power, roughness: 0.8, side: THREE.DoubleSide });
  const layers = [[1, 0.94, hot(0x7a5138, 0.25)], [0.94, 0.55, hot(0xb8431f, 0.5)], [0.55, 0.3, hot(0xf08a2c, 0.8)]];
  item.add(new THREE.Mesh(new THREE.SphereGeometry(1, 72, 40, 0, cut), new THREE.MeshStandardMaterial({ map, roughness: 0.65 })), new THREE.Mesh(new THREE.SphereGeometry(0.3, 36, 24), hot(0xffe08a, 1.3)));
  // The two flat faces of the missing quarter, drawn as half rings.
  for (const [outer, inner, material] of layers) for (const angle of [0, cut]) { const face = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48, 1, -Math.PI / 2, Math.PI), material); face.rotation.y = Math.PI + angle; item.add(face); }
  const shell = group(item);
  return { item: shell, tick(time) { item.rotation.y = 0.75 + Math.sin(time * 0.16) * 0.6; }, tilt: [0.32, 0, -0.2] };
}

/** A camera with the names of its parts. */
function named() {
  const body = camera(), item = group(body), line = new THREE.LineBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.75 });
  for (const [text, from, to] of [['Lens', [0.2, 0.1, 0.6], [1.5, 0.75, 0.6]], ['Shutter button', [-0.62, 0.57, 0], [-1.35, 1.15, 0.2]], ['Body', [-0.8, -0.3, 0.2], [-1.6, -0.75, 0.3]]]) {
    const picture = document.createElement('canvas'), pen = picture.getContext('2d');
    picture.height = 72;
    pen.font = '600 36px system-ui, sans-serif';
    picture.width = Math.ceil(pen.measureText(text).width) + 56;
    pen.font = '600 36px system-ui, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.fillStyle = 'rgba(28,46,78,.88)'; pen.strokeStyle = 'rgba(200,225,255,.75)'; pen.lineWidth = 3;
    pen.beginPath(); pen.roundRect(3, 3, picture.width - 6, 66, 33); pen.fill(); pen.stroke();
    pen.fillStyle = '#f4f9ff'; pen.fillText(text, picture.width / 2, 38);
    const map = new THREE.CanvasTexture(picture);
    map.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    label.position.set(...to);
    label.scale.set(0.36 * picture.width / 72, 0.36, 1);
    item.add(label, new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to].map((at) => new THREE.Vector3(...at))), line));
  }
  return { item, tick(time) { item.rotation.y = Math.sin(time * 0.22) * 0.5; }, tilt: [0.16, 0, 0.04], own: true };
}

/** A printer building a vase, one layer at a time. */
function printing() {
  const frame = matt(0x8d99aa, 0.4), clay = matt(0xe07a3c, 0.45), rings = [], count = 38, item = group(mesh(new THREE.BoxGeometry(1.6, 0.1, 1.3), frame, 0, -0.95), mesh(new THREE.BoxGeometry(1.15, 0.03, 1), matt(0x1c2128, 0.4), 0, -0.88), ...[-0.76, 0.76].map((x) => mesh(new THREE.BoxGeometry(0.09, 2, 0.09), frame, x, 0.08, -0.35)), mesh(new THREE.BoxGeometry(1.6, 0.09, 0.09), frame, 0, 1.06, -0.35));
  const wide = (part) => 0.27 + 0.13 * Math.sin(part * 4.6 + 0.4) + part * 0.05;
  for (let i = 0; i < count; i += 1) { const ring = turned(mesh(new THREE.TorusGeometry(wide(i / count), 0.024, 8, 48), clay, 0, -0.84 + i * 0.038), Math.PI / 2); rings.push(ring); item.add(ring); }
  const head = group(mesh(new THREE.BoxGeometry(0.24, 0.22, 0.2), matt(0xdfe5ec, 0.4), 0, 0.2), mesh(cylinder(0.05, 0.012, 0.1, 20), metal(0xc9a558, 0.3), 0, 0.05)), rail = mesh(new THREE.BoxGeometry(1.5, 0.06, 0.06), metal(0xc2cad5, 0.25), 0, 0, -0.35);
  item.add(head, rail);
  return { item, tick(time) { const part = Math.min(1, (time / 26 % 1) * 1.15), at = Math.min(count - 1, Math.floor(part * count)), done = part >= 1, angle = time * 5, y = -0.82 + at * 0.038 + (done ? 0.14 : 0); rings.forEach((ring, i) => { ring.visible = i <= at; }); head.position.set(done ? 0.5 : Math.cos(angle) * wide(at / count), y, done ? 0 : Math.sin(angle) * wide(at / count)); rail.position.y = y + 0.2; }, tilt: [0.3, -0.5, 0] };
}

export const features = [apart, hologram, cutOpen, named, printing];
