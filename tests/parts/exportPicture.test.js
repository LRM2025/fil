import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scaleFor,
  exportName,
  cropOf,
  pdfSize,
} from '../../src/backend/design/exportSizes.js';

test('a page is drawn at 2× unless that’s more than a canvas holds', () => {
  assert.equal(scaleFor(1000), 2);
  assert.equal(scaleFor(8000), 2);
  assert.equal(scaleFor(16000), 1);
  assert.equal(scaleFor(32000), 0.5);
  assert.equal(scaleFor(0), 2);
});

test('a file’s name says what it is', () => {
  assert.equal(exportName('Home', 'Phone', 'png'), 'home-phone.png');
  assert.equal(
    exportName('Kinfolk Tea — Home', 'Desktop', 'pdf'),
    'kinfolk-tea-home-desktop.pdf',
  );
  assert.equal(exportName('', '', 'png'), 'page.png');
  assert.equal(exportName('Les thés', 'Phone', 'png'), 'les-thés-phone.png');
});

test('a layer’s part of the picture stays inside it', () => {
  assert.deepEqual(cropOf([10, 20, 100, 50], 2, 1000, 1000), {
    x: 20,
    y: 40,
    w: 200,
    h: 100,
  });
  assert.deepEqual(cropOf([450, 0, 100, 50], 2, 1000, 1000), {
    x: 900,
    y: 0,
    w: 100,
    h: 100,
  });
  assert.deepEqual(cropOf([-5, -5, 10, 10], 2, 100, 100), {
    x: 0,
    y: 0,
    w: 20,
    h: 20,
  });
});

test('a PDF’s page is the page’s size, shrunk to what a PDF holds', () => {
  assert.deepEqual(pdfSize(2880, 1800, 2), [1080, 675]);
  const [w, h] = pdfSize(2000, 80000, 2);
  assert.equal(h, 14400);
  assert.equal(w, 360);
});
