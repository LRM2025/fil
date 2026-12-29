import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creditsFor,
  modelFor,
  tokenUsd,
  cents,
  nearestRatio,
  magnificUpscaleEur,
} from '../../server/models.js';
import { generationInput } from '../../server/higgsfield.js';

const price = (medium, id, s = {}) => creditsFor(modelFor(medium, id), s);

test('GPT Image follows OpenAI’s token prices and calculator', () => {
  assert.equal(
    price('image', 'gpt-image-2.6-flare', {
      ar: '1:1',
      res: '1k',
      quality: 'high',
      n: 1,
    }),
    22,
  );
  assert.equal(price('image', 'gpt-image-2.6-flare', {}), 30);
  assert.equal(price('image', 'gpt-image-2.6-flare', { refs: 2 }), 33);
});

test('Ideogram 4.5 is priced by quality at any size, and high by references', () => {
  const id = 'ideogram-4.5';
  assert.equal(price('image', id, { quality: 'low', res: '1k' }), 3);
  assert.equal(price('image', id, { quality: 'medium', res: '2k' }), 6);
  assert.equal(price('image', id, { quality: 'medium', res: '2k', n: 2 }), 12);
  assert.equal(price('image', id, { quality: 'high' }), 10);
  assert.equal(price('image', id, { quality: 'high', refs: 1 }), 22);
});

test('Higgsfield images cost what it estimates', () => {
  assert.equal(price('image', 'grok-imagine-2', { res: '1k' }), 6);
  assert.equal(price('image', 'grok-imagine-2', { res: '2k' }), 8);
  assert.equal(price('image', 'grok-imagine-2', { res: '2k', refs: 2 }), 10);
  assert.equal(price('image', 'soul-2', { res: '720p' }), 1);
  assert.equal(price('image', 'soul-2', { res: '1080p' }), 1);
});

test('Magnific upscales are priced by the output’s area', () => {
  for (const [w, h, eur] of [
    [640, 480, 0.1],
    [1280, 720, 0.1],
    [1280, 960, 0.2],
    [1920, 1080, 0.2],
    [2560, 1440, 0.4],
    [2560, 1920, 0.5],
  ])
    assert.equal(magnificUpscaleEur([w, h]).toFixed(2), eur.toFixed(2));
  const up = (size, s = {}) =>
    price('image', 'magnific-upscale', { size, ...s });
  assert.equal(up([1024, 1024]), 12);
  assert.equal(up([1920, 1080]), 23);
  assert.equal(up([2560, 1440]), 46);
  assert.equal(up([2304, 1728]), 46);
  assert.equal(up([2208, 1648]), 46);
  assert.equal(up([2560, 1440], { eurUsd: 1.2 }), 48);
  for (const size of [
    [810, 770],
    [1024, 1024],
    [1920, 1080],
    [2560, 1440],
    undefined,
  ])
    assert.equal(
      price('image', 'magnific-upscale-faithful', { size }),
      up(size),
    );
  assert.equal(up(undefined), 80);
  assert.equal(up(null), 80);
});

test('each background remover has its own price', () => {
  assert.equal(price('image', 'remove-background'), 1);
  assert.equal(price('image', 'remove-background-magnific'), 2);
  assert.equal(
    price('image', 'remove-background-magnific', { eurUsd: 1.2 }),
    3,
  );
  assert.equal(price('image', 'remove-background-gpt'), 10);
  assert.equal(
    price('image', 'remove-background-gpt', { res: '1k', quality: 'low' }),
    3,
  );
});

test('Grok Imagine Video is per second by resolution, plus input images', () => {
  const id = 'grok-imagine-video';
  assert.equal(price('video', id, { res: '480p', dur: 5 }), 40);
  assert.equal(price('video', id, {}), 70);
  assert.equal(price('video', id, { res: '1080p', dur: 10, refs: 2 }), 252);
});

test('Seedance 2.0 is metered by video tokens at ByteDance’s output sizes', () => {
  const id = 'seedance-2';
  assert.equal(price('video', id, {}), 77);
  assert.equal(price('video', id, { res: '480p', ar: '4:3' }), 35);
  assert.equal(price('video', id, { res: '1080p', ar: '21:9', dur: 15 }), 567);
  assert.equal(price('video', id, { refs: 1 }), 77);
  assert.equal(price('video', id, { refVideos: 1 }), 187);
});

test('page runs hold the most they can cost and settle to their exact token cost', () => {
  assert.equal(price('code', 'claude-opus-5-6'), 98);
  assert.equal(
    tokenUsd('claude-opus-5-6', { input: 10000, output: 20000 }),
    0.44,
  );
  assert.equal(
    Math.round(
      tokenUsd('gpt-6.3-astra', { input: 2000, cached: 1000, output: 20000 }) *
        1e6,
    ) / 1e6,
    0.8164,
  );
  assert.equal(cents(0.0101), 2);
  assert.equal(cents(0.3), 30);
});

test('a node follows its reference with the nearest ratio the model offers', () => {
  const ratios = modelFor('image', 'gpt-image-2.6-flare').ar;
  assert.equal(nearestRatio(ratios, 1632, 2912), '9:16');
  assert.equal(nearestRatio(ratios, 2208, 1648), '4:3');
  assert.equal(nearestRatio(ratios, 1024, 1024), '1:1');
  assert.equal(nearestRatio(ratios, 2520, 1080), '21:9');
  assert.equal(
    nearestRatio(modelFor('video', 'seedance-2').ar, 3000, 2000),
    '4:3',
  );
});

test('Tripo costs what it charges, and a node on the 2.5 it switched off runs on 3.1', () => {
  const each = (id, s = {}) =>
    ['standard', 'detailed', 'ultra'].map((res) =>
      price('3d', id, { ...s, res }),
    );
  assert.deepEqual(each('tripo-3.1'), [20, 30, 50]);
  assert.deepEqual(each('tripo-3.5'), [40, 50, 65]);
  // A picture adds Claude's look at it and the redraw.
  assert.deepEqual(each('tripo-3.1', { planned: true, refs: 1 }), [47, 57, 77]);
  assert.deepEqual(each('tripo-3.5', { planned: true, refs: 1 }), [57, 67, 82]);
  // 3.5 is held to as many triangles as 3.1 makes.
  const sent = (model, res) =>
    generationInput({ medium: '3d', model, prompt: 'x', res });
  assert.equal(sent('tripo-3.5', 'detailed').input.face_limit, 1500000);
  assert.equal(sent('tripo-3.5', 'ultra').input.face_limit, 2000000);
  assert.equal(sent('tripo-3.5', 'ultra').input.model, 'v3.5-20261108');
  assert.equal(sent('tripo-3.1', 'ultra').input.face_limit, undefined);
  const old = sent('tripo-2.5', 'ultra');
  assert.equal(old.model, 'tripo/v3.1-20260211');
  assert.equal(old.input.texture_quality, 'standard');
  assert.equal(price('3d', 'tripo-2.5'), 20);
  assert.equal(price('3d', 'tripo-2.5', { planned: true, refs: 1 }), 47);
});
