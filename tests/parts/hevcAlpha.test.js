import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location ??= { origin: 'https://fil.test' };
globalThis.localStorage ??= (() => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
})();
globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};

const {
  codecIn,
  hvccAlpha,
  hevcSeeThrough,
  videoCodec,
  trackSeeThrough,
  whyCantPlay,
  probeBytes,
  HEVC_ALPHA,
  ON_BLACK,
} = await import('../../src/backend/video/codecs.js');

const b64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

const APPLE = b64(
  'AAAAHGZ0eXBtcDQyAAAAAWlzb21tcDQxbXA0MgAAA9Btb292AAAAbG12aGQAAAAA5w58pecOfKkAADwAAAAGAAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAADXHRyYWsAAABcdGtoZAAAAAHnDnym5w58qQAAAAEAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAAEAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAABgAAAAAAAAEAAAAAAtRtZGlhAAAAIG1kaGQAAAAA5w58pucOfKkAADwAAAAGAFXEAAAAAAAxaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAENvcmUgTWVkaWEgVmlkZW8AAAACe21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAjtzdGJsAAABQ3N0c2QAAAAAAAAAAQAAATNodmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAAvmh2Y0MBAWAAAACwAAAAAAA88AD8/fj4AAALBKAAAQApQAEMEf//AWAAAAMAsAAAAwAAAwA8FcG/PAgACDAoU4BQACBQDBj8V6ShAAIAI0IBAQFgAAADALAAAAMAAAMAPKAUIEHBj4gV7kWVTUBAQEAgACNCCQEBYAAAAwCwAAADAAADAB5IBQgQcGPiBXuRZVNwEBAUCKIAAgAHRAHALL0U2QAIRAlIAosaKbInAAEACU4BpQQAAH+QgAAAABNjb2xybmNseAABAAEAAQAAAAAMYWxtbwAAAQAAAAAZc2dwZAEAAABzeW5jAAAAAQAAAAEUAAAAJHNiZ3AAAAAAc3luYwAAAAIAAAABAAAAAQAAAAIAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAMAAAIAAAAAKGN0dHMBAAAAAAAAAwAAAAEAAAAAAAAAAQAAAgAAAAAB///+AAAAABRzdHNzAAAAAAAAAAEAAAABAAAAD3NkdHAAAAAAIBAYAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAADAAAAAQAAACBzdHN6AAAAAAAAAAAAAAADAAAA1AAAAC0AAAAnAAAAFHN0Y28AAAAAAAAAAQAAA/wAAAABbWRhdAAAAAAAAAE4AAAAO04BBTJHVkrcXExDP5TvxRE80UOoAQAAAwABAwAAAwABAgAJwyULAAADAAADAAQGHgwDkSsBDf////+AAAAAKCgBrwSotYByeWnk/+p2nptgAzf+Pdq//3DscSVAVer2xg1HjS1wc3YAAAA7TgkFMkdWStxcTEM/lO/FETzRQ6gBAAADAAMDAAADAAECAACHAAsAAAMAAAMABAYoDAORKwEN/////4AAAAAmKAmT6LWA+f3//h1Rddx+842PV/2jLoKTtJJxQBL7Z6F8LZE6wuAAAAATAgHQAiq80gnTkFsZgueAGIhFbAAAABICCaQAiq8005DyKxlduFgAIwoAAAAQAgHgBJe+II0uc747gDBB8wAAAA8CCagBJe+NLpYeQsAAD9I=',
);
const PLAIN = b64(
  'AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAAz1tb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAAIgABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACjHRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAIgAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAAEAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAACIAAAAAAAEAAAAAAgRtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAADwAAAACAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAGvbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABb3N0YmwAAAELc3RzZAAAAAAAAAABAAAA+2h2YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAQABAAEgAAABIAAAAAAAAAAEWTGF2YyBoZXZjX3ZpZGVvdG9vbGJveAAAAAAAAAAAAAAY//8AAAB3aHZjQwEBYAAAALAAAAAAAB7wAPz9+PgAAA8DoAABABhAAQwB//8BYAAAAwCwAAADAAADAB4LwJChAAEAKkIBAQFgAAADALAAAAMAAAMAHqAUIEHBj4gL7kWRS/8ufxP6wFqBAQEAQKIAAQAHRAHAcvBTJAAAAApmaWVsAQAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAABb4AAAW+AAAAAYc3R0cwAAAAAAAAABAAAAAQAAAgAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3oAAAAAAAAAYgAAAAEAAAAUc3RjbwAAAAAAAAABAAADaQAAAD11ZHRhAAAANW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAACGlsc3QAAAAIZnJlZQAAAGptZGF0AAAAO04BBTJHVkrcXExDP5TvxRE80UOoAQAAAwABAwAAAwABAgAAhwALAAADAAADAAQHzAwDkSsBDf////+AAAAAHygBrzIsIOiF6G++1va6lh/8+16qNQqKkXuaLpvceB8=',
);
const at = (b, text) => Buffer.from(b).indexOf(Buffer.from(text, 'latin1'));
const hvccOf = (b) => {
  const i = at(b, 'hvcC');
  const size = (b[i - 4] << 24) | (b[i - 3] << 16) | (b[i - 2] << 8) | b[i - 1];
  return b.subarray(i + 4, i - 4 + size);
};
const moovLast = (b) => {
  const boxes = [];
  for (let i = 0; i + 8 <= b.length; ) {
    const size = (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
    boxes.push(b.subarray(i, i + size));
    i += size;
  }
  const isMoov = (x) =>
    Buffer.from(x.subarray(4, 8)).toString('latin1') === 'moov';
  return new Uint8Array(
    Buffer.concat([
      ...boxes.filter((x) => !isMoov(x)),
      ...boxes.filter(isMoov),
    ]),
  );
};

test('HEVC with a see-through background is told from its sample description, by any of its three signs', () => {
  assert.equal(codecIn(APPLE), HEVC_ALPHA);
  assert.equal(
    codecIn(probeBytes()),
    HEVC_ALPHA,
    'the probe, made by hevc_videotoolbox: the SEI alone',
  );
  assert.equal(codecIn(PLAIN), 'HEVC');
  const noSei = APPLE.slice();
  noSei[at(noSei, '\x4e\x01\xa5') + 2] = 0x05;
  assert.equal(hvccAlpha(hvccOf(noSei)), false);
  assert.equal(codecIn(noSei), HEVC_ALPHA, 'almo says so');
  const none = noSei.slice();
  none[at(none, 'almo')] = 0x78;
  const entry = at(none, 'hvc1') - 4;
  assert.equal((none[entry + 82] << 8) | none[entry + 83], 24);
  assert.equal(codecIn(none), 'HEVC', 'none of the three: plain HEVC');
  none[entry + 83] = 32;
  assert.equal(codecIn(none), HEVC_ALPHA, 'a depth of 32 says so');
  assert.equal(hvccAlpha(hvccOf(APPLE)), true);
  assert.equal(hvccAlpha(hvccOf(PLAIN)), false);
  assert.equal(hvccAlpha(new Uint8Array(10)), false);
});

test('a video file is read from its moov alone, wherever it is', async () => {
  const blob = (b) => new Blob([b], { type: 'video/mp4' });
  assert.equal(await hevcSeeThrough(blob(APPLE)), true);
  assert.equal(
    await hevcSeeThrough(blob(moovLast(APPLE))),
    true,
    'its moov after its mdat',
  );
  assert.equal(await hevcSeeThrough(blob(PLAIN)), false);
  assert.equal(
    await hevcSeeThrough(
      blob(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8])),
    ),
    false,
    'a WebM',
  );
  assert.equal(await videoCodec(blob(moovLast(probeBytes()))), HEVC_ALPHA);
  assert.match(
    whyCantPlay(HEVC_ALPHA),
    /see-through background, which this browser can’t play: open it in Safari, or export it as a WebM \(VP9\) to keep it see-through/,
  );
});
