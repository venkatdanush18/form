// Checks for 3D print files. Run: node --test tests/making.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unzipSync, strFromU8 } from '../vendor/three/addons/libs/fflate.module.js';
import { bestTurn, bounds, closeHoles, facingOut, layOut, openEdges, palette, separate, touching, turned, volume, weld } from '../src/making/solid.js';
import { stl, threeMf } from '../src/making/threemf.js';

/** A box whose corners are repeated on every face, the way a drawn model stores them. */
export function box(x, y, z) {
  const points = [], faces = [];
  for (const [axis, side] of [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]]) {
    const at = points.length / 3, u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = [0, 0, 0]; p[axis] = side; p[u] = a; p[v] = b; points.push(p[0] * x, p[1] * y, p[2] * z); }
    faces.push(...(side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => i + at));
  }
  return { points, faces };
}
const solid = (...size) => { const { points, faces } = box(...size); return weld(points, faces); };

test('split corners are joined into a closed solid', () => {
  const mesh = solid(2, 3, 4);
  assert.equal(mesh.points.length / 3, 8);
  assert.equal(openEdges(mesh).length, 0);
  assert.ok(Math.abs(volume(mesh) - 24) < 1e-9);
});

test('holes are closed and inside-out parts are turned the right way', () => {
  const mesh = solid(2, 2, 2), holed = { points: mesh.points, faces: mesh.faces.slice(6) };
  assert.equal(openEdges(holed).length, 4);
  const fixed = closeHoles(holed);
  assert.equal(openEdges(fixed).length, 0);
  assert.ok(Math.abs(volume(fixed) - 8) < 1e-9);
  const reversed = { points: mesh.points, faces: mesh.faces.slice().reverse() };
  assert.ok(volume(reversed) < 0 && volume(facingOut(reversed)) > 0);
});

test('a tall plate is laid flat without being mirrored', () => {
  const plate = solid(40, 3, 60), flat = turned(plate, bestTurn(plate));
  assert.ok(Math.abs(bounds(flat.points).size[2] - 3) < 1e-9, bounds(flat.points).size.join());
  for (let turn = 0; turn < 6; turn += 1) assert.ok(volume(turned(plate, turn)) > 0);
});

test('parts on a bed never overlap or hang over the edge', () => {
  const items = Array.from({ length: 40 }, (_, i) => [20 + (i * 37) % 90, 15 + (i * 53) % 80]);
  const { spots, plates } = layOut(items, 246);
  assert.ok(plates < 6);
  items.forEach(([w, d], i) => {
    assert.ok(spots[i].x + w <= 246 + 1e-9 && spots[i].y + d <= 246 + 1e-9);
    for (let j = 0; j < i; j += 1) if (spots[j].plate === spots[i].plate) assert.ok(spots[i].x >= spots[j].x + items[j][0] || spots[j].x >= spots[i].x + w || spots[i].y >= spots[j].y + items[j][1] || spots[j].y >= spots[i].y + d, `${i} ${j}`);
  });
});

test('colours are shared out without going over the limit', () => {
  const colours = [[200, 30, 30], [205, 33, 30], [30, 60, 200], [240, 240, 240], [20, 20, 20]];
  assert.equal(palette(colours, [5, 1, 3, 2, 1], 16).colours.length, 4, 'two near-equal reds are one filament');
  const few = palette(colours, [5, 1, 3, 2, 1], 2);
  assert.equal(few.colours.length, 2);
  assert.equal(few.of[0], few.of[1]);
  assert.equal(palette(colours, [1, 1, 1, 1, 1], 1).colours.length, 1);
});

test('the 3MF names every part, points each at its colour and is in millimetres', () => {
  const parts = [{ name: 'Lid & "seal"', mesh: solid(10, 10, 2), colour: 1 }, { name: 'Base', mesh: solid(10, 10, 5), colour: 0 }];
  for (const together of [true, false]) {
    const xml = strFromU8(unzipSync(threeMf({ name: 'Jar', parts, colours: [[255, 0, 0], [0, 0, 255]], together }))['3D/3dmodel.model']);
    assert.match(xml, /unit="millimeter"/);
    assert.match(xml, /<object id="2" type="model" name="Lid &amp; &quot;seal&quot;" pid="1" pindex="1">/);
    assert.equal((xml.match(/<m:color /g) || []).length, 2);
    assert.equal((xml.match(/<item /g) || []).length, together ? 1 : 2);
  }
  assert.equal(stl(parts).length, 84 + 24 * 50);
});

test('two solids that touch along an edge are separated without changing shape', () => {
  const a = box(1, 1, 1), b = box(1, 1, 1);
  const points = [...a.points, ...b.points.map((value, i) => value + (i % 3 < 2 ? 1 : 0))];
  const mesh = weld(points, [...a.faces, ...b.faces.map((i) => i + a.points.length / 3)]);
  assert.equal(touching(mesh), 1);
  const fixed = separate(mesh);
  assert.equal(touching(fixed), 0);
  assert.equal(openEdges(fixed).length, 0);
  assert.ok(Math.abs(volume(fixed) - 2) < 1e-9);
});
