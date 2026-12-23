import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AI_SIZES, chooseAi, suitableAi } from '../tools/setup.mjs';

test('a computer is offered an AI that fits its memory', () => {
  assert.equal(suitableAi(8 * 2 ** 30), 'light');
  assert.equal(suitableAi(16 * 2 ** 30), 'normal');
  assert.equal(suitableAi(32 * 2 ** 30), 'full');
});

test('choosing an AI keeps the keys and changes only the AI', () => {
  const folder = mkdtempSync(join(tmpdir(), 'form-setup-'));
  const file = join(folder, '.env');
  try {
    writeFileSync(file, '# my keys\r\nFREESOUND_API_KEY=abc\r\nOLLAMA_MODEL=old\r\n\r\n');
    chooseAi('normal', file);
    chooseAi('light', file);
    const { model } = AI_SIZES.light;
    assert.equal(readFileSync(file, 'utf8'), `# my keys\nFREESOUND_API_KEY=abc\nOLLAMA_MODEL=${model}\nOLLAMA_VISION_MODEL=${model}\nOLLAMA_PLANNER_MODEL=${model}\n`);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
