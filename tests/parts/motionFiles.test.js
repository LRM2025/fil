import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sniffMotion,
  sniffMotionHead,
  motionWord,
  motionFormat,
  isMotionAsset,
} from '../../server/motionFiles.js';
import { zipFiles } from '../../src/backend/designSystem.js';

const anim = (more = {}) => ({
  v: '5.7.4',
  fr: 60,
  ip: 0,
  op: 120,
  w: 960,
  h: 540,
  nm: 'Dots',
  assets: [],
  layers: [{ ty: 4 }],
  ...more,
});
const RIV = Buffer.from([0x52, 0x49, 0x56, 0x45, 7, 0, 0, 9]);

test('a whole file: Lottie JSON, dotLottie, Rive, or none', async () => {
  const j = await sniffMotion(
    Buffer.from('﻿  ' + JSON.stringify(anim())),
    'dots.json',
  );
  assert.equal(j.mime, 'video/lottie+json');
  assert.deepEqual(j.facts, {
    format: 'Lottie JSON',
    width: 960,
    height: 540,
    frame_rate: 60,
    frames: 120,
    duration_seconds: 2,
    title: 'Dots',
  });
  assert.equal(await sniffMotion(Buffer.from('[{"a":1}]'), 'data.json'), null);
  assert.equal(
    await sniffMotion(Buffer.from('{"layers":[],"fr":30}'), 'half.json'),
    null,
  );
  const dot = Buffer.from(
    zipFiles({ 'animations/a.json': JSON.stringify(anim()) }),
  );
  assert.equal(
    (await sniffMotion(dot, 'download')).mime,
    'application/zip+dotlottie',
    'an unnamed zip holding animations',
  );
  assert.equal(
    await sniffMotion(
      Buffer.from(zipFiles({ 'readme.txt': 'hi' })),
      'site.zip',
    ),
    null,
    'any other zip',
  );
  await assert.rejects(
    sniffMotion(Buffer.from(zipFiles({ 'readme.txt': 'hi' })), 'empty.lottie'),
    /no animation/,
  );
  assert.equal((await sniffMotion(RIV, 'x')).facts.rive_version, '7.0');
  assert.equal(
    await sniffMotion(Buffer.from('RIFF....WAVEfmt '), 'a.wav'),
    null,
  );
});

test('a large file by its start and name', () => {
  const head = Buffer.from(
    JSON.stringify(
      anim({
        assets: [
          { id: 'image_0', p: 'data:image/png;base64,' + 'A'.repeat(4000) },
        ],
      }),
    ).slice(0, 2000),
  );
  const j = sniffMotionHead(head, 'big.json');
  assert.equal(j.mime, 'video/lottie+json');
  assert.equal(j.facts.width, 960);
  assert.equal(j.facts.duration_seconds, 2);
  assert.equal(sniffMotionHead(head, 'big.txt'), null, 'named as JSON');
  assert.equal(
    sniffMotionHead(
      Buffer.from('{"rows":[{"fr":1,"ip":0,"op":3,"w":1,"h":1}]}'),
      'data.json',
    ),
    null,
    'no layers or assets',
  );
  assert.equal(
    sniffMotionHead(Buffer.from('PK\x03\x04....'), 'kit.lottie').mime,
    'application/zip+dotlottie',
  );
  assert.equal(sniffMotionHead(Buffer.from('PK\x03\x04....'), 'kit.zip'), null);
  assert.equal(sniffMotionHead(RIV, 'whatever').mime, 'application/x-rive');
});

test('what a library file is, in words', () => {
  assert.equal(
    motionWord({ kind: 'file', mime_type: 'video/lottie+json' }),
    'Lottie animation',
  );
  assert.equal(
    motionWord({ kind: 'file', mime_type: 'application/x-rive' }),
    'Rive animation',
  );
  assert.equal(motionWord({ kind: 'image', mime_type: 'image/png' }), 'image');
  assert.equal(
    motionFormat({ kind: 'file', mime_type: 'application/zip+dotlottie' }),
    'dotLottie',
  );
  assert.equal(
    motionFormat({ kind: 'file', mime_type: 'application/zip' }),
    '',
  );
  assert.equal(
    isMotionAsset({ kind: 'file', mime_type: 'application/x-rive' }),
    true,
  );
});
