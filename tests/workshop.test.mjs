import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test as check } from 'node:test';

const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const { DESIGNS, gearOutline, starting } = await import('../src/workshop/designs.js');
const { GRAVITY, MATERIALS, arm, section, strength, test } = await import('../src/workshop/strength.js');
const { bounds, openEdges, touching, volume } = await import('../src/making/solid.js');
const near = (a, b, share = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * share, `${a} is not near ${b}`);

check('every design is made of closed solids, at its smallest, usual and largest sizes', () => {
  for (const [key, design] of Object.entries(DESIGNS)) for (const pick of ['low', 'value', 'high']) {
    const sizes = Object.fromEntries(design.sizes.map((item) => [item.key, item[pick]]));
    for (const { name, mesh } of design.build(sizes)) {
      assert.equal(openEdges(mesh).length, 0, `${key} ${pick}: ${name} is open`);
      assert.equal(touching(mesh), 0, `${key} ${pick}: ${name} touches itself`);
      assert.ok(volume(mesh) > 0, `${key} ${pick}: ${name} is inside out`);
    }
  }
});

check('bending agrees with the formulas in a textbook', () => {
  const block = section([{ wide: 20, tall: 6, at: 0 }]);
  near(block.I, 20 * 6 ** 3 / 12);
  const { sag, worst } = arm(50, () => block, 3000);
  near(sag, 50 ** 3 / (3 * 3000 * block.I)); // F L^3 / 3 E I
  near(worst.stress, 6 * 50 / (20 * 6 ** 2)); // 6 F L / b h^2
  const beam = DESIGNS.bridge.beam({ span: 160, wide: 24, tall: 14, web: 100 }), result = test(beam, MATERIALS.pla, 'lying', 10), I = 24 * 14 ** 3 / 12;
  near(result.sag, 10 * GRAVITY * 160 ** 3 / (48 * 3000 * I)); // F L^3 / 48 E I
  near(result.most * GRAVITY, 4 * strength(MATERIALS.pla) * I / 7 / 160);
});

check('the lessons in the numbers are true', () => {
  const hook = (more, print = 'lying') => test(DESIGNS.hook.beam({ ...starting('hook'), ...more }), MATERIALS.pla, print, 5);
  near(hook({ thick: 12 }).most / hook({ thick: 6 }).most, 4); // twice as thick, four times as strong
  assert.ok(hook({}, 'standing').most < hook({}).most * 0.6);
  assert.equal(hook({}).failed, false);
  assert.equal(test(DESIGNS.hook.beam(starting('hook')), MATERIALS.pla, 'lying', hook({}).most + 0.1).failed, true);
  const bracket = (rib) => test(DESIGNS.bracket.beam({ ...starting('bracket'), rib }), MATERIALS.pla, 'lying', 5);
  assert.ok(bracket(50).most > bracket(0).most * 4 && bracket(50).sag < bracket(0).sag / 10);
  // Per gram, an I shape carries more than a full block.
  const shape = (web) => { const sizes = { ...starting('bridge'), web }; return test(DESIGNS.bridge.beam(sizes), MATERIALS.pla, 'lying', 1).most / volume(DESIGNS.bridge.build(sizes)[0].mesh); };
  assert.ok(shape(20) > shape(100) * 1.3);
});

check('a phone stands until its middle passes the end of the foot', () => {
  const { tip } = DESIGNS.stand, sizes = starting('stand');
  assert.equal(tip(sizes).stands, true);
  assert.equal(tip({ ...sizes, lean: 45, foot: 40 }).stands, false);
});

check('gear teeth mesh without cutting into each other', () => {
  const module = 1.5, one = 12, two = 36, apart = (one + two) * module / 2, inside = ([x, y], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit; } return hit; };
  const spin = (outline, angle, x) => outline.map(([a, b]) => [a * Math.cos(angle) - b * Math.sin(angle) + x, a * Math.sin(angle) + b * Math.cos(angle)]);
  for (let step = 0; step < 12; step += 1) {
    const turn = step / 12 * 2 * Math.PI / one, a = spin(gearOutline(one, module), turn, 0), b = spin(gearOutline(two, module), Math.PI + Math.PI / two - turn * one / two, apart);
    const cut = [...a.filter((point) => inside(point, b)), ...b.filter((point) => inside(point, a))];
    assert.ok(cut.length <= 1, `${cut.length} corners overlap at step ${step}`);
  }
});
