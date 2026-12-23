// Useful things to design: their sizes, their shape as closed solids in millimetres (z up), and the beam that carries the load.
import * as THREE from 'three';
import { facingOut, weld } from '../making/solid.js';
import { section } from './strength.js';

/** A flat outline pulled out into a closed solid. map puts (across, up, along) in its place. steps lets a long piece bend. */
export function extrude(outline, depth, map, { holes = [], steps = 1 } = {}) {
  const wind = (list, anti) => (THREE.ShapeUtils.isClockWise(list.map(([x, y]) => new THREE.Vector2(x, y))) === anti ? [...list].reverse() : list);
  const outer = wind(outline, true), inner = holes.map((hole) => wind(hole, false)), rings = [outer, ...inner], flat = rings.flat(), vector = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const caps = THREE.ShapeUtils.triangulateShape(vector(outer), inner.map(vector)), count = flat.length, points = [], faces = [];
  for (let k = 0; k <= steps; k += 1) for (const [x, y] of flat) points.push(...map(x, y, depth * k / steps));
  for (const [a, b, c] of caps) faces.push(c, b, a, a + count * steps, b + count * steps, c + count * steps);
  let start = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) for (let k = 0; k < steps; k += 1) {
      const a = start + i + k * count, b = start + (i + 1) % ring.length + k * count;
      faces.push(a, b, b + count, a, b + count, a + count);
    }
    start += ring.length;
  }
  return facingOut(weld(points, faces));
}

const circle = (x, y, r, n = 40) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r]);
/** Extra points along straight edges, so that they can bend smoothly. */
const dense = (outline, most = 4) => outline.flatMap(([x, y], i) => { const [nx, ny] = outline[(i + 1) % outline.length], n = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / most)); return Array.from({ length: n }, (_, k) => [x + (nx - x) * k / n, y + (ny - y) * k / n]); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const size = (key, name, low, high, value, step = 1, unit = 'mm') => ({ key, name, low, high, value, step, unit });
const sideways = (width) => (x, z, y) => [x, y - width / 2, z]; // a side view, made as wide as the part
const upright = (thick) => (y, z, x) => [x - thick, y, z]; // a plate against the wall

/** One gear with involute teeth, the shape real gears have. loose leaves a gap so that printed teeth do not stick. */
export function gearOutline(teeth, module, loose = 0.15) {
  const press = Math.PI / 9, pitch = teeth * module / 2, base = pitch * Math.cos(press), tip = pitch + module, root = pitch - 1.25 * module, roll = (r) => { const a = Math.acos(Math.min(1, base / r)); return Math.tan(a) - a; };
  const half = Math.PI / (2 * teeth) - loose / (2 * pitch) + roll(pitch), from = Math.max(base, root), side = Array.from({ length: 9 }, (_, i) => { const r = from + (tip - from) * i / 8; return [r, Math.max(0.12 * module / tip, half - roll(r))]; });
  const outline = [];
  for (let t = 0; t < teeth; t += 1) {
    const middle = t / teeth * 2 * Math.PI, add = (r, a) => outline.push([Math.cos(middle + a) * r, Math.sin(middle + a) * r]);
    if (root < from) add(root, -side[0][1]);
    for (const [r, a] of side) add(r, -a);
    for (const [r, a] of [...side].reverse()) add(r, a);
    if (root < from) add(root, side[0][1]);
  }
  return outline;
}

