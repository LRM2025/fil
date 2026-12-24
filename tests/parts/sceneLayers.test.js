import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { newEdit, clipOf, frameOf } from '../../src/backend/video/edit.js';
import {
  keysOf,
  layersFrom,
  namePictures,
  textChange,
  withLayers,
} from '../../src/backend/video/sceneLayers.js';
import {
  cleanCustom,
  customize,
  hiddenCss,
  sceneHash,
} from '../../src/backend/video/scene.js';
import { mediaOf } from '../../src/backend/video/edit.js';
import { poseAt } from '../../src/backend/video/frame.js';

const F = frameOf('16:9');
const T = (raw, more = {}) => ({
  text: raw,
  raw,
  font: 'Inter',
  size: 40,
  weight: 500,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  lh: 1.2,
  align: 'left',
  w: 200,
  dx: 0,
  dy: 0,
  ...more,
});
const frames = Array.from({ length: 30 }, (_, i) => {
  const t = i / 30,
    q = Math.min(1, t / 0.5);
  return {
    t,
    looks: [
      {
        path: '0',
        order: 0,
        x: 960,
        y: 540,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        box: {
          w: 400,
          h: 200,
          fill: '#1c2240',
          stroke: '#2a3566',
          sw: 2,
          rad: 18,
          shadow: { x: 0, y: 30, b: 60, c: '#000000', o: 50 },
        },
      },
      {
        path: '0.0',
        order: 1,
        x: 960,
        y: 560 - 20 * q,
        s: 1,
        rot: 0,
        op: q,
        blur: 18 * (1 - q),
        text: T('Creative'),
      },
      { path: '1', order: 2, keep: 'canvas' },
      {
        path: '2.0',
        order: 3,
        x: 0,
        y: 0,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        kind: 'line',
        pts: [
          [100, 100],
          [300, 100],
          [500, 140],
        ],
        stroke: '#3b4a8f',
        sw: 2,
        drawn: Math.min(1, t / 0.6),
      },
      {
        path: '3',
        order: 4,
        x: 400,
        y: 300,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        kind: 'image',
        asset: 'a1b2c3d4-0000-4000-8000-000000000001',
        w: 320,
        h: 180,
        iw: 1600,
        ih: 1000,
        fit: 'cover',
        rad: 12,
      },
      ...(i >= 15
        ? [
            {
              path: '4',
              order: 5,
              x: 960,
              y: 900,
              s: 1,
              rot: 0,
              op: 1,
              blur: 0,
              text: T(
                String(Math.round(7000 * Math.min(1, (t - 0.5) / 0.3))).replace(
                  /\B(?=(\d{3})+(?!\d))/g,
                  ',',
                ),
                { align: 'center' },
              ),
            },
          ]
        : []),
    ],
  };
});

test('keyframes are kept only where the motion bends', () => {
  const ts = [0, 1, 2, 3, 4];
  assert.equal(keysOf(ts, [5, 5, 5.2, 5, 5], 0.5), 5.1);
  assert.deepEqual(keysOf(ts, [0, 1, 2, 3, 4], 0.01), [
    [0, 0, 'linear'],
    [4, 4, 'linear'],
  ]);
  assert.deepEqual(keysOf(ts, [0, 2, 4, 4, 4], 0.01), [
    [0, 0, 'linear'],
    [2, 4, 'linear'],
    [4, 4, 'linear'],
  ]);
  assert.equal(textChange(['a', 'a']), 'same');
  assert.equal(textChange(['', 'Bu', 'Build']), 'type');
  assert.equal(
    textChange(['0', '3,500', '7,000+'].map((x) => x.replace('+', ''))),
    'count',
  );
  assert.equal(textChange(['Make', 'Manage']), null);
});

