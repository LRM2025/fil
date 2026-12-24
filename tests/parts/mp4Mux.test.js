import test from 'node:test';
import assert from 'node:assert/strict';
import { muxMp4 } from '../../src/backend/mp4Mux.js';

function boxes(buf, at = 0, end = buf.length) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  while (at < end) {
    const size = dv.getUint32(at);
    const type = String.fromCharCode(...buf.subarray(at + 4, at + 8));
    out.push({ type, start: at, size, body: at + 8 });
    assert.ok(size >= 8 && at + size <= end, `${type} fits`);
    at += size;
  }
  assert.equal(at, end);
  return out;
}
const child = (buf, b, type, skip = 0) =>
  boxes(buf, b.body + skip, b.start + b.size).find((x) => x.type === type);
const u32 = (buf, at) => new DataView(buf.buffer, buf.byteOffset).getUint32(at);

const avcC = new Uint8Array([
  1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x28, 1, 0, 4, 0x68, 0xee,
  0x3c, 0x80,
]);
const samples = [
  { data: new Uint8Array([0, 0, 0, 3, 0x65, 1, 2]), key: true },
  { data: new Uint8Array([0, 0, 0, 2, 0x41, 9]), key: false },
  { data: new Uint8Array([0, 0, 0, 1, 0x41]), key: false },
  { data: new Uint8Array([0, 0, 0, 2, 0x65, 7]), key: true },
];

test('an MP4 is ftyp, moov, then the frames in mdat', () => {
  const mp4 = muxMp4({
    width: 1920,
    height: 1440,
    fps: 30,
    description: avcC,
    samples,
  });
  const top = boxes(mp4);
  assert.deepEqual(
    top.map((b) => b.type),
    ['ftyp', 'moov', 'mdat'],
  );
  const mdat = top[2];
  assert.equal(mdat.size, 8 + 7 + 6 + 5 + 6);

  const trak = child(mp4, top[1], 'trak');
  const mdia = child(mp4, trak, 'mdia');
  const stbl = child(mp4, child(mp4, mdia, 'minf'), 'stbl');
  const stco = child(mp4, stbl, 'stco');
  const first = u32(mp4, stco.body + 8);
  assert.equal(first, mdat.body);
  assert.deepEqual([...mp4.subarray(first, first + 7)], [...samples[0].data]);
  const stsz = child(mp4, stbl, 'stsz');
  assert.equal(u32(mp4, stsz.body + 8), 4);
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => u32(mp4, stsz.body + 12 + i * 4)),
    [7, 6, 5, 6],
  );
  const stss = child(mp4, stbl, 'stss');
  assert.equal(u32(mp4, stss.body + 4), 2);
  assert.deepEqual([u32(mp4, stss.body + 8), u32(mp4, stss.body + 12)], [1, 4]);
  const stts = child(mp4, stbl, 'stts');
  assert.deepEqual(
    [u32(mp4, stts.body + 8), u32(mp4, stts.body + 12)],
    [4, 3000],
  );
  const mdhd = child(mp4, mdia, 'mdhd');
  assert.deepEqual(
    [u32(mp4, mdhd.body + 12), u32(mp4, mdhd.body + 16)],
    [90000, 12000],
  );
  const mvhd = child(mp4, top[1], 'mvhd');
  assert.equal(mvhd.size, 108);
  assert.equal(u32(mp4, mvhd.body + 16), 133);
  const tkhd = child(mp4, trak, 'tkhd');
  assert.equal(tkhd.size, 92);
  assert.deepEqual(
    [u32(mp4, tkhd.body + 76) / 65536, u32(mp4, tkhd.body + 80) / 65536],
    [1920, 1440],
  );
  const stsd = child(mp4, stbl, 'stsd');
  const avc1 = boxes(mp4, stsd.body + 8, stsd.start + stsd.size)[0];
  assert.equal(avc1.type, 'avc1');
  const inner = boxes(mp4, avc1.body + 78, avc1.start + avc1.size);
  assert.deepEqual(
    inner.map((b) => b.type),
    ['avcC', 'pasp'],
  );
  assert.deepEqual(
    [...mp4.subarray(inner[0].body, inner[0].start + inner[0].size)],
    [...avcC],
  );
});

test('all keyframes need no sync table; nothing to write is an error', () => {
  const mp4 = muxMp4({
    width: 2,
    height: 2,
    fps: 24,
    description: avcC,
    samples: samples.map((s) => ({ ...s, key: true })),
  });
  const moov = boxes(mp4)[1];
  const stbl = child(
    mp4,
    child(mp4, child(mp4, child(mp4, moov, 'trak'), 'mdia'), 'minf'),
    'stbl',
  );
  assert.equal(child(mp4, stbl, 'stss'), undefined);
  assert.throws(() =>
    muxMp4({ width: 2, height: 2, fps: 30, description: avcC, samples: [] }),
  );
  assert.throws(() =>
    muxMp4({ width: 2, height: 2, fps: 30, description: null, samples }),
  );
});
