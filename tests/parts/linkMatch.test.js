import test from 'node:test';
import assert from 'node:assert/strict';
import { matchLinks } from '../../src/backend/linkMatch.js';

const link = (path) => ({
  path,
  signedUrl: `https://fil.test/f/${path}`,
  error: null,
});

test('a link left out leaves its own path without one, never shifts the rest onto their neighbours', () => {
  const paths = [
    'a/page.html',
    'b/long-name.jpg',
    'c/page.html',
    'd/video.mp4',
  ];
  const got = matchLinks(paths, [
    link('a/page.html'),
    link('c/page.html'),
    link('d/video.mp4'),
  ]);
  assert.deepEqual(
    got.map((l) => l.path),
    paths,
  );
  assert.deepEqual(
    got.map((l) => l.signedUrl),
    [
      'https://fil.test/f/a/page.html',
      null,
      'https://fil.test/f/c/page.html',
      'https://fil.test/f/d/video.mp4',
    ],
  );
  assert.equal(got[1].error, 'Not found');
});

test('answers in another order go to their own paths; a path asked twice gets its link twice', () => {
  const paths = ['x', 'y', 'x'];
  const got = matchLinks(paths, [link('y'), link('x'), link('x')]);
  assert.deepEqual(
    got.map((l) => l.signedUrl),
    ['https://fil.test/f/x', 'https://fil.test/f/y', 'https://fil.test/f/x'],
  );
});

test('an answer naming no path stands for its place only when there is one answer a path', () => {
  const bare = (u) => ({ signedUrl: u, error: null });
  assert.deepEqual(
    matchLinks(['p', 'q'], [bare('U1'), bare('U2')]).map((l) => [
      l.path,
      l.signedUrl,
    ]),
    [
      ['p', 'U1'],
      ['q', 'U2'],
    ],
  );
  assert.deepEqual(
    matchLinks(['p', 'q'], [bare('U1')]).map((l) => l.signedUrl),
    [null, null],
  );
  assert.deepEqual(
    matchLinks(['p'], [link('z')]).map((l) => l.signedUrl),
    [null],
  );
  assert.deepEqual(
    matchLinks(['p'], null).map((l) => l.signedUrl),
    [null],
  );
});