test('a scene’s words, box, line and picture become layers; what can’t be split stays', () => {
  const got = layersFrom(frames, { F });
  const kinds = got.layers.map(
    (l) => `${l.kind}:${l.clip.shape || l.clip.name}`,
  );
  assert.deepEqual(kinds, [
    'shape:rect',
    'text:Creative',
    'shape:pen',
    'image:Picture',
    'text:7,000',
  ]);
  assert.equal(got.kept, 1);
  const box = got.layers[0].clip;
  assert.equal(box.w, 398);
  assert.equal(box.fx[0].t, 'drop_shadow');
  assert.equal(box.rad, 17);
  const word = got.layers[1].clip;
  assert.equal(word.pos, 'l');
  assert.equal(word.shadow, false);
  assert.equal(word.keys, undefined);
  assert.deepEqual(word.anims, [
    { k: 'in', type: 'rise', dur: 0.5, ease: 'linear', amt: 0.37 },
    { k: 'in', type: 'blur', dur: 0.5, ease: 'linear', amt: 0.5, fade: false },
  ]);
  assert.equal(word.opacity, 1);
  assert.equal(got.layers[2].clip.anims[0].type, 'draw');
  const pic = got.layers[3].clip;
  assert.equal(pic.fit, 'contain');
  assert.ok(
    pic.crop && pic.crop[0] === 0 && pic.crop[1] > 0,
    'a 16:10 picture in a 16:9 box loses its top and bottom',
  );
  assert.equal(pic.mask, 'round');
  const n = got.layers[4];
  assert.equal(n.clip.anims[0].type, 'count');
  assert.ok(Math.abs(n.from - 0.5) < 1e-6);
  assert.deepEqual(got.hide, ['b:0', 't:0.0', 'v:2.0', 'v:3', 't:4']);
});

test('opened in an edit: lanes above the scene, the scene told what not to draw, all grouped', () => {
  let edit = newEdit();
  const scene = {
    id: 'sc1',
    track: 'v1',
    kind: 'video',
    at: 2,
    dur: 1,
    asset: 'f1',
    html: { t: { headline: 'Hi' } },
    name: 'Intro scene',
    anIn: 'fade',
    anInDur: 0.3,
    x: 40,
  };
  edit = { ...edit, clips: [scene] };
  const got = layersFrom(frames, { F });
  const { edit: e, ids, group } = withLayers(edit, 'sc1', got);
  assert.equal(ids.length, 5);
  const sc = clipOf(e, 'sc1');
  assert.deepEqual(sc.html.h, got.hide);
  assert.equal(sc.html.t.headline, 'Hi');
  assert.equal(sc.anIn, undefined);
  assert.equal(sc.x, undefined);
  const g = clipOf(e, group);
  assert.equal(g.kind, 'group');
  assert.equal(g.anIn, 'fade');
  assert.equal(g.x, 40);
  assert.match(g.name, /Intro scene/);
  for (const id of [...ids, 'sc1']) assert.equal(clipOf(e, id).grp, group);
  const ix = (id) => e.tracks.findIndex((t) => t.id === clipOf(e, id).track);
  assert.ok(ids.every((id) => ix(id) < ix('sc1')));
  assert.ok(ix(ids[0]) > ix(ids.at(-1)));
  assert.equal(clipOf(e, ids[4]).at, 2.5);
  const w = clipOf(e, ids[1]);
  assert.equal(poseAt(w, w.at, F).op, 0);
  assert.ok(Math.abs(poseAt(w, w.at + 0.25, F).y - 10) < 0.5, 'half way up');
  assert.ok(poseAt(w, w.at + 0.6, F).op > 0.99);
  assert.notEqual(mediaOf(sc), mediaOf(scene));
});

test('a scene draws without what was opened as layers', () => {
  assert.deepEqual(
    cleanCustom({ h: ['v:0.1', 'b:2', 'x:1', 'v:../1', 't:3'] }).h,
    ['v:0.1', 'b:2', 't:3'],
  );
  assert.equal(
    hiddenCss(['v:0.1']),
    'body>:nth-child(1)>:nth-child(2){visibility:hidden!important}',
  );
  assert.notEqual(sceneHash({ h: ['v:0'] }), sceneHash({}));
  const html = customize(
    '<!doctype html><html><head></head><body><div><p>a</p><p>b</p></div></body></html>',
    { h: ['v:0.1', 'b:0'] },
    new DOMParser(),
  );
  assert.match(html, /data-fil-hide/);
  assert.match(
    html,
    /body>:nth-child\(1\)>:nth-child\(2\)\{visibility:hidden!important\}/,
  );
  assert.equal(
    namePictures(
      '<img class="x" src="facet:asset/a1b2c3d4-0000-4000-8000-000000000001">',
    ),
    '<img class="x" data-fil-asset="a1b2c3d4-0000-4000-8000-000000000001" src="facet:asset/a1b2c3d4-0000-4000-8000-000000000001">',
  );
});
