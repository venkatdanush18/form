// Checks for lessons, working animations and sharing. Run: node --test tests/upgrades.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSharing, lanAddress } from '../share.mjs';

const vendor = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: vendor, shortCircuit: true } : next(name, context)) });
const THREE = await import('three');
const { designedMotions, placeDesigned, splitCopies, surfaceCentre } = await import('../src/upgrades/mechanisms.js');
const { planMotions, spinAxis, motionNote, machineFor, pistonPhases, pistonDrop } = await import('../src/upgrades/machines.js');
const { lungs } = await import('../src/upgrades/breath.js');
const { buildQuiz, buildStory, clue, lessonParts } = await import('../src/upgrades/story.js');

const part = (id, size, center = [0, 0, 0], description = '') => ({ id, name: id, size, center, description });

test('wheels, shafts and blades turn around the right axis', () => {
  assert.equal(spinAxis([0.2, 0.6, 0.6], 'Wheel'), 0);
  assert.equal(spinAxis([1.4, 0.1, 0.1], 'Shaft'), 0);
  assert.equal(spinAxis([1.73, 1.5, 0.1], 'Blades'), 2);
});

test('only parts that should move do, and one shaft line shares a speed', () => {
  const motions = planMotions([
    part('Fan case', [1, 1, 1]), part('Rotor', [0.3, 0.3, 0.8]), part('Shaft', [0.1, 0.1, 2]), part('Stator', [0.6, 0.6, 0.7]), part('Steering wheel', [0.4, 0.4, 0.1]),
    part('Rotor gear', [0.3, 0.3, 0.05]), part('Small gear', [0.1, 0.1, 0.05], [0.2, 0, 0]), part('Heating element', [1, 0.1, 0.1]), part('Shaft bearing', [0.2, 0.2, 0.1]), part('Fan motor', [0.2, 0.2, 0.3]), part('Chuck key', [0.1, 0.1, 0.3]),
  ]);
  assert.deepEqual(motions.map((motion) => [motion.id, motion.kind]), [['Rotor', 'spin'], ['Shaft', 'spin'], ['Rotor gear', 'spin'], ['Small gear', 'spin'], ['Heating element', 'glow']]);
  assert.equal(motions[0].turns, motions[1].turns);
  assert.ok(Math.abs(motions[3].turns + 3) < 1e-9, 'a gear a third of the size turns three times as fast, the other way');
});

test('a bicycle works from the pedals to the wheels', () => {
  const parts = [part('Chainring', [0.01, 0.18, 0.18], [0, 0.3, 0]), part('Right crank arm', [0.02, 0.19, 0.03], [0.07, 0.215, 0]), part('Left pedal', [0.09, 0.02, 0.07], [-0.12, 0.47, 0]), part('Rear sprocket', [0.02, 0.09, 0.09], [0, 0.34, -0.5]), part('Rear wheel', [0.03, 0.6, 0.6], [0, 0.34, -0.5]), part('Front wheel', [0.03, 0.6, 0.6], [0, 0.34, 0.5]), part('Chain', [0.01, 0.1, 0.6]), part('Frame', [0.1, 0.6, 1])];
  const by = Object.fromEntries(planMotions(parts, false, 'Bicycle').map((motion) => [motion.id, motion]));
  assert.deepEqual(by['Right crank arm'].pivot, [0, 0.3, 0]);
  assert.ok(by['Left pedal'].level && by['Left pedal'].pivot);
  assert.ok(Math.abs(by['Rear sprocket'].turns - 2) < 1e-9);
  assert.equal(by['Rear wheel'].turns, by['Rear sprocket'].turns);
  assert.equal(by['Front wheel'].turns, by['Rear wheel'].turns);
  assert.ok(!by.Frame && !by.Chain);
});

