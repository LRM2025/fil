import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';

globalThis.location = { origin: 'https://fil.test' };
globalThis.localStorage = (() => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
})();
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.fetch = async () =>
  new Response(new Blob([new Uint8Array(10)], { type: 'video/mp4' }));

const { sceneAlpha, sceneInfo } =
  await import('../../src/backend/video/scene.js');
const runtimeModule = await import('../../src/backend/video/sceneRuntime.js');
const { sceneRuntime } = runtimeModule;
const { MediaStore, playedFile } =
  await import('../../src/backend/video/media.js');
const { Frames } = await import('../../src/backend/video/render.js');
const E = await import('../../src/backend/video/edit.js');
const { applyOps, describeEdit } =
  await import('../../src/backend/video/ops.js');
const { shotsAt } = await import('../../src/backend/video/frame.js');
const { setCapStyle, capStyleWords } =
  await import('../../src/backend/video/captions.js');
const { FONTS, fontNamed, fontsHref } = await import('../../src/data/fonts.js');
const { VIDEO_SET, VIDEO_COMMAND } = await import('../../server/mcpCatalog.js');

const VID = '0d4c1f2a-1b2c-4d3e-8f90-123456789abc';
const PIC = '9a8b7c6d-5e4f-4a3b-9c2d-0123456789ab';
const page = (head = '', body = '') =>
  `<!doctype html><html><head><meta name="fil:duration" content="4">${head}</head><body>${body}</body></html>`;

test('a scene says it’s see-through with <meta name="fil:alpha">', () => {
  const clear = page('<meta name="fil:alpha" content="1">');
  assert.equal(sceneAlpha(clear), true);
  assert.equal(
    sceneAlpha(page('<meta content="true" name="fil:alpha">')),
    true,
  );
  assert.equal(sceneAlpha(page('<meta name="fil:alpha" content="0">')), false);
  assert.equal(sceneAlpha(page()), false);
  assert.equal(
    sceneAlpha(page('<style>html,body{background:transparent}</style>')),
    false,
  );
  assert.equal(sceneInfo(clear, new DOMParser()).alpha, true);
  assert.equal('alpha' in sceneInfo(page(), new DOMParser()), false);
});

function fakeFrame() {
  const els = [];
  const el = (src, sources = []) => {
    const attrs = new Map(src ? [['src', src]] : []);
    const v = {
      attrs,
      sources,
      loads: 0,
      autoplay: false,
      loop: false,
      duration: NaN,
      currentTime: 0,
      getAttribute: (k) => attrs.get(k) ?? null,
      setAttribute: (k, x) => attrs.set(k, x),
      load: () => v.loads++,
      querySelectorAll: () => sources,
      addEventListener() {},
    };
    return v;
  };
  const source = (src) => el(src);
  let n = 0;
  const window = {
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  };
  const document = {
    getAnimations: () => [],
    querySelectorAll: (sel) => (sel === 'svg' ? [] : els),
  };
  const URL = { createObjectURL: () => `blob:frame/${++n}` };
  const clock = sceneRuntime('/*shot*/')
    .split('<script data-fil-scene>')[1]
    .split('</script>')[0];
  new Function(
    'window',
    'performance',
    'Date',
    'Math',
    'HTMLMediaElement',
    'Element',
    'document',
    'URL',
    clock,
  )(
    window,
    {},
    { now: () => 0 },
    Object.create(Math),
    { prototype: { pause() {} } },
    { prototype: { animate() {} } },
    document,
    URL,
  );
  return { els, el, source, scene: window.__filScene };
}

test('a scene plays library videos by address, from links its frame makes of their files', () => {
  const f = fakeFrame();
  const video = f.el(`facet:asset/${VID}`);
  const sourced = f.el(null, [f.source(`facet:asset/${VID}`)]);
  const other = f.el(`facet:asset/${PIC}`);
  f.els.push(video, sourced, other);
  f.scene.ownMedia({ [VID]: new Blob(['mp4']) });
  assert.equal(video.getAttribute('src'), 'blob:frame/1');
  assert.equal(sourced.sources[0].getAttribute('src'), 'blob:frame/1');
  assert.equal(sourced.loads, 1);
  assert.equal(other.getAttribute('src'), `facet:asset/${PIC}`);
  const late = f.el(`facet:asset/${VID}`);
  f.els.push(late);
  f.scene.step(100);
  assert.equal(late.getAttribute('src'), 'blob:frame/1');

  const script = sceneRuntime('/*shot*/');
  const start = script.slice(
    script.indexOf("d.op === 'start'"),
    script.indexOf("d.op === 'frame'"),
  );
  assert.ok(
    start.indexOf('ownMedia(d.media)') > 0 &&
      start.indexOf('ownMedia(d.media)') < start.indexOf('await videos()'),
  );
  assert.match(
    start,
    /backgroundColor: d\.alpha \? null : ground\(\) \|\| '#000000'/,
  );
});

