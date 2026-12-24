import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLines } from '../../server/pictureText.js';

test('what Claude reads is kept to boxes on the picture that hold something', () => {
  const lines = cleanLines([
    { text: ' SALE ', x: 0.1, y: 0.2, width: 0.3, height: 0.1 },
    { text: '', x: 0.1, y: 0.2, width: 0.3, height: 0.1 },
    { text: 'nothing', x: 0.1, y: 0.2, width: 0, height: 0.1 },
    { text: 'past the edge', x: 0.9, y: 0.95, width: 0.5, height: 0.5 },
    { text: 'off it', x: -1, y: 2, width: 0.5, height: 0.5 },
  ]);
  assert.deepEqual(
    lines.map((l) => l.text),
    ['SALE', 'past the edge'],
  );
  assert.ok(Math.abs(lines[1].x + lines[1].width - 1) < 1e-9);
  assert.ok(Math.abs(lines[1].y + lines[1].height - 1) < 1e-9);
  assert.deepEqual(cleanLines(null), []);
  assert.equal(
    cleanLines(
      Array.from({ length: 60 }, () => ({
        text: 'x',
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      })),
    ).length,
    40,
  );
});
