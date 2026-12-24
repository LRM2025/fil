import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import * as C from '../../src/backend/video/captions.js';
import { applyOps } from '../../src/backend/video/ops.js';

const A = '00000000-0000-4000-8000-0000000000f1';
function said(text, from = 0.5) {
  let t = from;
  return text.split(' ').map((w) => {
    const d = 0.1 + w.length * 0.045;
    const out = [w, Math.round(t * 100) / 100, Math.round((t + d) * 100) / 100];
    t += d + (/[.!?]$/.test(w) ? 0.35 : 0.06);
    return out;
  });
}
function voice(script, len = 30) {
  let [e] = E.addItems(E.newEdit(), [
    { kind: 'audio', asset: A, len, name: 'VO' },
  ]);
  const track = C.normTrack({
    v: 1,
    words: { [A]: said(script) },
    src: { [A]: 'align' },
  });
  return { e: { ...e, cap: { on: true, file: C.keepTrack(track) } }, track };
}
const texts = (e, track) => C.cuesOf(e, track).map(C.cueText);
const cutWords = (e, track, a, b = a) => {
  const words = C.transcriptOf(C.cuesOf(e, track), track);
  const span = C.cutSpanOf(words, a, b);
  return E.tidyLanes(E.cutSpan(e, span[0], span[1]));
};

test('a filler word cut out leaves its caption one, in the video and its SRT', () => {
  const { e, track } = voice(
    'Today we uh take an idea all the way to a launched site.',
  );
  const words = C.transcriptOf(C.cuesOf(e, track), track);
  const cut = cutWords(
    e,
    track,
    words.findIndex((w) => w.text === 'uh'),
  );
  assert.equal(
    cut.clips.filter((c) => c.kind === 'audio').length,
    2,
    'the voiceover in two',
  );
  assert.deepEqual(texts(cut, track), [
    'Today we take an idea all the way to a launched site.',
  ]);
  assert.equal(C.toSRT(C.cuesOf(cut, track)).split('-->').length - 1, 1);
});

test('a caption across a cut: its words fixed, split and merged without the cut word coming back', () => {
  const { e, track } = voice(
    'Today we uh take an idea all the way. Then we ship it.',
  );
  const words = C.transcriptOf(C.cuesOf(e, track), track);
  const cut = cutWords(
    e,
    track,
    words.findIndex((w) => w.text === 'uh'),
  );
  const [cue] = C.cuesOf(cut, track);
  assert.ok(cue.hid?.length === 1);
  let t = C.setCueText(track, cue, 'Today we bring an idea all the way.');
  assert.equal(texts(cut, t)[0], 'Today we bring an idea all the way.');
  t = C.setCueText(track, cue, 'Today we really take one idea all of the way.');
  assert.equal(
    texts(cut, t)[0],
    'Today we really take one idea all of the way.',
  );
  assert.ok(
    t.words[A].some((w) => w[0] === 'uh'),
    'the cut word kept, for undoing the cut',
  );
  t = C.splitCue(track, cue, 2);
  assert.equal(texts(cut, t)[0], 'Today we');
  t = C.mergeCue(track, cue);
  assert.equal(texts(cut, t).length, 1);
  t = C.removeCue(track, cue);
  assert.deepEqual(t.words[A].filter((w) => w[0] === 'uh').length, 1);
});

test('an agent cutting a filler word from each of three captions in one reply', () => {
  const { e, track } = voice(
    'So um welcome to Framer. Today we uh take an idea all the way to a launched site. And um it is faster than you think.',
  );
  const cues = C.cuesOf(e, track);
  const ops = [];
  for (const c of cues)
    c.words.forEach(
      (w, k) =>
        /^(um|uh)$/.test(w.text) &&
        ops.push({ op: 'caption', caption: c.id, cut_words: [k + 1, k + 1] }),
    );
  assert.equal(ops.length, 3);
  const out = applyOps(e, ops, { track });
  assert.deepEqual(
    out.results.map((r) => r.ok),
    [true, true, true],
    JSON.stringify(out.results),
  );
  assert.deepEqual(texts(out.edit, track), [
    'So welcome to Framer.',
    'Today we take an idea all the way to a launched site.',
    'And it is faster than you think.',
  ]);
});

