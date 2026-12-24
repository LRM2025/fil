import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadName } from '../../src/backend/downloadName.js';

const image = (name, mime_type = 'image/png') => ({
  kind: 'image',
  name,
  mime_type,
});

test('outputs named by their prompt get their format’s extension', () => {
  assert.equal(
    downloadName(image('Editorial portrait, hard key light')),
    'Editorial portrait, hard key light.png',
  );
  assert.equal(
    downloadName(image('A fox. Soft light', 'image/jpeg')),
    'A fox. Soft light.jpg',
  );
  assert.equal(
    downloadName(image('85mm f/1.8 portrait.')),
    '85mm f 1.8 portrait.png',
  );
});

test('uploads keep their own name without doubling the extension', () => {
  assert.equal(downloadName(image('photo.png')), 'photo.png');
  assert.equal(downloadName(image('photo.jpeg', 'image/jpeg')), 'photo.jpg');
  assert.equal(
    downloadName({
      kind: '3d',
      name: 'chair.glb',
      mime_type: 'model/gltf-binary',
    }),
    'chair.glb',
  );
  assert.equal(
    downloadName({ kind: 'code', name: 'Lumen', mime_type: 'text/html' }),
    'Lumen.html',
  );
  assert.equal(
    downloadName({
      kind: 'code',
      name: 'Lumen data',
      mime_type: 'application/json',
    }),
    'Lumen data.json',
  );
  assert.equal(
    downloadName({ kind: 'code', name: 'products.csv', mime_type: 'text/csv' }),
    'products.csv',
  );
  assert.equal(
    downloadName({ kind: 'code', name: 'Seed', mime_type: 'application/sql' }),
    'Seed.sql',
  );
});

test('names are made safe and cut at a word', () => {
  assert.equal(
    downloadName(image('a/b\\c:d*e?f"g<h>i|j\nk')),
    'a b c d e f g h i j k.png',
  );
  const long = downloadName(image('word '.repeat(30).trim()));
  assert.ok(long.length <= 84, long);
  assert.match(long, /^(word )+word\.png$/);
  assert.equal(downloadName(image('猫'.repeat(120))), '猫'.repeat(80) + '.png');
});

test('an empty name falls back to the kind', () => {
  assert.equal(downloadName(image('')), 'image.png');
  assert.equal(
    downloadName({ kind: '3d', name: ' . ', mime_type: 'model/gltf-binary' }),
    'model.glb',
  );
  assert.equal(downloadName({ kind: 'video', name: 'clip' }), 'clip');
});

test('pages download as .html files', () => {
  assert.equal(
    downloadName({
      kind: 'code',
      name: 'Landing: page!',
      mime_type: 'text/html',
    }),
    'Landing page.html',
  );
});
