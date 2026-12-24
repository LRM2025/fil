import test from 'node:test';
import assert from 'node:assert/strict';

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

const { codecsFor, renderEdit } =
  await import('../../src/backend/video/render.js');
const { MediaStore, sceneKey } =
  await import('../../src/backend/video/media.js');
const { SCENE_DRAWN } = await import('../../src/backend/video/scene.js');

const browser = ({ video = 'avc', audio = 'aac' } = {}) => ({
  getFirstEncodableVideoCodec: async () => video,
  getFirstEncodableAudioCodec: async () => audio,
});

test('an export with sound where the browser can’t encode it stops, saying so', async () => {
  await assert.rejects(
    codecsFor(browser({ audio: null }), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: true,
    }),
    /can’t make the video’s sound, so it would come out silent/,
  );
  assert.deepEqual(
    await codecsFor(browser({ audio: null }), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: false,
    }),
    { vcodec: 'avc', acodec: null },
  );
  assert.deepEqual(
    await codecsFor(browser({ audio: 'opus' }), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: true,
    }),
    { vcodec: 'avc', acodec: 'opus' },
  );
  await assert.rejects(
    codecsFor(browser({ video: null }), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: false,
    }),
    /can’t make videos/,
  );
});

test('an export keeps the editor’s files until it’s done, closed or not', async () => {
  const s = new MediaStore({
    url: (id) => `https://files.test/${id}`,
    asset: () => null,
  });
  const letGo = s.hold();
  assert.ok(s.held);
  s.dispose();
  assert.ok(!s.gone);
  assert.ok(s.closing);
  letGo();
  letGo();
  assert.equal(s.gone, true);
  assert.ok(!s.held);
  const t = new MediaStore({
    url: (id) => `https://files.test/${id}`,
    asset: () => null,
  });
  t.dispose();
  assert.equal(t.gone, true);
});

test('renderEdit holds its store while it runs, and lets go however it ends', async () => {
  const calls = [];
  const store = {
    hold: () => (calls.push('hold'), () => calls.push('let go')),
  };
  await assert.rejects(
    renderEdit({ ratio: '16:9', fps: 30, tracks: [], clips: [] }, { store }),
    /Add a clip/,
  );
  assert.deepEqual(calls, ['hold', 'let go']);
});

test('a scene is kept by a name with how scenes are drawn in it', () => {
  assert.equal(
    sceneKey('s1', 1920, 1080, 30),
    `s1@1920x1080@30@d${SCENE_DRAWN}`,
  );
  assert.notEqual(sceneKey('s1', 1920, 1080, 30), 's1@1920x1080@30');
});

test('an export bigger than the edit’s frame has its scenes drawn at its size, then the edit’s again', () => {
  const s = new MediaStore({
    url: (id) => `https://files.test/${id}`,
    asset: () => null,
  });
  const edit = { ratio: '16:9', fps: 30, tracks: [], clips: [] };
  s.noteScenes(edit);
  assert.deepEqual([s.sceneSize.w, s.sceneSize.h], [1920, 1080]);
  const back = s.scenesAtLeast(3840, 2160);
  s.noteScenes(edit);
  assert.deepEqual([s.sceneSize.w, s.sceneSize.h], [3840, 2160]);
  assert.deepEqual(s.sceneSize.lay, { w: 1920, h: 1080 });
  assert.equal(
    sceneKey('s1', 3840, 2160, 30, s.sceneSize.lay),
    `s1@3840x2160@30@d${SCENE_DRAWN}@from1920x1080`,
  );
  assert.equal(
    sceneKey('s1', 1920, 1080, 30, { w: 1920, h: 1080 }),
    sceneKey('s1', 1920, 1080, 30),
  );
  s.scenesAtLeast(1280, 720)();
  back();
  assert.deepEqual([s.sceneSize.w, s.sceneSize.h], [1920, 1080]);
  s.dispose();
});
