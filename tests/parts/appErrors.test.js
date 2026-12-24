import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lineOf,
  errorLine,
  excerpt,
  fixRequest,
} from '../../src/backend/design/appErrors.js';

const CODE = Array.from(
  { length: 40 },
  (_, i) => `const line${i + 1} = ${i + 1};`,
).join('\n');
const ERROR =
  "src/App.jsx: Cannot read properties of undefined (reading 'map') (30:12)";

test('the line an error names, and its first line for a bar', () => {
  assert.equal(lineOf(ERROR), 30);
  assert.equal(lineOf('ReferenceError: x is not defined'), null);
  assert.equal(
    errorLine(ERROR, 'src/App.jsx'),
    "Cannot read properties of undefined (reading 'map') (30:12)",
  );
  assert.equal(errorLine('Boom\nat thing (a.js:1:1)'), 'Boom');
  assert.equal(errorLine(''), 'The app stopped with an error.');
});

test('the lines around the one named, numbered, that one marked', () => {
  const lines = excerpt(CODE, 30).split('\n');
  assert.equal(lines.length, 23, '18 to 40: the module ends there');
  assert.equal(lines[0], '  18 | const line18 = 18;');
  assert.equal(lines[12], '> 30 | const line30 = 30;');
  assert.equal(lines.at(-1), '  40 | const line40 = 40;');
  assert.equal(excerpt(CODE, null).split('\n')[0], '   1 | const line1 = 1;');
});

test('the request to fix it: what it said, where, and to change only what’s needed', () => {
  const r = fixRequest({ error: ERROR, path: 'src/App.jsx' }, { code: CODE });
  assert.match(
    r.text,
    /^The app stops with an error when it runs:\n\nsrc\/App\.jsx: Cannot read properties of undefined/,
  );
  assert.match(r.text, /changing only what’s needed so the app runs again/);
  assert.equal(r.layer.name, 'App.jsx:30');
  assert.equal(r.layer.path, 'src/App.jsx');
  assert.match(
    r.layer.text,
    /^Where the app stops: src\/App\.jsx, line 30\.\n/,
  );
  assert.match(r.layer.text, /> 30 \| const line30 = 30;/);
  const after = fixRequest({ error: 'Boom', path: null }, { after: true });
  assert.match(
    after.text,
    /^That change stopped the app with an error when it runs:\n\nBoom/,
  );
  assert.equal(after.layer, null);
});
