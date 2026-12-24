import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { lines, spoken } from '../src/look/names.js';
import { ringLayout } from '../src/look/ring.js';
import { guideSteps } from '../src/look/guide.js';
import { Cloth, Shape, unknownShape } from '../src/look/cloth.js';
import { surfaceKind } from '../src/look/surface.js';
import { LIGHTS, lightNamed } from '../src/look/light.js';

const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const THREE = await import('three');
const { clearGlass, litShare, prepare, solid, tint } = await import('../src/look/shine.js');

test('the big name keeps the capitals a person typed and stays readable', () => {
  assert.equal(spoken('V8 ENGINE', 'V8 Engine Sample'), 'V8 engine');
  assert.equal(spoken('TAJ MAHAL', 'Taj Mahal'), 'Taj Mahal');
  assert.equal(spoken('JET ENGINE', 'jet engine'), 'Jet engine');
  assert.deepEqual(lines('Jet engine'), ['Jet engine']);
  assert.deepEqual(lines('International Space Station'), ['International', 'Space Station']);
  assert.deepEqual(lines('Electroencephalograph'), ['Electroencephalograph']);
});

test('ring buttons stay on the screen and never cover each other, whatever is open', () => {
  for (const [width, height] of [[1440, 780], [1280, 700], [1920, 1080], [1024, 768], [2560, 1300]]) {
    for (const [left, right] of [[0, 0], [350, 0], [0, 380], [350, 380]]) {
      const plan = ringLayout({ width, height, left, right, count: 9 });
      if (plan.flat) continue;
      plan.discs.forEach((one, i) => {
        assert.ok(one.x - one.size / 2 >= left && one.x + one.size / 2 <= width - right, `${width} wide, button ${i} is under a panel`);
        assert.ok(one.y + one.size / 2 + 26 <= height, `${height} high, button ${i} has no room for its name`);
        for (const two of plan.discs.slice(i + 1)) assert.ok(Math.hypot(one.x - two.x, one.y - two.y) > (one.size + two.size) / 2, `${width}x${height}: two buttons touch`);
      });
    }
  }
  assert.equal(ringLayout({ width: 390, height: 780, count: 9 }).flat, true);
});

test('the guide starts with naming an object and stays short', () => {
  const steps = guideSteps();
  assert.equal(steps.length, 4);
  assert.equal(steps[0].model, undefined);
  for (const step of steps) assert.ok(step.text.length < 130, step.title);
});

test('every kind of material gets a surface, and ready-made detail is mostly left alone', () => {
  const standard = { isMeshStandardMaterial: true, metalness: 0 };
  assert.equal(surfaceKind({ ...standard, roughnessMap: {}, normalMap: {} }, true), 'detailed');
  assert.equal(surfaceKind(standard, true), 'living');
  assert.equal(surfaceKind({ ...standard, map: {} }), 'pictured');
  assert.equal(surfaceKind({ ...standard, metalness: 1 }), 'metal');
  assert.equal(surfaceKind(standard), 'plain');
  assert.equal(surfaceKind({ ...standard, userData: { surface: 'titanium' } }), 'made');
  assert.equal(surfaceKind({ ...standard, map: {}, userData: { surface: 'wood' } }), 'pictured');
  assert.equal(surfaceKind({ isMeshBasicMaterial: true }), null);
  assert.equal(surfaceKind({ ...standard, userData: { glass: 0.2 } }), 'glass');
});

test('a lamp keeps its glow, whichever part is chosen', () => {
  const lamp = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ emissive: 0xffaa00, emissiveIntensity: 2 })), body = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial());
  for (const chosen of [false, true, false]) { tint(lamp, chosen); tint(body, chosen); assert.equal(lamp.material.emissive.getHex(), 0xffaa00); assert.equal(lamp.material.emissiveIntensity, 2); }
  tint(body, true);
  assert.notEqual(body.material.emissive.getHex(), 0);
  tint(body, false);
  assert.equal(body.material.emissive.getHex(), 0);
});

test('glass is clear without a second drawing of the scene, and tinted glass keeps its colour', () => {
  assert.ok(clearGlass({ r: 0, g: 0, b: 0 }, 1).opacity < 0.2);
  assert.ok(clearGlass({ r: 0.2, g: 0.02, b: 0.02 }, 1).opacity > clearGlass({ r: 1, g: 1, b: 1 }, 1).opacity);
  assert.deepEqual(clearGlass({ r: 0.2, g: 0.5, b: 0.1 }, 1).colour, [0.2, 0.5, 0.1]);
  const root = new THREE.Group(), pane = new THREE.Mesh(undefined, new THREE.MeshPhysicalMaterial({ transmission: 1 })), old = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ emissive: 0x0c4c4c }));
  root.add(pane, old);
  prepare(root);
  assert.equal(pane.material.transmission, 0);
  assert.equal(surfaceKind(pane.material), 'glass');
  assert.equal(old.material.emissive.getHex(), 0); // left by an older FORM
});

test('a picture of lamps is told from a picture that is bright everywhere', () => {
  const dots = (...pixels) => pixels.flat();
  assert.equal(litShare(dots([255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255], [9, 9, 9, 255])), 0.25);
  assert.equal(solid(dots([0, 0, 0, 255], [0, 0, 0, 250])), true);
  assert.equal(solid(dots([0, 0, 0, 255], [0, 0, 0, 80])), false);
});

