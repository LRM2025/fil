import test from 'node:test';
import assert from 'node:assert/strict';
import { motionPrompt, motionSecs } from '../../src/backend/video/motionAsk.js';
import { sceneDuration } from '../../src/backend/video/scene.js';
import * as E from '../../src/backend/video/edit.js';

test('motion design is asked to last exactly as long as the clip', () => {
  assert.equal(motionSecs(3), 3);
  assert.equal(motionSecs(2.9667), 2.97);
  assert.equal(motionSecs(0.1), 0.5);
  const p = motionPrompt({ dur: 2.9667 });
  assert.match(p, /lasts exactly 2\.97 seconds/);
  assert.equal(sceneDuration(`<head>${/<meta[^>]+>/.exec(p)[0]}</head>`), 2.97);
  assert.match(p, /plays once, not as a loop/);
  assert.match(p, /framed for a 16:9 video/);
  assert.match(
    motionPrompt({ dur: 4, shape: '9:16' }),
    /framed for a 9:16 video/,
  );
});

test('motion design keeps the picture’s words as live type, and its picture when asked', () => {
  const kept = motionPrompt({ dur: 3 });
  assert.match(kept, /data-fil-text/);
  assert.match(kept, /show that part of the picture itself/);
  assert.match(kept, /Choose motion that suits it/);
  const drawn = motionPrompt({
    dur: 3,
    keep: false,
    words: '  The headline types in.  ',
  });
  assert.match(drawn, /don't show the picture itself/);
  assert.match(drawn, /What happens: The headline types in\.$/);
  assert.doesNotMatch(drawn, /Choose motion/);
});

test('a picture turned into motion design keeps its place, length and look, not its close-in', () => {
  const pic = { kind: 'image', asset: 'pic', name: 'Slide 00' };
  let [e, [a, b]] = E.addItems(E.newEdit(), [pic, pic]);
  e = E.patchClip(e, a, {
    anIn: 'fade',
    trans: { type: 'dissolve', dur: 0.5 },
  });
  assert.equal(E.clipOf(e, a).motion, 'in');
  const next = E.replaceMedia(e, a, {
    kind: 'video',
    html: {},
    asset: 'page',
    node: 'n2',
    name: 'Slide 00',
    len: 3,
  });
  const c = E.clipOf(next, a);
  assert.equal(c.kind, 'video');
  assert.deepEqual(c.html, {});
  assert.equal(c.motion, undefined);
  assert.equal(c.amount, undefined);
  assert.equal(c.at, 0);
  assert.equal(c.dur, E.IMAGE_DUR);
  assert.equal(c.anIn, 'fade');
  assert.deepEqual(c.trans, { type: 'dissolve', dur: 0.5 });
  assert.equal(E.trackOf(next, c.track).kind, 'video');
  assert.equal(E.clipOf(next, b).at, E.IMAGE_DUR);
});

test('B-roll that becomes a scene in code stays over the story', () => {
  const vid = { kind: 'video', asset: 'v', name: 'Rec', len: 10 };
  let [e] = E.addItems(E.newEdit(), [vid]);
  let id;
  [e, id] = E.addItemAt(
    e,
    { kind: 'image', asset: 'pic', name: 'Over', ov: true },
    2,
  );
  const next = E.replaceMedia(e, id, {
    kind: 'video',
    html: {},
    asset: 'page',
    len: 3,
  });
  const c = E.clipOf(next, id);
  assert.equal(c.ov, true);
  const ix = (t) => next.tracks.findIndex((x) => x.id === t);
  const story = next.clips.find((x) => x.asset === 'v');
  assert.ok(ix(c.track) < ix(story.track), 'drawn over the story');
});
