import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findInModule,
  replaceInElement,
  replaceInModule,
} from '../../src/backend/design/findJsx.js';
import { searchOf } from '../../src/backend/design/findText.js';

const CODE = `export default function Home() {
  const name = 'tea from code';
  return (
    <main>
      <h1>Slow tea</h1>
      <p>
        A tea and more tea
      </p>
      <img src="a.png" alt="A tin of tea" />
      <p>{name}</p>
      <p>Nothing</p>
    </main>
  );
}
`;
const P = 'src/pages/Home.jsx';

test('words and alt text in the JSX are found, with where they are', () => {
  const hits = findInModule(CODE, P, searchOf('tea'));
  assert.deepEqual(
    hits.map((h) => [h.kind, h.name, h.count]),
    [
      ['text', 'h1', 1],
      ['text', 'p', 2],
      ['alt', 'img', 1],
    ],
  );
  assert.equal(hits[0].src, `${P}:1`);
  assert.equal(hits[0].match, 'tea');
  assert.equal(hits[0].before, 'Slow ');
});

test('words the code works out aren’t text it can change here', () => {
  assert.equal(findInModule(CODE, P, searchOf('from code')).length, 0);
});

test('code that doesn’t parse finds nothing, and doesn’t throw', () => {
  assert.deepEqual(findInModule('<div', P, searchOf('tea')), []);
});

test('one element is replaced', () => {
  const out = replaceInElement(CODE, P, 1, searchOf('tea'), 'coffee');
  assert.ok(out.includes('<h1>Slow coffee</h1>'));
  assert.ok(out.includes('A tea and more tea'));
  assert.equal(replaceInElement(CODE, P, 5, searchOf('tea'), 'x'), null);
});

test('all of it is, in the code, and it still parses', () => {
  const { code, count } = replaceInModule(CODE, P, searchOf('tea'), 'coffee');
  assert.equal(count, 4);
  assert.ok(code.includes('<h1>Slow coffee</h1>'));
  assert.ok(code.includes('A coffee and more coffee'));
  assert.ok(code.includes('alt="A tin of coffee"'));
  assert.ok(code.includes("'tea from code'"));
  assert.deepEqual(findInModule(code, P, searchOf('tea')), []);
  assert.equal(findInModule(code, P, searchOf('coffee')).length, 3);
});

test('a replacement that JSX can’t hold as it is is written so it can', () => {
  const { code } = replaceInModule(CODE, P, searchOf('Slow'), '{a} <b>');
  assert.ok(code.includes('&#123;a&#125; &lt;b&gt; tea'), code.slice(60, 160));
  assert.equal(findInModule(code, P, searchOf('tea')).length, 3);
});