export const DESIGNS = {
  hook: {
    name: 'Wall hook', load: 'hanging on the tip', most: 60, ask: 'How much can it hold before the arm breaks?',
    sizes: [size('reach', 'How far it sticks out', 20, 90, 45), size('wide', 'Width', 8, 40, 18), size('thick', 'Thickness of the arm', 3, 14, 6, 0.5)],
    build({ reach, wide, thick }) {
      const tall = Math.max(60, thick * 4 + 40), plate = extrude(box(-wide / 2 - 4, 0, wide / 2 + 4, tall), 5, upright(5), { holes: [circle(0, 11, 2.3), circle(0, tall - 9, 2.3)] });
      const low = 24, tip = Math.min(16, reach * 0.35), arm = dense([[-1, low], [reach + thick, low], [reach + thick, low + thick + tip], [reach, low + thick + tip], [reach, low + thick], [-1, low + thick]]);
      return [{ name: 'Wall plate', mesh: plate }, { name: 'Arm', mesh: extrude(arm, wide, sideways(wide)), bends: true }];
    },
    beam: ({ reach, wide, thick }) => ({ length: reach, shape: () => section([{ wide, tall: thick, at: 0 }]), at: ({ x }) => x, spot: [reach - 1, 0, 24 + thick] }),
  },
  bracket: {
    name: 'Shelf bracket', load: 'at the front edge', most: 200, ask: 'What does the rib under the shelf change?',
    sizes: [size('reach', 'Depth of the shelf', 60, 220, 120), size('wide', 'Width', 16, 50, 28), size('thick', 'Thickness', 3, 12, 5, 0.5), size('rib', 'Height of the rib', 0, 100, 50)],
    build({ reach, wide, thick, rib }) {
      const tall = Math.max(70, rib + 35), top = tall - thick, hole = (at) => [circle(-wide / 2 + 6, at, 2.3), circle(wide / 2 - 6, at, 2.3)].slice(0, wide < 24 ? 1 : 2);
      const parts = [{ name: 'Wall plate', mesh: extrude(box(-wide / 2, 0, wide / 2, tall), thick, upright(thick), { holes: [...hole(10), ...(tall - rib > 34 && rib < 40 ? hole(tall - 22) : [])] }) },
        { name: 'Shelf arm', mesh: extrude(box(-wide / 2, top, wide / 2, tall), reach + 1, (y, z, x) => [x - 1, y, z], { steps: 40 }), bends: true }];
      if (rib > 0) parts.push({ name: 'Rib', mesh: extrude(dense([[-1, top + 0.5], [-1, top - rib], [reach * 0.92, top - 0.5], [reach * 0.92, top + 0.5]]), 4, sideways(4)), bends: true });
      return parts;
    },
    beam: ({ reach, wide, thick, rib }) => ({ length: reach, shape: (x) => { const deep = rib * Math.max(0, 1 - x / (reach * 0.92)); return section([{ wide, tall: thick, at: 0 }, ...(deep > 0.1 ? [{ wide: 4, tall: deep, at: -(thick + deep) / 2 }] : [])]); }, at: ({ x }) => x, spot: [reach - 4, 0, Math.max(70, rib + 35)] }),
  },
  bridge: {
    name: 'Bridge beam', load: 'in the middle', most: 400, ask: 'Take material out of the middle. How much strength is lost?',
    sizes: [size('span', 'Gap it has to cross', 60, 240, 160), size('wide', 'Width', 12, 50, 24), size('tall', 'Height', 4, 40, 14), size('web', 'Material left in the middle', 10, 100, 100, 5, '%')],
    build({ span, wide, tall, web }) {
      const w = wide / 2, skin = Math.min(tall / 2, Math.max(1.6, tall * 0.18)), m = Math.max(0.8, w * web / 100), solid = web >= 100 || tall < 5;
      const outline = solid ? box(-w, 0, w, tall) : [[-w, 0], [w, 0], [w, skin], [m, skin], [m, tall - skin], [w, tall - skin], [w, tall], [-w, tall], [-w, tall - skin], [-m, tall - skin], [-m, skin], [-w, skin]];
      return [{ name: 'Beam', mesh: extrude(outline, span + 20, (y, z, x) => [x - span / 2 - 10, y, z], { steps: 60 }), bends: true }];
    },
    beam: ({ span, wide, tall, web }) => {
      const skin = Math.min(tall / 2, Math.max(1.6, tall * 0.18)), solid = web >= 100 || tall < 5, mid = Math.max(1.6, wide * web / 100);
      const shape = section(solid ? [{ wide, tall, at: 0 }] : [{ wide, tall: skin, at: (tall - skin) / 2 }, { wide, tall: skin, at: (skin - tall) / 2 }, { wide: mid, tall: tall - 2 * skin, at: 0 }]);
      return { length: span / 2, half: true, shape: () => shape, at: ({ x }) => Math.abs(x), spot: [0, 0, tall], supports: [-span / 2, span / 2] };
    },
  },
  stand: {
    name: 'Phone stand', tips: true, ask: 'When does the phone tip over?',
    sizes: [size('lean', 'Lean of the phone', 45, 85, 65, 1, '°'), size('foot', 'Length of the foot', 30, 120, 75), size('wide', 'Width', 30, 90, 60), size('thick', 'Thickness', 3, 8, 4, 0.5)],
    build({ lean, foot, wide, thick }) {
      const a = lean * Math.PI / 180, long = 85, c = Math.cos(a), s = Math.sin(a), f = 14 + thick; // the lip in front holds the phone
      const back = [f + c * long, thick + s * long], out = [s * thick, -c * thick], end = Math.max(foot, f + thick * 2);
      const outline = [[0, 0], [end, 0], [end, thick], [f + out[0] + (0 - out[1]) / Math.tan(a), thick], [back[0] + out[0], back[1] + out[1]], back, [f, thick], [thick, thick], [thick, thick + 9], [0, thick + 9]];
      return [{ name: 'Stand', mesh: extrude(outline, wide, sideways(wide)) }];
    },
    /** Where the weight of a phone pushes down, and where the foot ends. */
    tip({ lean, foot, thick }, phone = { tall: 150, thick: 9 }) {
      const a = lean * Math.PI / 180, f = 14 + thick, middle = f + Math.cos(a) * phone.tall / 2 - Math.sin(a) * phone.thick / 2, end = Math.max(foot, f + thick * 2);
      return { middle, end, spare: end - middle, stands: middle < end, a, f, phone };
    },
  },
  gears: {
    name: 'Pair of gears', turns: true, ask: 'How do two gears trade speed for force?',
    sizes: [size('one', 'Teeth of the first gear', 9, 40, 12, 1, ''), size('two', 'Teeth of the second gear', 9, 60, 36, 1, ''), size('module', 'Size of a tooth', 1, 3, 1.5, 0.25), size('thick', 'Thickness', 4, 15, 6)],
    build({ one, two, module, thick }) {
      const apart = (one + two) * module / 2, gear = (teeth, x, turn) => extrude(gearOutline(teeth, module).map(([a, b]) => [a * Math.cos(turn) - b * Math.sin(turn) + x, a * Math.sin(turn) + b * Math.cos(turn)]), thick, (a, b, h) => [a, b, h], { holes: [circle(x, 0, Math.min(2.6, teeth * module * 0.2))] });
      return [{ name: 'First gear', mesh: gear(one, 0, 0), centre: [0, 0], speed: 1 }, { name: 'Second gear', mesh: gear(two, apart, Math.PI + Math.PI / two), centre: [apart, 0], speed: -one / two }];
    },
  },
};

export const starting = (key) => Object.fromEntries(DESIGNS[key].sizes.map(({ key: name, value }) => [name, value]));
