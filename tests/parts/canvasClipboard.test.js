import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clipData,
  readClip,
  lastClip,
  clipText,
  clipBox,
  pasteOffset,
  pastedItems,
  holdsFiles,
  fileNameOf,
  waitsFor,
  carriedContent,
} from '../../src/backend/canvasClipboard.js';

const CALC = {
  id: 'calc',
  content: {
    type: 'doc',
    calc: true,
    name: 'Calculator',
    text: '## Sponsorship\nLinkedIn: 300 USD',
    x: 96,
    y: 120,
    w: 440,
    z: 3,
  },
  rect: { x: 96, y: 120, w: 440, h: 540 },
};
const PROMPT = {
  id: 'prompt',
  content: {
    type: 'note',
    name: 'Prompt',
    text: 'A glass chair — “soft” light',
    x: 600,
    y: 120,
    z: 1,
    chat: 'chat-1',
  },
  rect: { x: 600, y: 120, w: 300, h: 160 },
};
const IMAGE = {
  id: 'image',
  content: {
    type: 'image',
    name: 'Image 1',
    jobs: ['job-1'],
    pick: 'asset-1',
    x: 960,
    y: 120,
    z: 2,
  },
  rect: { x: 960, y: 120, w: 320, h: 360 },
  file: { path: 'ws/job-1/output-0', name: 'Image 1', mime: 'image/png' },
};
const LINK = {
  id: 'edge',
  content: { type: 'edge', from: 'prompt', to: 'image' },
};
const NOTE = {
  id: 'note',
  content: {
    type: 'annotation',
    text: 'Check the totals',
    node: 'calc',
    dx: 20,
    dy: -40,
  },
};
const clip = (items, o = {}) => ({
  fil: 1,
  id: 'clip-1',
  workspace: 'ws',
  canvas: 'canvas-a',
  items,
  ...o,
});
const counter = () => {
  let i = 0;
  return () => `new-${++i}`;
};

test('a copy goes on the clipboard as HTML holding the items, around their words', () => {
  const c = clip([CALC, PROMPT, IMAGE, LINK]);
  const { html, text } = clipData(c);
  assert.equal(lastClip(), c);
  assert.deepEqual(readClip(html), c);
  assert.equal(
    text,
    '## Sponsorship\nLinkedIn: 300 USD\n\nA glass chair — “soft” light\n\nImage 1',
  );
  assert.match(html, /LinkedIn: 300 USD/);
  assert.match(html, /&lt;|<br>/);
  assert.deepEqual(
    readClip(
      `<html><body><!--StartFragment-->${html}<!--EndFragment--></body></html>`,
    ),
    c,
  );
});

test('clipboard HTML without a copy, or a broken one, pastes nothing of ours', () => {
  assert.equal(readClip(''), null);
  assert.equal(readClip(undefined), null);
  assert.equal(readClip('<p>Hello</p>'), null);
  assert.equal(readClip('<div data-fil-canvas="bm90IGpzb24="></div>'), null);
  assert.equal(
    readClip(
      `<div data-fil-canvas="${btoa(JSON.stringify({ fil: 1, items: [] }))}"></div>`,
    ),
    null,
  );
});

test('words of notes, sections and nodes without text', () => {
  assert.equal(
    clipText(
      clip([{ id: 's', content: { type: 'section', name: 'Shots' } }, NOTE]),
    ),
    'Shots\n\nCheck the totals',
  );
});

test('pasted items are new, their links and notes following them, above every node', () => {
  const list = pastedItems(clip([PROMPT, CALC, LINK, IMAGE, NOTE]), {
    newId: counter(),
    canvas: 'canvas-b',
    dx: 48,
    dy: 24,
    z: 10,
  });
  const by = new Map(list.map((it) => [it.from, it]));
  assert.deepEqual(
    list.map((it) => it.from),
    ['prompt', 'image', 'calc', 'edge', 'note'],
  );
  assert.ok(list.every((it) => it.id.startsWith('new-')));
  assert.equal(new Set(list.map((it) => it.id)).size, 5);
  assert.deepEqual(by.get('edge').content, {
    type: 'edge',
    from: by.get('prompt').id,
    to: by.get('image').id,
  });
  assert.equal(by.get('note').content.node, by.get('calc').id);
  assert.deepEqual(
    [by.get('calc').content.x, by.get('calc').content.y],
    [144, 144],
  );
  assert.deepEqual(
    [
      by.get('prompt').content.z,
      by.get('image').content.z,
      by.get('calc').content.z,
    ],
    [11, 12, 13],
  );
  assert.equal('chat' in by.get('prompt').content, false);
  assert.equal(by.get('calc').content.text, CALC.content.text);
  assert.deepEqual(by.get('image').content.jobs, ['job-1']);
  assert.equal(PROMPT.content.chat, 'chat-1');
  assert.equal(CALC.content.x, 96);
});