test('a wind turbine turns slowly up to its gearbox and fast after it', () => {
  const inside = (item, parent) => ({ ...item, parent });
  const parts = [inside(part('High-speed shaft', [0.3, 0.3, 2], [0, 82, -2]), 'Low-speed shaft'), inside(part('Low-speed shaft', [0.8, 0.8, 3], [0, 82, 2]), 'Hub'), part('Blades', [80, 80, 2.6], [0, 82, 6]), inside(part('Hub', [3.7, 3.7, 2], [0, 82, 6.5]), 'Low-speed shaft'), part('Tower', [4.6, 80, 4.6], [0, 40, 0])];
  const turns = Object.fromEntries(planMotions(parts, false, 'Wind turbine').map((motion) => [motion.id, motion.turns]));
  assert.deepEqual([turns.Blades, turns.Hub, turns['Low-speed shaft']], [1, 1, 1]);
  assert.ok(turns['High-speed shaft'] >= 10);
});

test('pistons follow the crankshaft, in firing order, inside their block', () => {
  const parts = [part('Engine block', [0.5, 0.44, 0.56]), { ...part('Pistons', [0.08, 0.08, 0.5]), piece: [0.08, 0.08, 0.08], copies: 4, parent: 'Engine block' }, { ...part('Crankshaft', [0.09, 0.09, 0.48]), parent: 'Engine block' }, part('Front wheels', [1.8, 0.44, 0.44], [0, 0, 2]), part('Rear wheels', [1.8, 0.44, 0.44], [0, 0, -2])];
  const [pistons, crank, front] = planMotions(parts, false, 'Car');
  assert.equal(pistons.axis, 1);
  assert.deepEqual(pistons.phases, [0, 0.5, 0.5, 0]);
  assert.ok(pistons.reach > 0.03 && pistons.reach <= 0.18);
  assert.equal(crank.turns, 1);
  assert.equal(front.turns, 0.25);
  assert.ok(pistonDrop(0) < 1e-9 && Math.abs(pistonDrop(0.5) - 1) < 1e-9);
  // One cylinder reaches the top for every firing stroke, which is when the engine is heard.
  for (const count of [1, 2, 3, 4, 6]) for (let fire = 0; fire < count; fire += 1) assert.ok(pistonPhases(count).some((phase) => pistonDrop(phase + fire * 2 / count) < 1e-6), `${count} cylinders, stroke ${fire}`);
});

test('things that do not run by themselves keep still, and FORM says what it does not know', () => {
  assert.deepEqual(planMotions([part('Blades', [1, 0.1, 0.2]), part('Pivot', [0.1, 0.1, 0.1])], false, 'Scissors'), []);
  assert.deepEqual(planMotions([part('Casters', [1, 0.1, 1]), part('Piston rod', [0.1, 0.4, 0.1])], false, 'Office chair'), []);
  assert.match(motionNote('Office chair', []), /no parts that run by themselves/);
  assert.match(motionNote('Flux gadget', []), /cannot tell/);
  assert.match(motionNote('Flux gadget', [{ kind: 'spin' }]), /does not know the real speed/);
  assert.match(motionNote('Desk fan', [{ kind: 'spin' }]), /1,250 turns a minute/);
  assert.equal(machineFor('Wind turbine').slower, 1);
});

test('lungs fill and empty smoothly once a breath', () => {
  assert.ok(lungs(0) < 1e-9 && Math.abs(lungs(1.6) - 1) < 1e-9 && lungs(3.6) === 0);
  for (let t = 0; t < 8; t += 0.01) assert.ok(Math.abs(lungs(t + 0.01) - lungs(t)) < 0.011);
});

test('hearts beat, with the upper chambers first', () => {
  const [atrium, ventricle] = planMotions([part('Cavity of left atrium', [1, 1, 1]), part('Cavity of left ventricle', [1, 1, 1])], true);
  assert.equal(atrium.kind, 'beat');
  assert.ok(atrium.phase < ventricle.phase);
});

