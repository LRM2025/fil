import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

globalThis.DOMParser ||= class {
  parseFromString(text) {
    return parseHTML(text).document;
  }
};
const { openDoc, layersOf, movesOf } =
  await import('../../src/backend/design/designDoc.js');

test('a layer with motion is marked, with its kinds; one without is not', () => {
  const d = openDoc(
    `<!doctype html><html><body><main>
      <h1 data-fil-appear="slide-up">Plan</h1>
      <p>Still</p>
      <a data-fil-hover="lift" data-fil-press="push">Go</a>
      <div data-fil-scroll-phone="parallax; speed: 0.4">Only on phones</div>
      <span data-fil-words="typewriter">Hi</span>
      <i data-fil-appearance="x">Not motion</i>
    </main></body></html>`,
    'html',
    't',
  );
  const all = [];
  const walk = (n) => (all.push(n), n.kids.forEach(walk));
  walk(layersOf(d));
  const by = (tag) => all.find((n) => n.tag === tag);
  assert.deepEqual(by('h1').moves, ['appear']);
  assert.equal(by('p').moves, null);
  assert.deepEqual(by('a').moves, ['hover', 'press']);
  assert.deepEqual(by('div').moves, ['scroll'], 'a size of its own counts');
  assert.deepEqual(by('span').moves, ['words']);
  assert.equal(
    by('i').moves,
    null,
    'a name that only starts the same isn’t motion',
  );
  assert.equal(movesOf({}), null);
});
