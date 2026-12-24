import test from 'node:test';
import assert from 'node:assert/strict';
import { clickWrite, copyType } from '../../src/backend/design/clickWrite.js';

test('the clipboard is asked at once, and filled once the text comes', async () => {
  const asked = [];
  globalThis.ClipboardItem = class {
    constructor(items) {
      this.items = items;
    }
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        write: (list) => (
          asked.push(list),
          Promise.all(list.map((i) => Promise.all(Object.values(i.items))))
        ),
      },
    },
  });
  let give;
  const text = new Promise((r) => (give = r));
  const wrote = clickWrite(copyType('figma'), text);
  assert.equal(asked.length, 1);
  assert.deepEqual(Object.keys(asked[0][0].items), ['text/plain']);
  give('{"layers":[]}');
  const [[blob]] = await wrote;
  assert.equal(await blob.text(), '{"layers":[]}');
  assert.equal(blob.type, 'text/plain');
  assert.equal(copyType('framer'), 'text/html');
});

test('where there’s no clipboard to write to, it says so with null', () => {
  delete globalThis.ClipboardItem;
  assert.equal(clickWrite('text/plain', Promise.resolve('x')), null);
  globalThis.ClipboardItem = class {
    constructor() {
      throw new Error('not allowed');
    }
  };
  assert.equal(clickWrite('text/plain', Promise.resolve('x')), null);
  delete globalThis.ClipboardItem;
});