test('four wheels in one mesh become four pieces that turn on their own axles', () => {
  const wheel = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 24).rotateZ(Math.PI / 2).toNonIndexed();
  const spots = [[-1, 0, -2], [1, 0, -2], [-1, 0, 2], [1, 0, 2]];
  const merged = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(spots.flatMap((spot) => [...wheel.clone().translate(...spot).attributes.position.array])), 3));
  const pieces = splitCopies(merged);
  assert.equal(pieces.length, 4);
  const centres = pieces.map((piece) => surfaceCentre(piece.geometry).toArray().map((value) => Math.round(value * 100) / 100 + 0));
  assert.deepEqual(centres.sort(), spots.sort());
  assert.equal(splitCopies(wheel).length, 1);
});

test('a story follows the action, and a clue does not give the answer away', () => {
  const parts = [part('Battery pack', [1, 1, 1], undefined, 'Stores energy'), part('Trigger', [1, 1, 1], undefined, 'Controls speed'), part('Rotor', [1, 1, 1], undefined, 'Turns inside the stator'), part('Chuck', [1, 1, 1], undefined, 'The chuck grips the drill bit')];
  const story = buildStory('Cordless drill', parts, [], false);
  assert.deepEqual(story.slice(1).map((step) => step.parts[0]), ['Battery pack', 'Trigger', 'Rotor', 'Chuck']);
  assert.ok(!/chuck/i.test(clue(parts[3])));
  const quiz = buildQuiz(lessonParts(parts, story), () => 0.5);
  assert.equal(new Set(quiz.map((question) => question.id)).size, 4);
});

const store = mkdtempSync(join(tmpdir(), 'form-share-'));
const sharing = createSharing({ root: fileURLToPath(new URL('..', import.meta.url)), store, port: 0 });
const control = createServer((incoming, response) => sharing.control(incoming, response, new URL(incoming.url, 'http://x').pathname)).listen(0, '127.0.0.1');
await new Promise((ready) => { control.once('listening', ready); });
after(() => { sharing.stop(); control.closeAllConnections(); control.close(); rmSync(store, { recursive: true, force: true }); });

const send = (port, path, { method = 'GET', body, headers = {} } = {}) => new Promise((done, fail) => {
  const outgoing = request({ hostname: '127.0.0.1', port, path, method, headers }, (response) => {
    let text = '';
    response.on('data', (chunk) => { text += chunk; });
    response.on('end', () => done({ status: response.statusCode, text, headers: response.headers }));
  }).on('error', fail);
  outgoing.end(body);
});

test('a shared model is reachable by its link only, until sharing stops', { skip: !lanAddress() && 'needs a local network' }, async () => {
  const port = control.address().port;
  const { id } = JSON.parse((await send(port, '/form/share', { method: 'POST' })).text);
  assert.equal((await send(port, `/form/share/${id}/publish`, { method: 'POST' })).status, 400);
  await send(port, `/form/share/${id}/model.glb`, { method: 'PUT', body: 'glTF-bytes' });
  await send(port, `/form/share/${id}/manifest.json`, { method: 'PUT', body: '{}' });
  assert.equal((await send(port, `/form/share/${id}/evil.html`, { method: 'PUT', body: 'x' })).status, 405);
  const url = new URL(JSON.parse((await send(port, `/form/share/${id}/publish`, { method: 'POST' })).text).url);
  assert.equal((await send(url.port, url.pathname)).status, 200);
  assert.equal((await send(url.port, `${url.pathname}model.glb`)).text, 'glTF-bytes');
  const range = await send(url.port, `${url.pathname}model.glb`, { headers: { range: 'bytes=0-3' } });
  assert.deepEqual([range.status, range.text, range.headers['content-range']], [206, 'glTF', 'bytes 0-3/10']);
  for (const path of ['/', '/.env', '/server.mjs', '/src/main.js', '/form/share', '/api/health', `/m/${'A'.repeat(22)}/`, '/viewer/../server.mjs', '/viewer/%2e%2e/.env.example', '/vendor/three/..%2f..%2fserver.mjs']) assert.equal((await send(url.port, path)).status, 404, path);
  assert.equal((await send(url.port, '/form/share', { method: 'POST' })).status, 405);
  await send(port, '/form/share', { method: 'DELETE' });
  await assert.rejects(send(url.port, url.pathname));
});

