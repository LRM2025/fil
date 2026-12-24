import test from 'node:test';
import assert from 'node:assert/strict';
import {
  videoSize,
  videoFit,
  bitrateOf,
} from '../../src/backend/layerVideo.js';

test('a video is at most 1920 a side, never larger than the picture, sides even', () => {
  assert.deepEqual(videoSize(1664, 2496), [1280, 1920]);
  assert.deepEqual(videoSize(2304, 1728), [1920, 1440]);
  assert.deepEqual(videoSize(801, 601), [802, 602]);
  assert.deepEqual(videoSize(1000, 1000, 720), [720, 720]);
});

test('a video kept on a small plan fits its file size, smaller when it must be', () => {
  const free = videoFit(1664, 2496, 3, 30, 1048576);
  assert.equal(free.max, 1080);
  assert.ok((free.bitrate * 3) / 8 <= 1048576 * 0.8);
  const pro = videoFit(1664, 2496, 3, 30, 10485760);
  assert.deepEqual(pro, { max: 1920, bitrate: bitrateOf(1280, 1920, 30) });
  assert.equal(videoFit(1664, 2496, 60, 30, 1048576).max, 540);
});
