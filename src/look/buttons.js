// Real buttons. Each kind of button is a small 3D object of steel, enamel and glass. It is lit once by the place
// around the object, so the room shows in its metal, and kept as a picture. The page then only shows pictures,
// so the buttons cost nothing while FORM runs.
import * as THREE from 'three';

const LOOKS = {
  light: {
    cap: { color: 0xfdfeff, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xeaf3ff, emissiveIntensity: 0.32 }, // white glass with light behind it
    rim: { color: 0xf4f8ff, roughness: 0.3, metalness: 1, emissive: 0xa9c8f5, emissiveIntensity: 0.3 }, slot: { color: 0xf4f8ff, roughness: 0.6, metalness: 0, emissive: 0xeaf3ff, emissiveIntensity: 0.25 }, ring: [0x2f8dff, 1.5], room: 1.25, lamp: 2.4, shade: 0.3,
  },
  dark: {
    cap: { color: 0x0e2c6c, roughness: 0.24, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x0a2a70, emissiveIntensity: 0.35 }, // deep blue glass with light behind it
    rim: { color: 0xe6efff, roughness: 0.3, metalness: 1, emissive: 0x4d7fd0, emissiveIntensity: 0.28 }, slot: { color: 0x0a1a3c, roughness: 0.5, metalness: 0.1, emissive: 0x0a2258, emissiveIntensity: 0.4 }, plate: { color: 0x14305f, roughness: 0.4, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.1 }, lamplight: 1.5, ring: [0x8fc4ff, 1.25], room: 1.6, lamp: 2.3, shade: 0.5,
  },
};
const LIT = { color: 0x0052d6, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0x005cf0, emissiveIntensity: 0.62 }; // blue glass with a lamp under it

/** Fine turned lines, like metal from a lathe (round) or a brush (straight). */
function grain(round) {
  const size = 512, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d');
  pen.fillStyle = '#909090';
  pen.fillRect(0, 0, size, size);
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const shade = Math.round(70 + next() * 150);
    pen.strokeStyle = `rgb(${shade} ${shade} ${shade} / .22)`;
    pen.lineWidth = 0.5 + next();
    pen.beginPath();
    if (round) pen.arc(size / 2, size / 2, next() * size * 0.7, 0, Math.PI * 2);
    else { const y = next() * size; pen.moveTo(0, y); pen.lineTo(size, y); }
    pen.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

/** A round part, turned from its outline. Points are [distance from the middle, height]. Corners are softened. */
function turned(points, material) {
  const path = new THREE.Path();
  path.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i], [px, py] = points[i - 1], [nx, ny] = points[i + 1], soft = points[i][2] ?? 0.03;
    const a = Math.min(0.5, soft / Math.hypot(px - x, py - y)), b = Math.min(0.5, soft / Math.hypot(nx - x, ny - y));
    path.lineTo(x + (px - x) * a, y + (py - y) * a);
    path.quadraticCurveTo(x, y, x + (nx - x) * b, y + (ny - y) * b);
  }
  path.lineTo(...points.at(-1).slice(0, 2));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(path.getPoints(8), 128), material);
  mesh.castShadow = mesh.receiveShadow = true;
  // The turned lines are laid on from above.
  const at = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 2.4 + 0.5, at.getZ(i) / 2.4 + 0.5);
  return mesh;
}

