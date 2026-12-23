// The shape of each thing in a process. All made here, so nothing has to be downloaded.
import * as THREE from 'three';

const noise = (x, y, z) => Math.sin(x * 2.1 + y * 1.3) * 0.5 + Math.sin(y * 3.7 + z * 2.9 + 1.7) * 0.3 + Math.sin(z * 5.3 + x * 4.1 + 0.6) * 0.2;
/** Push every point of a shape along its own direction, so it stops looking like a machine made it. */
function rough(geometry, amount, scale = 1) {
  const at = geometry.attributes.position, point = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 1) { point.fromBufferAttribute(at, i); point.multiplyScalar(1 + amount * noise(point.x * scale, point.y * scale, point.z * scale)); at.setXYZ(i, point.x, point.y, point.z); }
  geometry.computeVertexNormals();
  return geometry;
}
const skin = (color, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, ...more });
const solid = (geometry, material, x = 0, y = 0, z = 0) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
const tube = (points, radius, material) => solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point))), 40, radius, 10), material);
function glow(color, size) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), pen = canvas.getContext('2d'), fade = pen.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, '#fff'); fade.addColorStop(0.25, '#ffffff66'); fade.addColorStop(1, '#ffffff00');
  pen.fillStyle = fade; pen.fillRect(0, 0, 128, 128);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), color, blending: THREE.AdditiveBlending, depthWrite: false }));
  sprite.scale.setScalar(size);
  return sprite;
}
/** The grainy, uneven surface of the Sun. */
function fiery() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 }), pen = canvas.getContext('2d'), picture = pen.createImageData(512, 256), point = new THREE.Vector3();
  for (let i = 0; i < 512 * 256; i += 1) {
    point.setFromSphericalCoords(8, Math.floor(i / 512) / 256 * Math.PI, (i % 512) / 512 * Math.PI * 2);
    const { x, y, z } = point, hot = 0.62 + 0.24 * noise(x + noise(y, z, x), y + noise(z, x, y), z) + 0.2 * noise(x * 2.3 + 4, y * 2.3, z * 2.3 + noise(x, y, z) * 2);
    picture.data.set([255, 90 + 150 * Math.max(0, Math.min(1, hot)), 150 * Math.max(0, hot - 0.35), 255], i * 4);
  }
  pen.putImageData(picture, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
/** Balls packed around a middle, for a nucleus or a cloud. */
const packed = (count, spread, flat = 1) => Array.from({ length: count }, (_, i) => { const y = 1 - (i + 0.5) / count * 2, r = Math.sqrt(1 - y * y), turn = i * 2.39996; return [Math.cos(turn) * r * spread, y * spread * flat, Math.sin(turn) * r * spread]; });

const BUILD = {
  sun(group) { group.add(new THREE.Mesh(new THREE.SphereGeometry(0.72, 48, 32), new THREE.MeshBasicMaterial({ map: fiery(), toneMapped: false })), glow(0xff9a2c, 3.6)); const light = new THREE.PointLight(0xffd9a0, 40, 22); group.add(light); },
  cloud(group) { const wool = skin(0xf4f8ff, { roughness: 1 }); for (const [x, y, z, size] of [[0, 0, 0, 0.62], [-0.62, -0.1, 0.05, 0.46], [0.62, -0.08, 0, 0.5], [0.28, 0.3, -0.1, 0.44], [-0.3, 0.26, 0.05, 0.42], [1.02, -0.2, 0.05, 0.3], [-1.02, -0.2, 0, 0.28]]) group.add(solid(rough(new THREE.SphereGeometry(size, 40, 28), 0.09, 6), wool, x, y, z)); },
  mountain(group) {
    const geometry = new THREE.ConeGeometry(1.25, 1.9, 90, 60), at = geometry.attributes.position, colours = [], rock = new THREE.Color(0x6e6a66), grass = new THREE.Color(0x4f7a45), snow = new THREE.Color(0xf5f9ff);
    for (let i = 0; i < at.count; i += 1) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i), more = 1 + 0.3 * noise(x * 3, y * 2, z * 3) + 0.12 * noise(x * 9, y * 8, z * 9);
      at.setXYZ(i, x * more, y + 0.12 * noise(z * 4, x * 4, y * 4), z * more);
      const high = y + 0.16 * noise(x * 7, z * 7, y);
      colours.push(...(high > 0.42 ? snow : high > -0.45 ? rock : grass).toArray());
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.computeVertexNormals();
    group.add(solid(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  },
  moon(group) { const geometry = rough(new THREE.SphereGeometry(0.62, 90, 60), 0.018, 9); group.add(solid(geometry, skin(0xb9bcc2, { roughness: 1 }))); for (const [x, y, z, size] of [[0.2, 0.25, 0.53, 0.13], [-0.25, 0.05, 0.56, 0.17], [0.12, -0.28, 0.54, 0.1], [-0.1, 0.4, 0.46, 0.08], [0.4, -0.05, 0.46, 0.09]]) { const spot = solid(new THREE.CircleGeometry(size, 28), skin(0x8b8f98, { roughness: 1 }), x, y, z); spot.position.setLength(0.634); spot.lookAt(spot.position.clone().multiplyScalar(2)); group.add(spot); } },
  earth(group) {
    const geometry = new THREE.SphereGeometry(0.9, 120, 80), at = geometry.attributes.position, colours = [], land = new THREE.Color(0x4f8a45), sea = new THREE.Color(0x1f62b5), ice = new THREE.Color(0xf3f8ff);
    for (let i = 0; i < at.count; i += 1) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i); colours.push(...(Math.abs(y) > 0.8 ? ice : noise(x * 2.2, y * 2.2, z * 2.2 + 3) > 0.12 ? land : sea).toArray()); }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    group.add(solid(geometry, skin(0xffffff, { vertexColors: true, roughness: 0.5 })));
  },
  rock(group) { group.add(solid(rough(new THREE.IcosahedronGeometry(0.8, 14), 0.2, 2.6), skin(0x7d7a78, { roughness: 0.95 }))); },
  magma(group) { const glowing = skin(0x2a1512, { roughness: 0.8, emissive: 0xff4a12, emissiveIntensity: 1.3 }); group.add(solid(rough(new THREE.SphereGeometry(0.8, 60, 44), 0.14, 3), glowing), glow(0xff5a1e, 3)); },
  volcano(group) {
    const rock = skin(0x5b4a44, { roughness: 1 }), side = [[1.5, -0.95], [1.05, -0.5], [0.7, 0], [0.45, 0.5], [0.33, 0.85], [0.25, 0.82], [0.2, 0.62]].map(([x, y]) => new THREE.Vector2(x, y));
    group.add(solid(rough(new THREE.LatheGeometry(new THREE.SplineCurve(side).getPoints(50), 90), 0.09, 4), rock), new THREE.Mesh(new THREE.CircleGeometry(0.27, 40).rotateX(-Math.PI / 2).translate(0, 0.72, 0), new THREE.MeshBasicMaterial({ color: 0xff7a26 })), glow(0xff5a1e, 1.5).translateY(0.9));
    for (const turn of [0.5, 1.3, 2.4]) group.add(tube([[Math.cos(turn) * 0.28, 0.84, Math.sin(turn) * 0.28], [Math.cos(turn) * 0.52, 0.42, Math.sin(turn) * 0.52], [Math.cos(turn + 0.15) * 0.82, -0.12, Math.sin(turn + 0.15) * 0.82]], 0.045, skin(0xff5a1e, { emissive: 0xff3c00, emissiveIntensity: 1 })));
  },
  flower(group) {
    const petal = new THREE.SphereGeometry(0.42, 32, 20), pink = skin(0xf07fae, { roughness: 0.5, side: THREE.DoubleSide }), head = new THREE.Group();
    for (let i = 0; i < 8; i += 1) { const one = solid(petal, pink), turn = i * Math.PI / 4; one.scale.set(1, 0.48, 0.12); one.position.set(Math.cos(turn) * 0.5, Math.sin(turn) * 0.5, i % 2 * 0.04); one.rotation.set(0, 0, turn); head.add(one); }
    const middle = solid(new THREE.SphereGeometry(0.24, 30, 20), skin(0xf2b52a, { roughness: 0.9 }), 0, 0, 0.06);
    middle.scale.z = 0.6;
    head.add(middle);
    head.position.y = 0.35;
    head.rotation.set(-0.2, 0.3, 0);
    group.add(head, tube([[0, 0.3, -0.05], [0.06, -0.4, -0.08], [0, -1.15, 0]], 0.045, skin(0x4c9440)));
  },
  seed(group) { const seed = solid(rough(new THREE.SphereGeometry(0.5, 60, 44), 0.05, 5), skin(0x8a5a2e, { roughness: 0.6 })); seed.scale.set(0.8, 1.15, 0.62); group.add(seed, tube([[0, 0.5, 0], [0.05, 0.85, 0], [0.22, 1.05, 0.05]], 0.04, skin(0x7cc25a))); },
  bee(group) {
    const gold = skin(0xf2b01e, { roughness: 0.7 }), dark = skin(0x2a1d12, { roughness: 0.7 }), body = solid(new THREE.SphereGeometry(0.36, 40, 28), gold, 0.2, 0, 0), wing = skin(0xe9f4ff, { transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    body.scale.set(1.45, 1, 1);
    group.add(body, solid(new THREE.SphereGeometry(0.27, 32, 22), dark, -0.42, 0.04, 0));
    for (const x of [0, 0.24, 0.46]) group.add(solid(new THREE.TorusGeometry(0.352 * Math.sqrt(1 - ((x - 0.2) / 0.54) ** 2), 0.045, 12, 40).rotateY(Math.PI / 2), dark, x, 0, 0));
    const wings = [-1, 1].map((side) => { const holder = new THREE.Group(), one = new THREE.Mesh(new THREE.SphereGeometry(0.4, 28, 16), wing); one.scale.set(0.55, 0.05, 1); one.position.z = side * 0.38; holder.position.set(0, 0.3, side * 0.08); holder.add(one); group.add(holder); return [holder, side]; });
    group.userData.tick = (time) => { for (const [holder, side] of wings) holder.rotation.x = side * (-0.35 + 0.4 * Math.sin(time * 34)); };
  },
  town(group) { for (let i = 0; i < 7; i += 1) { const tall = 0.45 + (i * 37 % 10) / 11, x = (i % 4 - 1.5) * 0.46, z = i > 3 ? -0.42 : 0.1; group.add(solid(new THREE.BoxGeometry(0.34, tall, 0.34), skin([0xe8d9c0, 0xc97f5e, 0xb9c7d8][i % 3], { roughness: 0.85 }), x, tall / 2 - 0.7, z), solid(new THREE.ConeGeometry(0.29, 0.2, 4).rotateY(Math.PI / 4), skin(0x7a3b30, { roughness: 0.9 }), x, tall - 0.6, z)); } },
  sea(group) { water(group, 1.35, 1.35, 0x1766b8); },
  river(group) { water(group, 1.5, 0.42, 0x2f86d6); },
  leaf(group) {
    // Rows along the leaf, each as wide as the leaf is there, folded a little along the middle and wavy at the edge.
    const long = 60, across = 28, points = [], colours = [], faces = [], half = (t) => 0.78 * Math.sin(Math.PI * t ** 0.82) ** 0.8 * (1 - 0.18 * t), bend = (x, y) => 0.22 * Math.abs(x) - 0.3 * x * x - 0.1 * y * y;
    const deep = new THREE.Color(0x1f6b2a), fresh = new THREE.Color(0x5fae3c), tone = new THREE.Color();
    for (let i = 0; i <= long; i += 1) for (let j = 0; j <= across; j += 1) {
      const t = i / long, side = j / across * 2 - 1, x = side * half(t), y = -1.05 + t * 2.3;
      points.push(x, y, bend(x, y) + 0.035 * Math.abs(side) ** 3 * Math.sin(t * 34) + 0.012 * Math.sin((y - Math.abs(x) * 0.55) * 26));
      colours.push(...tone.lerpColors(deep, fresh, 0.45 + 0.3 * noise(x * 5, y * 5, 1) + 0.25 * Math.sin((y - Math.abs(x) * 0.55) * 26) - 0.2 * Math.abs(side)).toArray());
      if (i < long && j < across) { const k = i * (across + 1) + j; faces.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1); }
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const vein = skin(0xa9d27a), holder = new THREE.Group();
    holder.add(solid(geometry, skin(0xffffff, { vertexColors: true, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.45, side: THREE.DoubleSide })), tube([[0, -1.6, -0.36], [0, -1.05, -0.11], [0, -0.5, -0.015], [0, 0.1, 0.01], [0, 0.6, -0.02], [0, 1.15, -0.12]], 0.024, vein));
    for (const t of [0.2, 0.33, 0.46, 0.59, 0.72]) for (const side of [-1, 1]) {
      const y = -1.05 + t * 2.3, wide = half(t + 0.09) * 0.86, at = (share) => { const x = side * wide * share, up = y + wide * 0.5 * share ** 1.25; return [x, up, bend(x, up) + 0.012]; };
      holder.add(tube([at(0), at(0.35), at(0.7), at(1)], 0.0095, vein));
    }
    holder.rotation.set(-0.35, 0.35, -0.3);
    group.add(holder);
  },
  roots(group) { const bark = skin(0xa9794a, { roughness: 0.9 }); for (let i = 0; i < 11; i += 1) { const turn = i * 2.4, far = 0.45 + (i % 4) * 0.2; group.add(tube([[0, 0.85, 0], [Math.cos(turn) * 0.12, 0.35, Math.sin(turn) * 0.12], [Math.cos(turn) * far * 0.7, -0.2 - (i % 3) * 0.12, Math.sin(turn) * far * 0.7], [Math.cos(turn + 0.4) * far, -0.75 - (i % 5) * 0.12, Math.sin(turn + 0.4) * far]], 0.055 - (i % 3) * 0.012, bark)); } },
  soil(group) { group.add(solid(rough(new THREE.BoxGeometry(2, 0.9, 1.4, 24, 12, 18), 0.07, 4), skin(0x6b4a30, { roughness: 1 }))); },
  nucleus(group) { const red = skin(0xd8483f, { roughness: 0.35, clearcoat: 0.6 }), grey = skin(0x8fa3bd, { roughness: 0.35, clearcoat: 0.6 }), ball = new THREE.SphereGeometry(0.2, 24, 18); [...packed(38, 0.66), ...packed(12, 0.32)].forEach((at, i) => group.add(solid(ball, i % 5 < 2 ? red : grey, ...at))); },
  small(group) { group.add(solid(new THREE.SphereGeometry(0.34, 40, 30), skin(0xaebdd2, { roughness: 0.25, clearcoat: 1 }))); },
  cell(group) {
    group.add(new THREE.Mesh(rough(new THREE.SphereGeometry(0.98, 64, 48), 0.05, 3), skin(0x9fd8ff, { transparent: true, opacity: 0.3, roughness: 0.15, clearcoat: 1, depthWrite: false })), solid(rough(new THREE.SphereGeometry(0.36, 40, 30), 0.04, 5), skin(0x7b5bd0), 0.12, 0.08, 0));
    packed(9, 0.66).forEach((at, i) => { const bean = solid(new THREE.CapsuleGeometry(0.075, 0.16, 8, 16), skin(i % 2 ? 0xff9a5a : 0x5fc9a8), ...at); bean.rotation.set(i, i * 2, i * 3); group.add(bean); });
  },
  blood(group) { const wall = skin(0xc4343a, { roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }), disc = new THREE.TorusGeometry(0.12, 0.075, 14, 28); group.add(solid(new THREE.CylinderGeometry(0.52, 0.52, 2.1, 48, 1, true), wall)); for (let i = 0; i < 16; i += 1) { const cell = solid(disc, skin(0xd9252c, { roughness: 0.4 }), Math.cos(i * 2.4) * 0.27, -0.9 + i * 0.12, Math.sin(i * 2.4) * 0.27); cell.rotation.set(i, i * 1.7, 0); group.add(cell); } group.rotation.z = 1.15; },
  organ(group) { group.add(solid(rough(new THREE.SphereGeometry(0.82, 72, 52), 0.16, 2.2), skin(0xc9605a, { roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.35, sheen: 0.4 }))); },
  air(group) { const mist = skin(0xcfe8ff, { transparent: true, opacity: 0.32, roughness: 0.2, depthWrite: false }); packed(22, 0.95, 0.7).forEach((at, i) => group.add(new THREE.Mesh(new THREE.SphereGeometry(0.07 + (i % 4) * 0.035, 20, 14), mist).translateX(at[0]).translateY(at[1]).translateZ(at[2]))); },
  fire(group) { group.add(new THREE.Mesh(rough(new THREE.ConeGeometry(0.55, 1.5, 40, 20), 0.14, 4), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 })), new THREE.Mesh(rough(new THREE.ConeGeometry(0.3, 0.95, 32, 14), 0.1, 5).translate(0, -0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffe28a })), glow(0xff7a2a, 3)); },
  plain(group) { group.add(solid(new THREE.SphereGeometry(0.72, 56, 40), skin(0x5b8def, { roughness: 0.18, clearcoat: 1 }))); },
};
function water(group, wide, deep, color) {
  const top = new THREE.Mesh(new THREE.CircleGeometry(1, 72, 0, Math.PI * 2), skin(color, { roughness: 0.08, clearcoat: 1, metalness: 0.1 })), body = solid(new THREE.CylinderGeometry(1, 0.86, 0.42, 72), skin(color, { roughness: 0.3, transparent: true, opacity: 0.85 }), 0, -0.22, 0);
  const waves = new THREE.PlaneGeometry(2, 2, 70, 70), at = waves.attributes.position;
  for (let i = 0; i < at.count; i += 1) { const x = at.getX(i), y = at.getY(i), far = Math.hypot(x, y); if (far > 0.99) at.setXY(i, x / far * 0.99, y / far * 0.99); }
  top.geometry = waves;
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  const flat = waves.attributes.position.array.slice();
  group.add(top, body);
  group.scale.set(wide, 1, deep);
  group.userData.tick = (time) => { for (let i = 0; i < at.count; i += 1) at.setZ(i, 0.022 * Math.sin(flat[i * 3] * 9 + time * 2.1) + 0.017 * Math.sin(flat[i * 3 + 1] * 12 - time * 1.6)); at.needsUpdate = true; waves.computeVertexNormals(); };
}

