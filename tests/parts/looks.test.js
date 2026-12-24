import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOOKS,
  lookTokens,
  canTakeLook,
  lookBeside,
  mixHex,
} from '../../src/backend/design/looks.js';

const lum = (h) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('every look reads: its text, muted text and buttons pass AA', () => {
  for (const l of LOOKS) {
    const p = l.palette;
    assert.ok(ratio(p.text, p.bg) >= 4.5, `${l.name} text on bg`);
    assert.ok(ratio(p.text, p.surface) >= 4.5, `${l.name} text on surface`);
    assert.ok(
      ratio(p.muted, p.bg) >= 4.5,
      `${l.name} muted on bg ${ratio(p.muted, p.bg).toFixed(2)}`,
    );
    assert.ok(
      ratio(p.muted, p.surface) >= 4.5,
      `${l.name} muted on surface ${ratio(p.muted, p.surface).toFixed(2)}`,
    );
    assert.ok(
      ratio(p.onAccent, p.accent) >= 4.5,
      `${l.name} on accent ${ratio(p.onAccent, p.accent).toFixed(2)}`,
    );
    assert.ok(
      ratio(p.accent, p.bg) >= 3,
      `${l.name} accent on bg ${ratio(p.accent, p.bg).toFixed(2)}`,
    );
  }
  assert.equal(new Set(LOOKS.map((l) => l.id)).size, LOOKS.length);
});

const tokens = [
  { name: '--color-bg', value: '#f4efe4', type: 'color' },
  { name: '--color-heading', value: '#111111', type: 'color' },
  { name: '--color-muted', value: '#666666', type: 'color', dark: '#999999' },
  { name: '--color-on-accent', value: '#123456', type: 'color' },
  { name: '--color-sage', value: '#dfe6d3', type: 'color' },
  { name: '--color-shadow', value: 'var(--color-text)', type: 'color' },
  { name: '--font-heading', value: "'Inter', sans-serif", type: 'fontFamily' },
  { name: '--font-body', value: "'Inter', sans-serif", type: 'fontFamily' },
  { name: '--font-mono', value: 'monospace', type: 'fontFamily' },
  { name: '--space-2', value: '8px', type: 'dimension' },
];

test('variables change by their names, the rest stay', () => {
  const forest = LOOKS.find((l) => l.id === 'forest');
  const out = Object.fromEntries(
    lookTokens(tokens, forest).map((t) => [t.name, t]),
  );
  assert.equal(out['--color-bg'].value, forest.palette.bg);
  assert.equal(out['--color-heading'].value, forest.palette.text);
  assert.equal(out['--color-on-accent'].value, forest.palette.onAccent);
  assert.equal(
    out['--color-sage'].value,
    mixHex(forest.palette.bg, forest.palette.accent, 0.14),
  );
  assert.equal(out['--color-muted'].dark, undefined);
  assert.equal(
    out['--font-heading'].value,
    "'DM Serif Display', Georgia, serif",
  );
  assert.equal(out['--font-body'].value, "'DM Sans', system-ui, sans-serif");
  assert.equal(out['--font-mono'], undefined);
  assert.equal(out['--space-2'], undefined);
  assert.equal(out['--color-shadow'], undefined);
});

test('what can take a look, and going through them', () => {
  assert.equal(canTakeLook(tokens), true);
  assert.equal(
    canTakeLook([{ name: '--space-2', value: '8px', type: 'dimension' }]),
    false,
  );
  assert.equal(canTakeLook([]), false);
  assert.equal(lookBeside(LOOKS[0].id, -1), LOOKS.at(-1));
  assert.equal(lookBeside(LOOKS.at(-1).id, 1), LOOKS[0]);
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
});