test('a scene’s video is drawn in its own shape, so its object-fit crops it as the page does', () => {
  const { videoDrawn } = runtimeModule;
  assert.deepEqual(videoDrawn(1920, 1080, 400, 400, 'cover', 1), {
    w: 711,
    h: 400,
  });
  assert.deepEqual(videoDrawn(1920, 1080, 400, 400, 'contain', 1), {
    w: 711,
    h: 400,
  });
  assert.deepEqual(videoDrawn(1920, 1080, 400, 400, 'cover', 2), {
    w: 1422,
    h: 800,
  });
  assert.deepEqual(videoDrawn(320, 160, 400, 400, 'cover', 1), {
    w: 320,
    h: 160,
  });
  assert.deepEqual(videoDrawn(1920, 1080, 400, 400, 'none', 1), {
    w: 1920,
    h: 1080,
  });
  assert.deepEqual(videoDrawn(1920, 1080, 400, 400, 'scale-down', 1), {
    w: 1920,
    h: 1080,
  });
  assert.equal(videoDrawn(1920, 1080, 400, 400, 'fill', 1), null);
  assert.equal(videoDrawn(0, 0, 400, 400, 'cover', 1), null);

  const script = sceneRuntime('/*shot*/');
  const code = script.slice(
    script.indexOf('const videoDrawn = '),
    script.indexOf('// The drawing copies the page'),
  );
  class Video {
    constructor(vw, vh, fit) {
      Object.assign(this, { videoWidth: vw, videoHeight: vh, fit });
    }
    get offsetWidth() {
      return 400;
    }
    get offsetHeight() {
      return 300;
    }
  }
  const covered = new Video(1920, 1080, 'cover');
  const filled = new Video(1920, 1080, 'fill');
  const document = {
    querySelectorAll: (sel) => (sel === 'video' ? [covered, filled] : []),
  };
  const fitted = new Function(
    'document',
    'getComputedStyle',
    'size',
    `${code}; return fitted;`,
  )(document, (v) => ({ objectFit: v.fit }), { scale: 1 });
  const undo = fitted();
  assert.deepEqual([covered.offsetWidth, covered.offsetHeight], [533, 300]);
  assert.deepEqual([filled.offsetWidth, filled.offsetHeight], [400, 300]);
  undo();
  assert.deepEqual([covered.offsetWidth, covered.offsetHeight], [400, 300]);
  const frame = script.slice(script.indexOf("d.op === 'frame'"));
  assert.ok(frame.indexOf('fitted()') < frame.indexOf('domToCanvas(ctx)'));
  assert.match(frame, /finally \{\s*unfit\(\);/);
});

test('a scene page’s library videos are handed over as files, its pictures written in', async () => {
  const store = new MediaStore({
    url: (id) => `https://files.test/${id}`,
    asset: (id) => (id === PIC ? { kind: 'image' } : null),
  });
  const files = {
    [VID]: new Blob(['mp4'], { type: 'video/mp4' }),
    [PIC]: new Blob(['png'], { type: 'image/png' }),
  };
  store.blob = async (id) => files[id];
  const html = page(
    '',
    `<video src="facet:asset/${VID}" muted autoplay></video><img src="facet:asset/${PIC}">`,
  );
  const out = await store.withPictures(html);
  assert.ok(out.html.includes(`<video src="facet:asset/${VID}"`));
  assert.equal(out.media[VID], files[VID]);
  assert.ok(!out.html.includes(`facet:asset/${PIC}`));
  assert.equal(out.media[PIC], undefined);
  assert.equal(out.whole, false);
  assert.deepEqual(await store.withPictures(page()), {
    html: page(),
    whole: true,
    media: {},
  });
  assert.equal(playedFile(new Blob([], { type: 'audio/mpeg' })), true);
  assert.equal(
    playedFile(new Blob([], { type: 'application/octet-stream' }), {
      kind: 'video',
    }),
    true,
  );
  assert.equal(
    playedFile(new Blob([], { type: 'image/webp' }), { kind: 'image' }),
    false,
  );
  store.dispose();
});

const bunny = (clear) => {
  const sinks = [];
  const track = {
    canDecode: async () => true,
    getDisplayWidth: async () => 1920,
    getDisplayHeight: async () => 1080,
    canBeTransparent: async () => clear,
  };
  return {
    sinks,
    ALL_FORMATS: [],
    BlobSource: class {},
    Input: class {
      getPrimaryVideoTrack = async () => track;
      dispose() {}
    },
    CanvasSink: class {
      constructor(_, o) {
        sinks.push(o);
      }
      canvases() {
        return (async function* () {
          yield { canvas: { width: 1920, height: 1080 }, timestamp: 0 };
        })();
      }
    },
  };
};

test('the export reads a see-through scene with its alpha, so what’s under it shows', async () => {
  const edit = E.newEdit();
  const c = {
    id: 'c1',
    kind: 'video',
    asset: 'scene:p#',
    html: {},
    at: 0,
    dur: 4,
  };
  const store = {
    blob: async () => new Blob(['webm'], { type: 'video/webm' }),
  };
  for (const clear of [true, false]) {
    const mb = bunny(clear);
    const frames = new Frames(mb, store, c, 1920, 1080, edit);
    assert.ok(await frames.at(0));
    assert.equal(!!mb.sinks[0].alpha, clear);
    frames.close();
  }
  const mb = bunny(false);
  await new Frames(mb, store, c, 1920, 1080, edit, { alpha: true }).at(0);
  assert.equal(mb.sinks[0].alpha, true);
});

test('agents put an HTML scene over the story with overlay, or a lane above it', () => {
  const NODES = {
    s1: { kind: 'video', asset: 'f1', node: 's1', name: 'Shot 1', len: 5 },
    s2: { kind: 'video', asset: 'f2', node: 's2', name: 'Shot 2', len: 4 },
    m1: {
      kind: 'video',
      html: {},
      asset: 'page1',
      node: 'm1',
      name: 'Lower third',
      len: 4,
    },
  };
  const item = (ref) => (NODES[ref.node] ? { ...NODES[ref.node] } : null);
  const run = (edit, ops) => applyOps(edit, ops, { item });
  let { edit, results } = run(E.newEdit(), [
    { op: 'add', nodes: ['s1', 's2'] },
  ]);
  const story = results[0].clips;
  ({ edit, results } = run(edit, [
    { op: 'add', node: 'm1', at: 3, overlay: true },
  ]));
  const sc = E.clipOf(edit, results[0].clips[0]);
  assert.ok(sc.html && sc.ov);
  assert.equal(sc.at, 3);
  assert.deepEqual(describeEdit(edit).scenes, story);
  assert.deepEqual(
    shotsAt(edit, 4).map((s) => s.clip.id),
    [story[0], sc.id],
  );
  ({ edit, results } = run(edit, [{ op: 'add', node: 'm1', overlay: true }]));
  const first = E.clipOf(edit, results[0].clips[0]);
  assert.deepEqual([first.at, first.ov], [0, true]);
  assert.deepEqual(describeEdit(edit).scenes, story);
  assert.equal(shotsAt(edit, 1).at(-1).clip.id, first.id);
  const under = E.clipOf(edit, story[0]).track;
  ({ edit } = run(edit, [{ op: 'lane', lane: under, above: sc.track }]));
  assert.equal(shotsAt(edit, 4).at(-1).clip.id, story[0]);
  ({ edit } = run(edit, [{ op: 'lane', lane: sc.track, above: under }]));
  assert.equal(shotsAt(edit, 4).at(-1).clip.id, sc.id);
});

test('STIX Two Text is one of Fil’s fonts: words, captions and agents keep it', () => {
  const stix = fontNamed('STIX Two Text');
  assert.ok(FONTS.includes(stix));
  assert.equal(stix.kind, 'serif');
  assert.match(
    fontsHref([stix]),
    /family=STIX\+Two\+Text:ital,wght@0,400\.\.700;1,400\.\.700/,
  );
  assert.ok(E.FONTS.includes('STIX Two Text'));
  assert.ok(VIDEO_SET.properties.font.enum.includes('STIX Two Text'));
  assert.ok(
    VIDEO_COMMAND.properties.look.properties.font.enum.includes(
      'STIX Two Text',
    ),
  );
  assert.equal(
    capStyleWords(setCapStyle({}, { font: 'STIX Two Text' })).font,
    'STIX Two Text',
  );
  let [edit, [id]] = E.addItems(E.newEdit(), [
    { kind: 'text', text: 'How it works' },
  ]);
  ({ edit } = applyOps(
    edit,
    [{ op: 'set', clip: id, set: { font: 'STIX Two Text' } }],
    { item: () => null },
  ));
  assert.equal(E.clipOf(edit, id).font, 'STIX Two Text');
});
