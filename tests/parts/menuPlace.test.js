import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onSeenChange,
  placeMenu,
  placePanel,
  seenArea,
} from '../../src/backend/menuPlace.js';

const phone = (height = 844, offsetTop = 0) => ({
  innerWidth: 390,
  innerHeight: 844,
  visualViewport: { offsetTop, offsetLeft: 0, width: 390, height },
});

test('what can be seen is above a phone’s keyboard, not innerHeight', () => {
  assert.deepEqual(seenArea(phone()), {
    top: 0,
    left: 0,
    bottom: 844,
    right: 390,
  });
  assert.deepEqual(seenArea(phone(500)), {
    top: 0,
    left: 0,
    bottom: 500,
    right: 390,
  });
  assert.deepEqual(seenArea(phone(500, 120)), {
    top: 120,
    left: 0,
    bottom: 620,
    right: 390,
  });
  assert.deepEqual(seenArea({ innerWidth: 800, innerHeight: 600 }), {
    top: 0,
    left: 0,
    bottom: 600,
    right: 800,
  });
});

test('the canvas’s + menu ends above the keyboard, every row in reach', () => {
  const plus = { top: 780, bottom: 814, left: 20, right: 54 };
  const open = placeMenu(plus, { h: 700, w: 280, seen: seenArea(phone()) });
  assert.deepEqual(open, {
    down: false,
    top: 74,
    left: 20,
    maxHeight: undefined,
  });
  const typing = placeMenu(plus, {
    h: 700,
    w: 280,
    seen: seenArea(phone(500)),
    down: null,
  });
  assert.equal(typing.down, false);
  assert.ok(typing.top >= 8);
  assert.ok(
    typing.top + typing.maxHeight <= 500,
    `${typing.top} + ${typing.maxHeight} runs under the keyboard`,
  );
  const short = placeMenu(plus, { h: 200, w: 280, seen: seenArea(phone(500)) });
  assert.equal(short.maxHeight, undefined);
  assert.equal(short.top + 200, 494);
});

test('a menu below its anchor stops at the keyboard', () => {
  const near = { top: 60, bottom: 90, left: 300, right: 380 };
  const at = placeMenu(near, { h: 700, w: 280, seen: seenArea(phone(500)) });
  assert.equal(at.down, true);
  assert.equal(at.top, 96);
  assert.equal(at.top + at.maxHeight, 492);
  assert.equal(at.left, 390 - 280 - 8);
});

test('on a desktop, menus and panels go where they always went', () => {
  const seen = { top: 0, left: 0, bottom: 900, right: 1440 };
  const r = { top: 100, bottom: 130, left: 40, right: 140 };
  assert.deepEqual(placeMenu(r, { h: 300, w: 240, seen }), {
    down: true,
    top: 136,
    left: 40,
    maxHeight: undefined,
  });
  assert.deepEqual(placePanel(r, { h: 300, w: 240, seen }), {
    top: 136,
    left: 40,
    maxHeight: 900 - 8 - 136,
  });
  const low = { top: 800, bottom: 830, left: 40, right: 140 };
  assert.deepEqual(placePanel(low, { h: 300, w: 240, seen }), {
    top: 494,
    left: 40,
    maxHeight: 786,
  });
});

test('a keyboard moves a menu; a window changing width closes it', () => {
  const heard = { win: {}, vv: {} };
  const target = (into) => ({
    addEventListener: (k, f) => (into[k] = f),
    removeEventListener: (k) => delete into[k],
  });
  const win = {
    ...target(heard.win),
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: target(heard.vv),
  };
  const said = [];
  const stop = onSeenChange(
    { moved: () => said.push('moved'), closed: () => said.push('closed') },
    win,
  );
  heard.vv.resize();
  heard.vv.scroll();
  heard.win.resize();
  win.innerWidth = 844;
  heard.win.resize();
  assert.deepEqual(said, ['moved', 'moved', 'moved', 'closed']);
  stop();
  assert.deepEqual([Object.keys(heard.win), Object.keys(heard.vv)], [[], []]);
});