test('other websites cannot start sharing', async () => {
  const port = control.address().port;
  assert.equal((await send(port, '/form/share', { method: 'POST', headers: { origin: 'https://example.org' } })).status, 403);
  assert.equal((await send(port, '/form/share', { method: 'POST', headers: { host: 'example.org' } })).status, 403);
});

test('loose blades turn around their hub, two rotors apart, and an unknown hub is not guessed', async () => {
  const { stretch, hangOnHubs } = await import('../src/upgrades/rotors.js');
  const blade = (hub, angle, length = 1) => { const points = []; for (let t = 0; t <= 20; t += 1) for (const w of [-0.05, 0.05]) { const r = 0.1 + (t / 20) * length, [x, y] = [Math.cos(angle) * r - Math.sin(angle) * w, Math.sin(angle) * r + Math.cos(angle) * w]; points.push([hub[0], hub[1] + y, hub[2] + x]); } return { axis: 1, lone: true, ...stretch(points) }; };
  const third = Math.PI * 2 / 3, rotor = (hub) => [0.3, 0.3 + third, 0.3 + 2 * third].map((angle) => blade(hub, angle));
  const both = hangOnHubs([...rotor([0, 5, 0]), ...rotor([0, 5, 6])]);
  for (const [i, { pivot, axis }] of both.entries()) {
    assert.equal(axis, 0);
    [0, 5, i < 3 ? 0 : 6].forEach((value, k) => assert.ok(Math.abs(pivot[k] - value) < 0.02, `blade ${i}`));
  }
  assert.deepEqual(hangOnHubs([blade([0, 0, 0], 1)]), [{ still: true }]);
  const pair = hangOnHubs([blade([0, 0, 0], 0), blade([0, 0, 0], Math.PI)]);
  assert.ok(Math.hypot(...pair[0].pivot) < 0.02, 'two opposite blades');
  const round = []; for (let k = 0; k < 90; k += 1) round.push([0, Math.cos(k / 14.3) , Math.sin(k / 14.3)]);
  assert.deepEqual(hangOnHubs([{ axis: 0, ...stretch(round) }]), [null], 'a whole rotor turns around its own middle');
});

test('a pet called "Golden House" does not make a dog silent', async () => {
  const { soundFor } = await import('../src/teacher/sound.js');
  const { machineFor } = await import('../src/upgrades/machines.js');
  assert.equal(soundFor('dog').key, 'unknown');
  assert.equal(machineFor('Ella of Golden House').known, false);
  assert.equal(soundFor('Motorcycle model').key, 'motorcycle');
});

test('the trust mark never calls a guess checked', async () => {
  const { trustOf } = await import('../src/choose/trust.js');
  const of = (assembly) => trustOf({ name: 'Red Fort', assembly })?.key;
  assert.equal(of({ kind: 'artist-model', closest: 'fort' }), 'similar');
  assert.equal(of({ kind: 'artist-model' }), 'guess');
  assert.equal(of({ kind: 'artist-model', chosen_by_person: true }), 'chosen');
  assert.equal(of({ kind: 'cad-assembly', recognisable: false, checked: true }), 'similar');
  assert.equal(of({ kind: 'cad-assembly', planned_by: 'FORM temple kit, filled in by a model (local)' }), 'made');
  assert.equal(trustOf(null), null);
});

test('a sound is shown on a part only when that part is certain', async () => {
  const { sourceOf } = await import('../src/sounds/where.js');
  const parts = [{ id: 'a', name: 'Engine block', description: '' }, { id: 'b', name: 'Horn', description: 'The name “Horn” is an AI guess, so check it.' }];
  assert.deepEqual(sourceOf('Starting a car and driving', parts).ids, ['a']);
  assert.deepEqual(sourceOf('Car horn', parts).ids, []);
  assert.match(sourceOf('Car horn', parts).why, /horn/);
  assert.equal(sourceOf('Barking of a dog', []).why.includes('throat'), true);
  assert.deepEqual(sourceOf('Something odd', parts), { ids: [], why: '' });
});

