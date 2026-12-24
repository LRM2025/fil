import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODES,
  THEMES,
  THEME_PROPS,
  themeById,
  themeSwatch,
  themeTokens,
} from '../../src/data/themes.js';

const HEX = /^#[0-9a-f]{6}$/;
const RGBA = /^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, [\d.]+\)$/;

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test('System, Light and Dark, System first', () => {
  assert.deepEqual(
    MODES.map((m) => m.id),
    ['system', 'light', 'dark'],
  );
});

test('Fil’s own theme comes first and leaves the stylesheet alone', () => {
  assert.equal(THEMES[0].id, 'fil');
  assert.equal(themeTokens('fil', 'dark'), null);
  assert.equal(themeTokens('fil', 'light'), null);
  assert.equal(themeById('nope').id, 'fil');
});

test('every colour theme sets the same tokens, as colours', () => {
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const t of THEMES.slice(1))
    for (const mode of ['dark', 'light']) {
      const tokens = themeTokens(t.id, mode);
      assert.deepEqual(
        Object.keys(tokens).sort(),
        [...THEME_PROPS].sort(),
        t.id,
      );
      for (const [k, v] of Object.entries(tokens))
        assert.ok(HEX.test(v) || RGBA.test(v), `${t.id} ${mode} ${k}: ${v}`);
    }
});

test('text stays readable on every theme’s grounds', () => {
  for (const t of THEMES.slice(1))
    for (const mode of ['dark', 'light']) {
      const k = themeTokens(t.id, mode);
      for (const ground of ['--bg', '--surface', '--surface-3']) {
        const min = t.ground && ground === '--surface-3' ? 10 : 12;
        assert.ok(
          contrast(k['--fg'], k[ground]) >= min,
          `${t.id} ${mode} fg on ${ground}`,
        );
        assert.ok(
          contrast(k['--fg-3'], k[ground]) >= 3.5,
          `${t.id} ${mode} fg-3 on ${ground}`,
        );
      }
      assert.ok(
        contrast(k['--accent-ink'], k['--accent']) >= 3,
        `${t.id} ${mode} accent ink`,
      );
    }
});

test('dark grounds are dark and light ones light, a ladder apart', () => {
  for (const t of THEMES.slice(1)) {
    const d = themeTokens(t.id, 'dark'),
      l = themeTokens(t.id, 'light');
    const soft = t.ground ? 2.5 : 1;
    assert.ok(
      lum(d['--bg']) < 0.02 * soft && lum(d['--surface-3']) < 0.03 * soft,
      t.id,
    );
    assert.ok(lum(l['--bg']) > 0.8 && lum(l['--surface']) > 0.9, t.id);
    assert.ok(lum(d['--surface-3']) > lum(d['--bg']), t.id);
    if (t.inset) {
      assert.ok(lum(d['--surface']) < lum(d['--bg']), t.id);
      assert.ok(lum(l['--surface']) < lum(l['--bg']), t.id);
    } else assert.ok(lum(l['--surface']) > lum(l['--bg']), t.id);
  }
});

test('Clay and Graphite: softer dark grounds, more contrast than Fil', () => {
  for (const id of ['clay', 'graphite']) {
    const d = themeTokens(id, 'dark'),
      l = themeTokens(id, 'light');
    assert.ok(lum(d['--bg']) > lum('#08090a') * 2, id);
    assert.ok(contrast(d['--fg-2'], d['--bg']) >= 10, id);
    assert.ok(contrast(d['--fg-3'], d['--surface-3']) >= 4, id);
    assert.ok(contrast(l['--fg-3'], l['--bg']) >= 5.5, id);
  }
});

test('every theme has a swatch in both modes', () => {
  for (const t of THEMES)
    for (const mode of ['dark', 'light']) {
      const s = themeSwatch(t.id, mode);
      for (const v of Object.values(s)) assert.match(v, HEX, `${t.id} ${mode}`);
    }
});