test('a copy starts its agent’s thread anew, as it goes its own way', () => {
  const model = {
    id: 'model',
    content: {
      type: 'asset',
      assetId: 'file-1',
      name: 'Summoner',
      agentChat: 'thread-1',
      x: 0,
      y: 0,
      z: 1,
    },
  };
  const [copy] = pastedItems(clip([model]), {
    newId: counter(),
    canvas: 'canvas-b',
  });
  assert.equal('agentChat' in copy.content, false);
  assert.equal(copy.content.assetId, 'file-1');
  assert.equal(model.content.agentChat, 'thread-1');
});

test('a link to a node left behind is not pasted; a note left without its node stays where it showed', () => {
  const free = { ...NOTE, rect: { x: 116, y: 80, w: 240, h: 80 } };
  const list = pastedItems(clip([PROMPT, LINK, free]), {
    newId: counter(),
    canvas: 'canvas-a',
    dx: 0,
    dy: 0,
  });
  assert.deepEqual(
    list.map((it) => it.from),
    ['prompt', 'note'],
  );
  assert.deepEqual(list[1].content, {
    type: 'annotation',
    text: 'Check the totals',
    node: null,
    dx: null,
    dy: null,
    x: 116,
    y: 80,
  });
});

test('a section pastes first, with what it holds', () => {
  const sec = {
    id: 'sec',
    content: {
      type: 'section',
      name: 'Sponsors',
      x: 72,
      y: 72,
      w: 1300,
      h: 700,
    },
    rect: { x: 72, y: 72, w: 1300, h: 700 },
  };
  const list = pastedItems(clip([sec, CALC, IMAGE]), {
    newId: counter(),
    canvas: 'canvas-b',
    dx: 24,
    dy: 0,
  });
  assert.deepEqual(
    list.map((it) => it.from),
    ['sec', 'image', 'calc'],
  );
  assert.deepEqual([list[0].content.x, list[0].content.w], [96, 1300]);
  assert.equal(list[0].content.z, undefined);
});

test('a website’s pages stay one site, on their copies', () => {
  const page = (id, c) => ({
    id,
    content: { type: 'code', format: 'site', x: 0, y: 0, ...c },
    rect: { x: 0, y: 0, w: 480, h: 400 },
  });
  const list = pastedItems(
    clip([
      page('home', { host: 'home' }),
      page('about', { host: 'home', pageOf: 'home' }),
      page('lone', { pageOf: 'elsewhere', planFrom: 'prompt' }),
    ]),
    { newId: counter(), canvas: 'canvas-a' },
  );
  const by = new Map(list.map((it) => [it.from, it]));
  assert.equal(by.get('home').content.host, by.get('home').id);
  assert.equal(by.get('about').content.host, by.get('home').id);
  assert.equal(by.get('about').content.pageOf, by.get('home').id);
  assert.equal(by.get('lone').content.pageOf, 'elsewhere');
  assert.equal(by.get('lone').content.planFrom, 'prompt');
});

test('a drawing draws on a board of its own, its marks copied from the original’s', () => {
  const draw = {
    id: 'draw',
    content: { type: 'draw', board: 'board-1', home: 'canvas-a', x: 0, y: 0 },
    rect: { x: 0, y: 0, w: 480, h: 360 },
  };
  const [it] = pastedItems(clip([draw]), {
    newId: counter(),
    canvas: 'canvas-b',
  });
  assert.deepEqual(it.content.src, { canvas: 'canvas-a', board: 'board-1' });
  assert.equal(it.content.home, 'canvas-b');
  assert.notEqual(it.content.board, 'board-1');
  const again = {
    ...draw,
    content: {
      ...draw.content,
      board: 'board-2',
      src: { canvas: 'canvas-a', board: 'board-1' },
    },
  };
  const [it2] = pastedItems(clip([again]), {
    newId: counter(),
    canvas: 'canvas-c',
  });
  assert.deepEqual(it2.content.src, { canvas: 'canvas-a', board: 'board-1' });
});

test('into another workspace, links and notes on a node still to come wait for it', () => {
  const VIDEO = {
    id: 'video',
    content: { type: 'video', name: 'Video 1', x: 1320, y: 120, z: 3 },
    rect: { x: 1320, y: 120, w: 320, h: 360 },
  };
  const OUT = {
    id: 'edge-2',
    content: { type: 'edge', from: 'image', to: 'video' },
  };
  const ON = {
    id: 'note-2',
    content: {
      type: 'annotation',
      text: 'Warmer',
      node: 'image',
      dx: 0,
      dy: -40,
    },
  };
  const list = pastedItems(clip([PROMPT, IMAGE, VIDEO, LINK, OUT, ON]), {
    newId: counter(),
    canvas: 'canvas-b',
  });
  const id = (from) => list.find((it) => it.from === from).id;
  assert.deepEqual(
    list.map((it) => it.from),
    ['prompt', 'image', 'video', 'edge', 'edge-2', 'note-2'],
  );
  assert.deepEqual(list.find((it) => it.from === 'edge-2').content, {
    type: 'edge',
    from: id('image'),
    to: id('video'),
  });
  const later = new Set([id('image')]);
  assert.deepEqual(
    list.map((it) => waitsFor(it, later)),
    [[], [], [], [id('image')], [id('image')], [id('image')]],
  );
});

