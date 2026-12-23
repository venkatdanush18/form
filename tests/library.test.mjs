// Checks for the ready objects. Run: node --test tests/library.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { address, named, shelves } from '../src/library/find.js';

const here = new URL('../', import.meta.url);
const items = JSON.parse(readFileSync(new URL('library/index.json', here), 'utf8'));

test('every ready object has all it needs', () => {
  const names = items.flatMap((item) => [item.name, ...(item.also || [])]);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length, 'two objects share a name');
  let bundled = 0;
  for (const item of items) {
    assert.match(item.id, /^[a-z0-9-]+$/);
    for (const field of ['name', 'group', 'credit', 'licence', 'picture']) assert.ok(item[field], `${item.id} has no ${field}`);
    assert.ok(existsSync(new URL(`.${item.picture}`, here)), `${item.id} has no picture file`);
    const { schema, object, parts } = JSON.parse(readFileSync(new URL(`library/${item.id}/manifest.json`, here), 'utf8'));
    assert.equal(schema, 'voir.object-manifest/v1');
    assert.equal(object.assembly.kind, item.kind);
    assert.ok(parts.length > 1 && object.asset_credit && object.asset_license);
    assert.equal(existsSync(new URL(`library/${item.id}/lesson.json`, here)), !!item.lesson, `${item.id}: "lesson" does not match the folder`);
    if (item.lesson) {
      const known = new Set(parts.map((part) => part.given_name || part.mesh_name));
      for (const step of JSON.parse(readFileSync(new URL(`library/${item.id}/lesson.json`, here), 'utf8')).steps) for (const name of step.parts) assert.ok(known.has(name), `${item.id}: the model has no part called ${name}`);
    }
    if (item.bundled) { bundled += item.bytes; assert.equal(statSync(new URL(`library/${item.id}/model.glb`, here)).size, item.bytes); } else assert.match(address(item), /^https:/);
  }
  assert.ok(bundled < 30e6, 'the installer would become too big');
});

test('only the same name opens a ready object', () => {
  assert.equal(named(items, ' the Human  heart ')?.id, 'heart');
  assert.equal(named(items, 'jet-engine')?.id, 'jet-engine');
  assert.equal(named(items, 'heart surgery robot'), undefined);
  assert.equal(named(items, 'jet'), undefined);
});

test('a model comes from this computer or over https, never from anywhere else', () => {
  assert.equal(address({ id: 'a', bundled: true }), '/library/a/model.glb');
  for (const url of [undefined, 'http://x.test/a.glb', 'javascript:1']) assert.throws(() => address({ name: 'A', url }));
  assert.deepEqual(shelves([{ group: 'B', id: 1 }, { group: 'A', id: 2 }, { group: 'B', id: 3 }]).map(([group, list]) => [group, list.length]), [['B', 2], ['A', 1]]);
});
