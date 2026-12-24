import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOST_PIXELS,
  fitPixels,
  isRaw,
  jpegInfo,
  needsRedraw,
  readTiff,
  renamed,
} from '../../src/backend/photoFile.js';

function jpeg(w, h, { sof = 0xc0, turn = 0 } = {}) {
  const out = [0xff, 0xd8];
  if (turn) {
    const tiff = [
      0x49,
      0x49,
      42,
      0,
      8,
      0,
      0,
      0,
      1,
      0,
      0x12,
      0x01,
      3,
      0,
      1,
      0,
      0,
      0,
      turn,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    out.push(
      0xff,
      0xe1,
      (body.length + 2) >> 8,
      (body.length + 2) & 255,
      ...body,
    );
  }
  out.push(
    0xff,
    sof,
    0,
    11,
    8,
    h >> 8,
    h & 255,
    w >> 8,
    w & 255,
    1,
    1,
    0x11,
    0,
  );
  out.push(0xff, 0xda, 0, 2, 0xff, 0xd9);
  return out;
}

function dng({ le = true, turn = 6 } = {}) {
  const bytes = [];
  const u16 = (v) => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]);
  const u32 = (v) =>
    le
      ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24]
      : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255];
  const put = (at, arr) => arr.forEach((b, i) => (bytes[at + i] = b));
  const entry = (tag, type, count, value) => [
    ...u16(tag),
    ...u16(type),
    ...u32(count),
    ...(type === 3 && count === 1 ? [...u16(value), 0, 0] : u32(value)),
  ];
  const ifd = (entries, next) => [
    ...u16(entries.length),
    ...entries.flat(),
    ...u32(next),
  ];
  const big = jpeg(4032, 3024),
    lossless = jpeg(4032, 3024, { sof: 0xc3 }),
    thumb = jpeg(160, 120);
  const IFD0 = 8,
    RAW = 200,
    PREVIEW = 300,
    IFD1 = 400,
    SUBS = 480,
    DATA = 512;
  const at = { big: DATA, lossless: DATA + 64, thumb: DATA + 128 };
  put(0, [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(IFD0)]);
  put(
    IFD0,
    ifd(
      [
        entry(0x00fe, 4, 1, 1),
        entry(0x0112, 3, 1, turn),
        entry(0x014a, 4, 2, SUBS),
      ],
      IFD1,
    ),
  );
  put(SUBS, [...u32(RAW), ...u32(PREVIEW)]);
  put(
    RAW,
    ifd(
      [
        entry(0x0103, 3, 1, 7),
        entry(0x0144, 4, 1, at.lossless),
        entry(0x0145, 4, 1, lossless.length),
      ],
      0,
    ),
  );
  put(
    PREVIEW,
    ifd(
      [
        entry(0x0103, 3, 1, 7),
        entry(0x0111, 4, 1, at.big),
        entry(0x0117, 4, 1, big.length),
      ],
      0,
    ),
  );
  put(
    IFD1,
    ifd([entry(0x0201, 4, 1, at.thumb), entry(0x0202, 4, 1, thumb.length)], 0),
  );
  put(at.big, big);
  put(at.lossless, lossless);
  put(at.thumb, thumb);
  for (let i = 0; i < bytes.length; i++) bytes[i] ??= 0;
  return { bytes: Uint8Array.from(bytes), at, big, thumb };
}

test('a DNG gives its largest drawable preview first, its turn, and never its sensor data', () => {
  for (const le of [true, false]) {
    const { bytes, at, big, thumb } = dng({ le });
    const got = readTiff(bytes);
    assert.equal(got.orientation, 6);
    assert.deepEqual(got.pictures, [
      { at: at.big, length: big.length, w: 4032, h: 3024, type: 'image/jpeg' },
      {
        at: at.thumb,
        length: thumb.length,
        w: 160,
        h: 120,
        type: 'image/jpeg',
      },
    ]);
  }
});

test('what isn’t a TIFF reads as nothing, and a broken one gives what it can', () => {
  assert.equal(readTiff(Uint8Array.from(jpeg(10, 10))), null);
  assert.equal(readTiff(new Uint8Array(4)), null);
  const { bytes } = dng();
  assert.deepEqual(readTiff(bytes.subarray(0, 300)).pictures, []);
});

test('a JPEG’s size, whether a browser draws it, and its own Exif turn', () => {
  assert.deepEqual(jpegInfo(Uint8Array.from(jpeg(800, 600))), {
    w: 800,
    h: 600,
    drawn: true,
    orientation: 1,
  });
  assert.deepEqual(jpegInfo(Uint8Array.from(jpeg(800, 600, { sof: 0xc2 }))), {
    w: 800,
    h: 600,
    drawn: true,
    orientation: 1,
  });
  assert.equal(
    jpegInfo(Uint8Array.from(jpeg(800, 600, { sof: 0xc3 }))).drawn,
    false,
  );
  assert.equal(
    jpegInfo(Uint8Array.from(jpeg(800, 600, { turn: 8 }))).orientation,
    8,
  );
  assert.equal(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null);
});

test('which pictures are drawn again before they’re kept', () => {
  assert.equal(
    needsRedraw({ name: 'IMG_2440.DNG', type: 'image/x-adobe-dng' }),
    true,
  );
  assert.equal(
    needsRedraw({ name: 'IMG_2441.HEIC', type: 'image/heic' }),
    true,
  );
  assert.equal(needsRedraw({ name: 'IMG_2440.DNG', type: '' }), true);
  assert.equal(needsRedraw({ name: 'scan.tif', type: 'image/tiff' }), true);
  assert.equal(needsRedraw({ name: 'a.avif', type: 'image/avif' }), true);
  for (const type of [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'image/jpg',
  ])
    assert.equal(needsRedraw({ name: 'x', type }), false, type);
  assert.equal(needsRedraw({ name: 'clip.mp4', type: 'video/mp4' }), false);
  assert.equal(needsRedraw({ name: 'notes.txt', type: '' }), false);
  assert.equal(isRaw({ name: 'a.NEF', type: '' }), true);
  assert.equal(isRaw({ name: 'a.heic', type: 'image/heic' }), false);
});

test('a 48 MP photo is drawn within what a phone’s canvas holds, in proportion', () => {
  const { w, h } = fitPixels(8064, 6048);
  assert.ok(w * h <= MOST_PIXELS);
  assert.ok(Math.abs(w / h - 8064 / 6048) < 0.001);
  assert.deepEqual(fitPixels(4032, 3024), { w: 4032, h: 3024 });
  assert.equal(renamed('IMG_2440.DNG', 'jpg'), 'IMG_2440.jpg');
  assert.equal(renamed('photo', 'png'), 'photo.png');
});