test('an agent fixing two captions in one reply: the second still finds its caption', () => {
  const { e, track } = voice(
    'Welcome to Framer. Today we take an idea all the way to a launched site, with skills doing the setup and Claude Code doing the heavy lifting while we watch.',
  );
  const cues = C.cuesOf(e, track);
  const last = cues.at(-1);
  const out = applyOps(
    e,
    [
      {
        op: 'caption',
        caption: cues[0].id,
        text: 'Welcome, everyone, to Framer.',
      },
      {
        op: 'caption',
        caption: last.id,
        text: C.cueText(last).replace('watch.', 'wait.'),
      },
    ],
    { track: track },
  );
  assert.deepEqual(
    out.results.map((r) => r.ok),
    [true, true],
    JSON.stringify(out.results),
  );
  const after = texts(out.edit, out.track);
  assert.equal(after[0], 'Welcome, everyone, to Framer.');
  assert.match(after.at(-1), /while we wait\.$/);
});

test('a merged caption stays merged when its words are fixed', () => {
  const { e, track } = voice(
    'Welcome to Framer. Today we take an idea all the way to a launched site, with skills doing the setup and Claude Code doing the heavy lifting.',
  );
  const cues = C.cuesOf(e, track);
  const merged = C.mergeCue(track, cues[0]);
  const one = C.cuesOf(e, merged)[0];
  assert.equal(C.cueText(one), `${C.cueText(cues[0])} ${C.cueText(cues[1])}`);
  const fixed = C.setCueText(merged, one, C.cueText(one) + ' Really.');
  assert.equal(texts(e, fixed)[0], `${C.cueText(one)} Really.`);
});

test('a caption moved past its sound’s end keeps its words', () => {
  let [e] = E.addItems(E.newEdit(), [
    { kind: 'audio', asset: A, len: 2.5, name: 'VO' },
  ]);
  const track = C.normTrack({
    v: 1,
    words: {
      [A]: [
        ['Thanks', 1, 1.4],
        ['for', 1.45, 1.6],
        ['watching.', 1.65, 2.2],
      ],
    },
  });
  e = { ...e, cap: { on: true, file: C.keepTrack(track) } };
  const [cue] = C.cuesOf(e, track);
  assert.deepEqual(texts(e, C.nudgeCue(track, cue, e.clips[0], 0.8)), [
    'Thanks for watching.',
  ]);
  const tight = { ...e, clips: [{ ...e.clips[0], in: 0.95, dur: 1.4 }] };
  const [c2] = C.cuesOf(tight, track);
  assert.deepEqual(texts(tight, C.nudgeCue(track, c2, tight.clips[0], -0.5)), [
    'Thanks for watching.',
  ]);
});

test('a Start typed after its End never starts it after it ends, nor out of order', () => {
  const { e, track } = voice(
    'Welcome to Framer. Today we take an idea all the way to a launched site, with skills doing the setup.',
    15.5,
  );
  const cues = C.cuesOf(e, track);
  const t = C.retimeCue(track, cues[1], E.clipOf(e, cues[1].clip), { at: 20 });
  const after = C.cuesOf(e, t);
  assert.ok(
    after.every((c) => c.end > c.at),
    JSON.stringify(after.map((c) => [c.at, c.end])),
  );
  for (let k = 1; k < after.length; k++)
    assert.ok(after[k].at >= after[k - 1].at);
  const t2 = C.retimeCue(track, cues[0], E.clipOf(e, cues[0].clip), {
    end: 0.1,
  });
  assert.ok(C.cuesOf(e, t2)[0].end > C.cuesOf(e, t2)[0].at);
});