test('a node pasted into another workspace, once its file is there', () => {
  const asset = { id: 'asset-new', name: 'Image 1.png', kind: 'image' };
  const image = {
    ...IMAGE.content,
    x: 1000,
    y: 200,
    z: 9,
    note: 'From the brief',
    visibility: 'private',
  };
  assert.deepEqual(carriedContent(image, asset, { w: 280 }), {
    type: 'asset',
    assetId: 'asset-new',
    name: 'Image 1.png',
    x: 1000,
    y: 200,
    z: 9,
    note: 'From the brief',
    visibility: 'private',
    w: 280,
  });
  const doc = {
    name: 'Home.html',
    mime: 'text/html',
    size: 900,
    text: 'Welcome',
  };
  assert.deepEqual(
    carriedContent(
      { type: 'code', name: 'Home', jobs: ['j'], x: 0, y: 0, z: 1 },
      { id: 'page-new' },
      { doc, w: 360 },
    ),
    {
      type: 'doc',
      ...doc,
      x: 0,
      y: 0,
      z: 1,
      pageId: 'page-new',
      w: 360,
    },
  );
  assert.deepEqual(
    carriedContent(
      { type: 'asset', assetId: 'old', name: 'cover', w: 400, x: 1, y: 2 },
      asset,
    ),
    { type: 'asset', assetId: 'asset-new', name: 'cover', w: 400, x: 1, y: 2 },
  );
  assert.deepEqual(
    carriedContent(
      { type: 'doc', name: 'Deck.pdf', pdfId: 'old', pages: 3 },
      asset,
    ),
    { type: 'doc', name: 'Deck.pdf', pdfId: 'asset-new', pages: 3 },
  );
});

test('where a paste lands', () => {
  const box = clipBox(clip([CALC, PROMPT, LINK]));
  assert.deepEqual(box, { x: 96, y: 120, w: 804, h: 540 });
  const view = { x: 0, y: 0, w: 1600, h: 900 };
  assert.deepEqual(pasteOffset(box, { view, here: true, times: 1, step: 48 }), {
    d: [48, 48],
    kept: true,
  });
  assert.deepEqual(pasteOffset(box, { view, here: true, times: 3, step: 48 }), {
    d: [144, 144],
    kept: true,
  });
  assert.deepEqual(
    pasteOffset(box, {
      view: { x: 0, y: 500, w: 1600, h: 900 },
      here: true,
      step: 48,
    }),
    { d: [48, 48], kept: true },
  );
  assert.deepEqual(pasteOffset(box, { view, own: true }), {
    d: [0, 0],
    kept: true,
  });
  assert.deepEqual(pasteOffset(box, { view }), { d: [0, 0], kept: false });
  assert.deepEqual(
    pasteOffset(box, { view: { x: 4000, y: 2000, w: 1600, h: 900 }, grid: 24 }),
    { d: [4296, 2064], kept: false },
  );
  assert.deepEqual(
    pasteOffset(box, {
      view: { x: 4000, y: 2000, w: 1600, h: 900 },
      here: true,
      grid: 24,
    }),
    { d: [4296, 2064], kept: false },
  );
  assert.deepEqual(pasteOffset(box, { view, at: [500, 500], grid: 24 }), {
    d: [408, 384],
    kept: true,
  });
});

test('what holds its workspace’s files, brought alone into another workspace', () => {
  assert.equal(holdsFiles(IMAGE.content), true);
  assert.equal(holdsFiles({ type: 'asset', assetId: 'a' }), true);
  assert.equal(holdsFiles({ type: 'doc', pageId: 'p' }), true);
  assert.equal(holdsFiles({ type: 'movie' }), true);
  assert.equal(holdsFiles(CALC.content), false);
  assert.equal(holdsFiles(PROMPT.content), false);
  assert.equal(holdsFiles({ type: 'image', jobs: [] }), false);
  assert.equal(holdsFiles({ type: 'draw', board: 'b' }), false);
});

test('a brought file is named as its kind', () => {
  assert.equal(fileNameOf('Image 1', 'image/png'), 'Image 1.png');
  assert.equal(fileNameOf('cover.png', 'image/png'), 'cover.png');
  assert.equal(fileNameOf('Hero: v2', 'video/mp4'), 'Hero  v2.mp4');
  assert.equal(fileNameOf('', 'application/pdf'), 'file.pdf');
  assert.equal(fileNameOf('scene', 'application/x-unknown'), 'scene');
});