const machineOf = async (name, parts) => {
  const { Mechanism } = await import('../src/upgrades/mechanisms.js');
  const three = await import('three');
  const geometryById = new Map(), components = parts.map(([title, geometry, home], i) => {
    const group = new three.Group();
    group.position.set(...home);
    group.add(new three.Mesh(geometry));
    geometryById.set(`p${i}`, group);
    return { id: `p${i}`, name: title, description: '', home: new three.Vector3(...home) };
  });
  const machine = new Mechanism({ components, geometryById, info: () => ({ name, assembly: { kind: 'artist-model', title: name } }) });
  return { machine, components, moves: machine.plan().map(({ id }) => components.find((part) => part.id === id).name) };
};

test('cabins go round with a Ferris wheel and hang level, bolts on a housing stay', async () => {
  const three = await import('three');
  const around = (title, count, radius) => Array.from({ length: count }, (_, i) => [`${title} ${i + 1}`, new three.BoxGeometry(0.2, 0.2, 0.2), [Math.cos(i / count * 2 * Math.PI) * radius, 3 + Math.sin(i / count * 2 * Math.PI) * radius, 0]]);
  const wheel = ['Wheel', new three.CylinderGeometry(2, 2, 0.2, 48).rotateX(Math.PI / 2), [0, 3, 0]];
  const { machine, components, moves } = await machineOf('ferris wheel', [wheel, ...around('Carriage', 8, 2), ['Stairs', new three.BoxGeometry(1, 0.3, 1), [0, 0.2, 1]]]);
  assert.equal(moves.filter((name) => /Carriage/.test(name)).length, 8);
  assert.ok(!moves.includes('Stairs'));
  machine.start();
  machine.turns = 0.25;
  machine.tick();
  const { pivot, home } = machine.rigs.find((rig) => rig.part === components[1]).pieces[0];
  assert.ok(Math.abs(pivot.position.clone().sub(home).length() - 2 * Math.SQRT2) < 0.02, 'a quarter turn carries the cabin a quarter of the way round');
  assert.ok(Math.abs(pivot.quaternion.w) > 0.999, 'the cabin stays level');
  const bolted = await machineOf('turbo charger', [['Turbine wheel', wheel[1].clone(), [0, 3, 0]], ...around('Bolt', 6, 2)]);
  assert.ok(!bolted.moves.some((name) => /Bolt/.test(name)));
});

test('blades turn whatever language their names are in', async () => {
  const three = await import('three');
  const blade = (angle) => new three.BoxGeometry(1.4, 0.02, 0.2).translate(1, 0, 0).rotateY(angle);
  const { moves } = await machineOf('ceiling fan', [['Motor', new three.CylinderGeometry(0.25, 0.25, 0.2, 32), [0, 3, 0]], ...[0, 1, 2].map((i) => [`Pakha ${i + 1}`, blade(i * 2 * Math.PI / 3), [0, 3, 0]])]);
  assert.equal(moves.filter((name) => /Pakha/.test(name)).length, 3);
});

test('wheels turn whatever language their names are in, a bolt head called a shaft does not', async () => {
  const three = await import('three');
  const tyre = () => new three.TorusGeometry(0.3, 0.03, 12, 48).rotateY(Math.PI / 2), frame = ['Frame', new three.BoxGeometry(0.05, 0.5, 0.9), [0, 0.6, 0]];
  const { moves } = await machineOf('bicycle', [frame, ['Rueda 1', tyre(), [0, 0.33, 0.55]], ['Rueda 2', tyre(), [0, 0.33, -0.55]]]);
  assert.deepEqual(moves.sort(), ['Rueda 1', 'Rueda 2']);
  const cap = (z) => ['Cap', new three.CylinderGeometry(0.05, 0.05, 0.04, 32).rotateZ(Math.PI / 2), [0, 0.05, z]];
  assert.deepEqual((await machineOf('V8 engine', [['Block', new three.BoxGeometry(0.4, 0.5, 0.8), [0, 0.25, 0]], cap(0.2), cap(-0.2)])).moves, []);
});

