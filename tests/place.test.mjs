import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const source = readFileSync(new URL('../src/look/place.js', import.meta.url), 'utf8');
const files = [...source.matchAll(/file: '\/(brand\/places\/[\w-]+\.jpg)'/g)].map((match) => match[1]);

test('every place has its picture, twice as wide as high, and names its source', () => {
  assert.ok(files.length > 0);
  const credits = readFileSync(new URL('../brand/places/README.md', import.meta.url), 'utf8');
  for (const file of files) {
    const path = new URL(`../${file}`, import.meta.url), data = readFileSync(path);
    assert.ok(statSync(path).size < 8e6, `${file} is too large`);
    let at = 2;
    while (at < data.length && !(data[at + 1] >= 0xc0 && data[at + 1] <= 0xc2)) at += 2 + data.readUInt16BE(at + 2);
    assert.equal(data.readUInt16BE(at + 7), 2 * data.readUInt16BE(at + 5));
    assert.match(credits, new RegExp(file.split('/').pop()));
  }
});
