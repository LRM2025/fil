import test from 'node:test';
import assert from 'node:assert/strict';
import {
  draw,
  geometryOf,
  paintThreads,
  strandsOf,
} from '../../src/components/filLoadingScene.js';

function strictCtx(calls = []) {
  const finite = (name, args) => {
    if (args.some((a) => !Number.isFinite(a)))
      throw new TypeError(
        `Failed to execute '${name}': The provided double value is non-finite.`,
      );
  };
  const gradient =
    (name) =>
    (...args) => {
      finite(name, args);
      calls.push(name);
      return {
        addColorStop(offset, color) {
          finite('addColorStop', [offset]);
          if (offset < 0 || offset > 1)
            throw new RangeError(`IndexSizeError: stop at ${offset}`);
          if (/NaN|Infinity/.test(color))
            throw new SyntaxError(`'${color}' could not be parsed as a color`);
        },
      };
    };
  const ctx = {
    createLinearGradient: gradient('createLinearGradient'),
    createRadialGradient: gradient('createRadialGradient'),
    drawImage(image) {
      if (!image.width || !image.height)
        throw new Error(
          'InvalidStateError: a canvas with a width or height of 0',
        );
      calls.push('drawImage');
    },
  };
  for (const name of [
    'clearRect',
    'fillRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'stroke',
    'fill',
    'arc',
    'save',
    'restore',
    'translate',
    'scale',
    'rotate',
    'setTransform',
  ])
    ctx[name] = () => calls.push(name);
  return ctx;
}
const canvas = (width, height) => ({
  width,
  height,
  getContext: () => strictCtx(),
});

function sceneFor(w, h, dpr = 2) {
  const scene = {
    strands: strandsOf(21, 13, 11),
    still: false,
    glow: canvas(64, 64),
    ember: canvas(64, 64),
    smoke: canvas(128, 80),
    layer: canvas(Math.round(w * dpr), Math.round(h * dpr)),
    wave: canvas(Math.ceil(w * 0.54 * 0.3 * dpr), Math.round(h * dpr)),
    dpr,
    R: 38,
  };
  scene.geo = geometryOf(w, h, scene.R);
  return scene;
}

test('a window with no size has nothing to draw, and painting it only clears', () => {
  for (const [w, h] of [
    [0, 0],
    [0, 600],
    [800, 0],
  ]) {
    const scene = sceneFor(w, h);
    assert.equal(scene.geo, null, `${w}×${h}`);
    const calls = [];
    paintThreads(strictCtx(calls), w, h, scene, scene.geo);
    assert.deepEqual(calls, ['clearRect'], `${w}×${h}`);
  }
});

test('it draws again once the window has a size, at any size', () => {
  for (const [w, h] of [
    [1, 1],
    [20, 20],
    [60, 400],
    [73, 73],
    [390, 844],
    [1440, 900],
  ]) {
    const scene = sceneFor(w, h);
    assert.ok(scene.geo, `${w}×${h}`);
    const calls = [];
    paintThreads(strictCtx(calls), w, h, scene, scene.geo);
    assert.ok(calls.includes('stroke'), `${w}×${h} paints its threads`);
    for (let t = 0; t < 6; t += 1 / 30) draw(strictCtx(), w, h, t, scene);
  }
});