/** A map of heights, from a function of places between -1 and 1. */
const heights = (height, count = 44) => Float32Array.from({ length: count * count }, (_, i) => height(((i % count) + 0.5) / count * 2 - 1, (Math.floor(i / count) + 0.5) / count * 2 - 1));

test('a shape knows how far a point is from it', () => {
  const box = new Shape(heights((x, z) => (Math.abs(x) < 0.5 && Math.abs(z) < 0.5 ? 1 : 0)), 44, 2), near = (value, wanted) => assert.ok(Math.abs(value - wanted) < box.cell * 1.6, `${value} is not ${wanted}`);
  near(box.distance(0, 1.3, 0), 0.3);
  near(box.distance(1.6, 0.4, 0), 0.4); // the edges are 0.19 rounder than the box
  assert.ok(box.distance(0, 0.5, 0) < 0);
});

test('the cloth covers any shape, never goes through it, and comes off completely', () => {
  const things = {
    unknown: [unknownShape(), 2.7, 2.2],
    tower: [new Shape(heights((x, z) => (Math.hypot(x, z) < 0.6 ? 3.4 - 3.9 * Math.hypot(x, z) : 0)), 44, 0.9), 1.1, 1.1],
    table: [new Shape(heights((x, z) => (Math.abs(x) < 0.95 && Math.abs(z) < 0.5 ? 1.5 : 0)), 44, 1.75), 3.3, 1.8],
    poles: [new Shape(heights((x, z) => (Math.hypot(Math.abs(x) - 0.6, z) < 0.06 ? 2.4 : Math.abs(z) < 0.3 ? 0.4 : 0)), 44, 1.75), 3.4, 1.1],
  };
  for (const [name, [shape, wide, deep]] of Object.entries(things)) {
    const cloth = new Cloth(60);
    cloth.size(...Cloth.fitting(shape, wide, deep));
    cloth.above(shape);
    for (let i = 0; i < 130; i += 1) cloth.step();
    const points = Array.from({ length: 3600 }, (_, i) => cloth.at.subarray(i * 3, i * 3 + 3));
    assert.ok(points.every(([x, y, z]) => shape.distance(x, y, z) > -shape.cell && y >= 0 && Number.isFinite(x + z)), `${name}: the cloth goes through`);
    const top = Math.max(...points.map((point) => point[1]));
    assert.ok(top > shape.high * 0.95 && top < shape.high + 0.5, `${name}: the cloth lies at ${top}, the shape is ${shape.high} high`);
    cloth.grip = 0.015;
    cloth.hold(1, 0);
    for (let i = 1; i <= 114; i += 1) { const t = i / 60; cloth.carry(5.2 * t * t, shape.high * 0.55 * Math.sin(Math.min(1, t / 1.1) * Math.PI), 0); cloth.step(); }
    assert.ok(points.every(([x]) => x > wide / 2), `${name}: some of the cloth is still on it`);
  }
});

test('every light has all its numbers, and an unknown one is the warehouse', () => {
  assert.equal(Object.keys(LIGHTS).length, 8);
  for (const [key, light] of Object.entries(LIGHTS)) {
    assert.ok(light.name, key);
    if (key === 'room') continue; // the room gives its own light
    for (const lamp of [light.key, light.rim]) { assert.equal(lamp.length, 3); assert.equal(lamp[2].length, 3); assert.ok(lamp[1] > 0 && lamp[1] < 10, key); }
    assert.equal(light.film.length, 5);
    assert.ok(['light', 'dark'].includes(light.mode) && light.around > 0 && light.fill >= 0 && light.shade >= 0, key);
    assert.ok(!light.studio === !light.sheet, `${key}: a plain backdrop goes with the reflections of a studio`);
  }
  assert.equal(lightNamed('nothing'), LIGHTS.room);
  assert.equal(lightNamed('toString'), LIGHTS.room);
});

test('everything FORM ships is in the credits, with a licence that fits', () => {
  const here = (path) => new URL(`../${path}`, import.meta.url), credits = JSON.parse(readFileSync(here('src/credits.json'), 'utf8'));
  const fits = ['MIT', 'Apache-2.0', 'MPL-2.0', 'GPL-3.0-or-later', 'ODC-By-1.0', 'CC-BY-4.0', 'CC0-1.0', 'OFL-1.1'], files = credits.flatMap((entry) => entry.files);
  for (const entry of credits) { assert.ok(fits.includes(entry.licence), entry.name); assert.match(entry.link, /^https:/); assert.ok(entry.credit && entry.use, entry.name); }
  for (const folder of readdirSync(here('vendor'))) assert.ok(files.some((file) => file.startsWith(`vendor/${folder}`)), folder);
  for (const picture of readdirSync(here('brand/places')).filter((name) => !name.endsWith('.md'))) assert.ok(files.includes(`brand/places/${picture}`), picture);
  const textures = [...readFileSync(here('tools/fetch_textures.py'), 'utf8').matchAll(/"([a-z-]+)": "([A-Z][a-z]+\d+)"/g)];
  assert.equal(textures.length, 6);
  for (const [, name, asset] of textures) assert.ok(credits.some((entry) => entry.name === asset && entry.files.includes(`textures/${name}`)), name);
});