let organs = null;
/** Reads the organ shapes once. Without them, organs are shown as plain rounded shapes. */
export function loadOrgans() {
  organs ||= fetch('/src/process/organs.bin').then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error('missing')))).then((bytes) => {
    const long = new DataView(bytes).getUint32(0, true);
    return { list: JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, long))), bytes, start: 4 + long };
  }).catch(() => { organs = null; return null; });
  return organs;
}
/** An organ from the body library. For one side of the heart, only the blood on that side is lit. */
function organ(group, data, which, name) {
  const side = /\bright\b/i.test(name) ? 2 : /\bleft\b/i.test(name) ? 1 : 0;
  data.list[which].forEach((piece, index) => {
    const at = data.start + piece.at, after = at + Math.ceil(piece.points * 6 / 4) * 4, geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Int16Array(data.bytes, at, piece.points * 3), 3, true));
    geometry.setIndex(new THREE.BufferAttribute(new (piece.wide ? Uint32Array : Uint16Array)(data.bytes, after, piece.faces * 3), 1));
    geometry.computeVertexNormals();
    const off = which === 'heart' && side && index && index !== side, mesh = solid(geometry, skin(off ? 0x6b5560 : piece.color, { roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.4, transparent: piece.solid < 1, opacity: piece.solid, depthWrite: piece.solid === 1, side: THREE.DoubleSide }));
    if (which === 'heart' && index === side) { mesh.material.emissive.set(piece.color); mesh.material.emissiveIntensity = index ? 0.45 : 0; }
    mesh.castShadow = piece.solid === 1;
    group.add(mesh);
  });
  group.scale.setScalar(which === 'body' ? 1.5 : 1.15);
}

/** place: { name, look, organ }. organs: what loadOrgans gave, or null. */
export function buildLook({ name, look, organ: which }, organs) {
  const group = new THREE.Group();
  if (which && organs) { organ(group, organs, which, name); return group; }
  (BUILD[look] || BUILD.plain)(group);
  return group;
}