/** A long part with round ends. */
function bar(width, height, deep, bevel, z, material, rise = bevel) {
  const r = height / 2 - bevel, half = width / 2 - height / 2, shape = new THREE.Shape();
  shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: rise, bevelSegments: 10, curveSegments: 48 }), material);
  mesh.position.z = z;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export class Buttons {
  constructor() { this.made = {}; }

  /** Pictures of every kind of button for one mode, as CSS values. */
  async make(mode, around) {
    return this.made[mode] ??= this.draw(LOOKS[mode], around);
  }

  async draw(look, around) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    const pictures = {}, rounds = grain(true), lines = grain(false), scale = Math.min(4, 1.3 * Math.max(1, devicePixelRatio)); // close to the size on screen, so the edges stay smooth
    const metal = (kind, map) => new THREE.MeshPhysicalMaterial({ ...kind, roughnessMap: map, bumpMap: map, bumpScale: 0.35 });
    const shot = async (name, parts, { width, height, tilt, view }) => {
      const scene = new THREE.Scene();
      scene.environment = around;
      const glow = name.endsWith('-on') ? 0.55 : 1; // lit glass shines by itself
      scene.environmentIntensity = look.room * glow;
      scene.environmentRotation.set(tilt ? 0 : -Math.PI / 2.6, 0.6, 0);
      const lamp = new THREE.DirectionalLight(0xffffff, look.lamp * glow);
      lamp.position.set(...(tilt ? [-2.4, 5, 1.4] : [-1.6, 3, 4.4]));
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      Object.assign(lamp.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 12 });
      lamp.shadow.radius = 9;
      lamp.shadow.blurSamples = 20;
      lamp.shadow.bias = -0.0006;
      const back = new THREE.DirectionalLight(0xdfeaff, look.lamp * 0.8); // a second lamp draws the far edge
      back.position.set(...(tilt ? [3, 2.2, -3] : [2, -2.5, 2]));
      scene.add(lamp, back, ...parts);
      if (tilt) {
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ color: 0x020a20, opacity: look.shade }));
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);
      }
      const camera = new THREE.OrthographicCamera(-view * width / height, view * width / height, view, -view, 0.1, 40);
      camera.position.set(0, tilt ? Math.sin(tilt) * 12 : 0, tilt ? Math.cos(tilt) * 12 : 12);
      camera.lookAt(0, 0, 0);
      if (tilt) { camera.position.y += 0.36; }
      renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
      renderer.render(scene, camera);
      const blob = await new Promise((done) => renderer.domElement.toBlob(done, 'image/png'));
      pictures[name] = `url("${URL.createObjectURL(blob)}")`;
      for (const part of parts) part.geometry.dispose();
    };

    const cap = metal(look.cap, null), rim = metal(look.rim, rounds), brushed = metal(look.rim, lines), slot = metal(look.slot, null), lit = metal({ ...LIT, emissiveIntensity: LIT.emissiveIntensity * (look.lamplight ?? 1) }, null), plate = metal(look.plate ?? look.cap, null);
    const ring = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.ring[0]).multiplyScalar(look.ring[1]), toneMapped: false }); // a thin ring of light round the cap
    // A round push button on the floor: a steel ring with a cap that a finger rests in.
    const push = (top, down) => [
      turned([[1.06, 0], [1.06, 0.1, 0.03], [0.97, 0.3, 0.06], [0.87, 0.31, 0.04], [0.85, 0.2, 0.02], [0.85, 0]], rim),
      turned([[0.86, 0], [0.86, 0.27, 0.02], [0.76, 0.27, 0.02], [0.76, 0]], ring),
      turned([[0.77, 0], [0.77, 0.36 - down, 0.1], [0.45, 0.5 - down, 0.32], [0, 0.52 - down]], top),
    ];
    const floor = { width: 150, height: 150, tilt: Math.asin(0.79), view: 1.5 };
    // Seen from the front: a round button, a long one, and a slot to write in.
    const knob = (top) => {
      const parts = [turned([[1, 0], [0.96, 0.17, 0.07], [0.88, 0.18, 0.05], [0.85, 0]], rim), turned([[0.87, 0], [0.87, 0.13, 0.02], [0.76, 0.13, 0.02], [0.76, 0]], ring), turned([[0.79, 0], [0.79, 0.16, 0.1], [0.45, 0.36, 0.34], [0, 0.4]], top)];
      for (const part of parts) part.rotation.x = Math.PI / 2;
      return parts;
    };
    const long = (top) => [bar(6, 2, 0.05, 0.12, 0, brushed), bar(5.74, 1.74, 0.02, 0.03, 0.26, ring), bar(5.66, 1.66, 0.02, 0.5, 0.12, top, 0.26)];
    const flat = { width: 180, height: 60, view: 1 }, small = { width: 60, height: 60, view: 1 };
    try {
      await shot('disc', push(cap, 0), floor);
      await shot('disc-down', push(cap, 0.13), floor);
      await shot('disc-on', push(lit, 0.09), floor);
      await shot('round', knob(cap), small);
      await shot('round-on', knob(lit), small);
      await shot('long', long(cap), flat);
      await shot('long-on', long(lit), flat);
      await shot('plate', [bar(6, 2, 0.02, 0.3, 0, plate, 0.14)], flat);
      await shot('plate-on', [bar(6, 2, 0.02, 0.3, 0, lit, 0.14)], flat);
      await shot('slot', [bar(6, 2, 0.24, 0.1, 0, brushed), bar(5.74, 1.74, 0.02, 0.02, 0.33, slot)], flat);
    } finally {
      for (const item of [cap, rim, brushed, slot, lit, plate, ring, rounds, lines]) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
    return pictures;
  }
}