test('the broad blades of a table fan turn, its cage and the fins of a submarine do not', async () => {
  const three = await import('three');
  const hub = (at) => ['Cap', new three.CylinderGeometry(0.15, 0.15, 0.1, 32).rotateX(Math.PI / 2), [0, 3, at]];
  // A leaf that faces along the axle, a little twisted, and a flat fin that stands edge-on to it.
  const leaf = (angle) => { const shape = new three.CircleGeometry(0.45, 24).scale(1, 0.7, 1).rotateX(0.4).translate(0.62, 0, 0).rotateZ(angle), back = shape.clone(); back.setIndex([...shape.index.array].reverse()); return [shape, back]; };
  const twoSided = (angle) => { const [front, back] = leaf(angle), all = new three.BufferGeometry(), a = front.toNonIndexed(), b = back.toNonIndexed(); all.setAttribute('position', new three.Float32BufferAttribute([...a.attributes.position.array, ...b.attributes.position.array], 3)); return all; };
  const fan = await machineOf('table fan', [hub(0), ...[0, 1, 2].map((i) => [`Leaf ${i + 1}`, twoSided(i * 2 * Math.PI / 3), [0, 3, 0]]), ['Base', new three.BoxGeometry(1.4, 0.1, 1.4), [0, 0.05, 0]], ['Cage', new three.TorusGeometry(1.2, 0.01, 6, 48), [0, 3, 0]]]);
  assert.deepEqual(fan.moves.filter((name) => /Leaf/.test(name)).length, 3);
  assert.ok(!fan.moves.some((name) => /Base|Cage/.test(name)));
  const fins = await machineOf('submarine', [hub(0), ...[0, 1, 2, 3].map((i) => [`Piece ${i + 1}`, new three.BoxGeometry(0.9, 0.05, 0.6).translate(0.6, 0, 0).rotateZ(i * Math.PI / 2), [0, 3, 0]]), ['Hull', new three.BoxGeometry(1, 1, 8), [0, 3, -4.5]]]);
  assert.ok(!fins.moves.some((name) => /Piece/.test(name)), fins.moves.join());
});

test('parts of a described object turn by themselves and are carried by what holds them', () => {
  const spin = (name, axis, speed, more = {}) => ({ id: name, name, moves: { kind: 'spin', axis, pivot: [0, 0, 0], speed, ...more } });
  const motions = designedMotions([
    { id: 'Frame', name: 'Frame', moves: null }, spin('Ring 1', [0, 1, 0], 0.25), spin('Ring 2', [1, 0, 0], 0.25, { on: 'Ring 1' }),
    { id: 'Motor', name: 'Motor', moves: { kind: 'ride', on: 'Ring 1' } }, spin('Broken', [0, 1], 1), { id: 'Lost', name: 'Lost', moves: { kind: 'ride', on: 'Nobody' } },
  ]);
  assert.deepEqual(motions.map((motion) => motion.id), ['Ring 1', 'Ring 2', 'Motor']);
  const at = (id, spun) => new THREE.Vector3(0, 0, 1).applyMatrix4(placeDesigned(motions, spun).get(id)).toArray().map((value) => Math.round(value * 1000) / 1000 + 0);
  assert.deepEqual(at('Ring 1', 1), [1, 0, 0]);
  assert.deepEqual(at('Motor', 1), [1, 0, 0]);
  assert.deepEqual(at('Ring 2', 1), [0, -1, 0]);
  assert.deepEqual(at('Ring 2', 0), [0, 0, 1]);
});

test('the report says what is missing from a description', async () => {
  const { reportOf } = await import('../src/describe/index.js');
  const report = reportOf({ asked: { asked: [{ asked: 'wheels', built: true }, { asked: 'wings', built: false }], built: 1, of: 2, left_out: ['smoke'] } });
  assert.match(report.title, /^1 of 2/);
  assert.deepEqual(report.lines.map((line) => line.good), [true, false, false]);
});
