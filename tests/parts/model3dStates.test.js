import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyOps, byId, summarize } from '../../src/backend/model3d/scene.js';
import {
  easeAt,
  eventWords,
  normalAction,
  normalEvent,
} from '../../src/backend/model3d/states.js';
import { createPlayer, showState } from '../../src/backend/model3d/interact.js';
import { exportGlb } from '../../src/backend/model3d/exports.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((r) => ((this.result = r), this.onloadend?.()));
  }
  readAsDataURL(b) {
    b.arrayBuffer().then(
      (r) => (
        (this.result = `data:${b.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`),
        this.onloadend?.()
      ),
    );
  }
};

const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
const deg = (r) => (r * 180) / Math.PI;
function scene() {
  const root = new Scene();
  const ctx = { root, models: new Map(), anims: [] };
  const button = applyOps(ctx, [
    {
      t: 'add',
      shape: 'box',
      p: [0, 0.5, 0],
      color: '#3366ff',
      name: 'Button',
    },
  ]).ids[0];
  const lid = applyOps(ctx, [
    {
      t: 'add',
      shape: 'box',
      params: { height: 0.1 },
      p: [2, 1, 0],
      name: 'Lid',
    },
  ]).ids[0];
  return { root, ctx, button, lid };
}
const run = (p, n, dt = 0.02) => {
  for (let i = 0; i < n; i++) p.tick(dt);
};

test('eases start at 0 and settle at 1; overshoot and spring go past it on the way', () => {
  for (const e of ['linear', 'ease', 'in', 'out', 'back', 'spring']) {
    assert.ok(near(easeAt(e, 0), 0), e);
    assert.ok(near(easeAt(e, 1), 1), e);
  }
  assert.ok(easeAt('back', 0.7) > 1);
  assert.ok(
    Array.from({ length: 50 }, (_, i) => easeAt('spring', i / 50)).some(
      (v) => v > 1,
    ),
  );
  assert.ok(easeAt('in', 0.5) < 0.5 && easeAt('out', 0.5) > 0.5);
});

test('interactions are checked: pointer ones need a part, follow needs no actions, numbers are kept in range', () => {
  assert.equal(
    normalEvent({ on: 'hover', actions: [{ do: 'state', state: 's1' }] }, 'e1'),
    null,
  );
  assert.equal(
    normalEvent({ on: 'wink', part: 'p1', actions: [{ do: 'reset' }] }, 'e1'),
    null,
  );
  assert.equal(
    normalEvent({ on: 'click', part: 'p1', actions: [] }, 'e1'),
    null,
  );
  assert.deepEqual(
    normalEvent(
      { on: 'follow', part: 'p1', amount: 400, actions: [{ do: 'reset' }] },
      'e2',
    ),
    { id: 'e2', part: 'p1', on: 'follow', amount: 90, actions: [] },
  );
  assert.deepEqual(
    normalEvent(
      {
        on: 'key',
        actions: [
          {
            do: 'state',
            part: 'p1',
            state: 's1',
            duration: 99,
            ease: 'wobble',
          },
        ],
      },
      'e3',
    ),
    {
      id: 'e3',
      on: 'key',
      key: 'Space',
      actions: [
        {
          do: 'state',
          part: 'p1',
          state: 's1',
          duration: 10,
          delay: 0,
          ease: 'ease',
          repeat: 'once',
        },
      ],
    },
  );
  assert.equal(normalAction({ do: 'link', url: 'javascript:alert(1)' }), null);
  assert.deepEqual(normalAction({ do: 'link', url: 'https://fil.test' }), {
    do: 'link',
    url: 'https://fil.test',
  });
});

test('a state keeps where a part goes from Base, relative or outright, and says it in words; undo takes it back', () => {
  const { root, ctx, button } = scene();
  const s = applyOps(ctx, [
    {
      t: 'stateAdd',
      id: button,
      name: 'Raised',
      values: {
        move: [0, 0.2, 0],
        grow: 1.1,
        turn: [0, 30, 0],
        color: '#ff0000',
      },
    },
  ]);
  assert.equal(s.count, 1);
  const st = root.userData.fil.states[button][0];
  assert.equal(st.id, 's1');
  assert.deepEqual(
    st.p.map((v) => Math.round(v * 1000) / 1000),
    [0, 0.7, 0],
  );
  assert.deepEqual(
    st.s.map((v) => Math.round(v * 1000) / 1000),
    [1.1, 1.1, 1.1],
  );
  assert.equal(st.r[1], 30);
  assert.equal(st.color, '#ff0000');
  assert.match(
    s.facts[0],
    /^Button, state Raised \(s1\): up 0\.2, turned 30° about y, 1\.1× the size, colour #ff0000$/,
  );
  assert.equal(byId(root, button).position.y, 0.5);
  const brief = summarize(root).parts.find((p) => p.id === button);
  assert.deepEqual(brief.states, [
    {
      id: 's1',
      name: 'Raised',
      changes: 'up 0.2, turned 30° about y, 1.1× the size, colour #ff0000',
    },
  ]);
  const set = applyOps(ctx, [
    {
      t: 'stateSet',
      id: button,
      state: 'raised',
      values: { color: null, opacity: 0.5 },
    },
  ]);
  assert.equal(set.count, 1);
  assert.equal(root.userData.fil.states[button][0].color, undefined);
  assert.equal(root.userData.fil.states[button][0].opacity, 0.5);
  set.undo();
  assert.equal(root.userData.fil.states[button][0].color, '#ff0000');
  s.undo();
  assert.equal(root.userData.fil?.states?.[button], undefined);
});

test('interactions name states by name or id; a state taken away takes the actions that went to it', () => {
  const { root, ctx, button, lid } = scene();
  applyOps(ctx, [
    { t: 'stateAdd', id: lid, name: 'Open', values: { turn: [-100, 0, 0] } },
    {
      t: 'eventAdd',
      event: {
        on: 'click',
        part: button,
        toggle: true,
        actions: [{ do: 'state', part: lid, state: 'Open' }],
      },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'hover',
        part: button,
        actions: [
          { do: 'state', part: lid, state: 'open' },
          { do: 'clip', name: 'Wave' },
        ],
      },
    },
  ]);
  assert.deepEqual(
    root.userData.fil.events.map((e) => [
      e.id,
      e.on,
      e.actions.map((a) => a.state || a.do),
    ]),
    [
      ['e1', 'click', ['s1']],
      ['e2', 'hover', ['s1', 'clip']],
    ],
  );
  const bad = applyOps(ctx, [
    {
      t: 'eventAdd',
      event: {
        on: 'hover',
        part: button,
        actions: [{ do: 'state', state: 'Nope' }],
      },
    },
  ]);
  assert.equal(bad.count, 0);
  assert.match(bad.skipped[0].why, /Button has no state Nope/);
  const del = applyOps(ctx, [{ t: 'stateDel', id: lid, state: 'Open' }]);
  assert.deepEqual(
    root.userData.fil.events.map((e) => [e.id, e.actions.map((a) => a.do)]),
    [['e2', ['clip']]],
  );
  del.undo();
  assert.equal(root.userData.fil.events.length, 2);
  const words = eventWords(
    root.userData.fil.events[0],
    (id) => byId(root, id).name,
    (p, s) => s,
  );
  assert.equal(
    words,
    'click (again goes back) on Button: Lid to s1, 0.4 s ease',
  );
});

test('the player eases parts to their states on hover, click, press, a key and the start, and puts them back', () => {
  const { root, ctx, button, lid } = scene();
  applyOps(ctx, [
    {
      t: 'stateAdd',
      id: button,
      name: 'Raised',
      values: { move: [0, 0.2, 0], color: '#ff0000' },
    },
    { t: 'stateAdd', id: lid, name: 'Open', values: { turn: [-100, 0, 0] } },
    {
      t: 'eventAdd',
      event: {
        on: 'hover',
        part: button,
        actions: [{ do: 'state', state: 'Raised', duration: 0.4 }],
      },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'click',
        part: button,
        toggle: true,
        actions: [
          {
            do: 'state',
            part: lid,
            state: 'Open',
            duration: 0.5,
            ease: 'spring',
          },
          { do: 'clip', name: 'Wave', loop: true },
        ],
      },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'key',
        key: 'K',
        hold: true,
        actions: [{ do: 'state', part: lid, state: 'Open', duration: 0 }],
      },
    },
  ]);
  const B = byId(root, button);
  const L = byId(root, lid);
  const played = [];
  const p = createPlayer(root, {
    clip: (name, loop) => played.push([name, loop]),
  });
  assert.equal(p.wants(B), true);
  assert.equal(p.wants(L), false);
  p.pointer({ type: 'move', object: B });
  run(p, 5);
  assert.ok(B.position.y > 0.5 && B.position.y < 0.7, 'on its way');
  run(p, 30);
  assert.ok(near(B.position.y, 0.7));
  assert.equal(B.material.color.getHexString(), 'ff0000');
  p.pointer({ type: 'move', object: null });
  run(p, 30);
  assert.ok(near(B.position.y, 0.5));
  assert.equal(B.material.color.getHexString(), '3366ff');
  p.pointer({ type: 'click', object: B });
  run(p, 40);
  assert.ok(near(deg(L.rotation.x), -100, 0.1));
  assert.deepEqual(played, [['Wave', true]]);
  p.pointer({ type: 'click', object: B });
  run(p, 40);
  assert.ok(near(L.rotation.x, 0));
  p.key({ type: 'down', key: 'k' });
  run(p, 2);
  assert.ok(near(deg(L.rotation.x), -100, 0.1));
  p.key({ type: 'up', key: 'k' });
  run(p, 2);
  assert.ok(near(L.rotation.x, 0));
  p.pointer({ type: 'move', object: B });
  run(p, 3);
  p.stop();
  assert.equal(B.position.y, 0.5);
  assert.equal(B.material.color.getHexString(), '3366ff');
});

test('moves of one part in one interaction go one after another: pressed down, then springing back', () => {
  const { root, ctx, button } = scene();
  applyOps(ctx, [
    {
      t: 'stateAdd',
      id: button,
      name: 'Pressed',
      values: { move: [0, -0.1, 0] },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'click',
        part: button,
        actions: [
          { do: 'state', state: 'Pressed', duration: 0.1, ease: 'linear' },
          { do: 'state', state: 'base', duration: 0.2, ease: 'linear' },
        ],
      },
    },
  ]);
  const B = byId(root, button);
  const p = createPlayer(root);
  p.pointer({ type: 'click', object: B });
  run(p, 5);
  assert.ok(near(B.position.y, 0.4, 0.01), `pressed: ${B.position.y}`);
  run(p, 5);
  assert.ok(B.position.y > 0.4 && B.position.y < 0.5, 'on its way back');
  run(p, 10);
  assert.ok(near(B.position.y, 0.5, 0.005), 'back');
});

test('scroll scrubs from Base to the state, the start goes back and forth, follow turns toward the cursor', () => {
  const { root, ctx, button, lid } = scene();
  applyOps(ctx, [
    { t: 'stateAdd', id: lid, name: 'Spun', values: { turn: [0, 180, 0] } },
    { t: 'stateAdd', id: button, name: 'Up', values: { move: [0, 0.1, 0] } },
    {
      t: 'eventAdd',
      event: {
        on: 'scroll',
        actions: [{ do: 'state', part: lid, state: 'Spun', ease: 'linear' }],
      },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'start',
        actions: [
          {
            do: 'state',
            part: button,
            state: 'Up',
            duration: 0.5,
            ease: 'linear',
            repeat: 'yoyo',
          },
        ],
      },
    },
  ]);
  const L = byId(root, lid);
  const B = byId(root, button);
  const p = createPlayer(root);
  assert.equal(p.wheel(750), true);
  p.tick(0.016);
  assert.ok(
    near(Math.abs(deg(L.rotation.y)), 90, 0.5),
    `half scrolled: ${deg(L.rotation.y)}`,
  );
  run(p, 25);
  assert.ok(near(B.position.y, 0.6, 0.01), 'up');
  run(p, 25);
  assert.ok(near(B.position.y, 0.5, 0.01), 'and back');
  p.stop();
  const f = scene();
  applyOps(f.ctx, [
    { t: 'eventAdd', event: { on: 'follow', part: f.button, amount: 30 } },
  ]);
  const fp = createPlayer(f.root);
  fp.pointer({ type: 'move', object: null, x: 1, y: 0 });
  run(fp, 60);
  assert.ok(near(deg(byId(f.root, f.button).rotation.y), 30, 1));
  assert.equal(
    createPlayer(f.root).wheel(100),
    false,
    'no scroll interactions: the wheel zooms',
  );
});

test('a state shown while it is edited, then Base again; states and interactions kept in the GLB', async () => {
  const { root, ctx, button } = scene();
  applyOps(ctx, [
    {
      t: 'stateAdd',
      id: button,
      name: 'Raised',
      values: { move: [0, 0.2, 0] },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'hover',
        part: button,
        actions: [{ do: 'state', state: 'Raised' }],
      },
    },
  ]);
  const back = showState(root, button, 's1');
  assert.ok(near(byId(root, button).position.y, 0.7));
  back();
  assert.equal(byId(root, button).position.y, 0.5);
  const glb = await exportGlb(root);
  const got = await new Promise((ok, no) =>
    new GLTFLoader().parse(glb, '', ok, no),
  );
  assert.equal(got.scene.userData.fil.states[button][0].name, 'Raised');
  assert.equal(got.scene.userData.fil.events[0].on, 'hover');
});

test('the agent’s states and interactions, as the editor takes them', () => {
  const ids = new Set(['p1', 'p2']);
  const { ops } = cleanAgentOps(
    [
      {
        op: 'add_state',
        part: 'p1',
        name: 'Hover',
        move: [0, 0.05, 0],
        grow: 1.08,
        glow: '#ffaa00',
      },
      { op: 'add_state', part: 'p9', name: 'Nope' },
      { op: 'set_state', part: 'p1', state: 'Hover', color: null, opacity: 2 },
      { op: 'delete_state', part: 'p1', state: 'Hover' },
      {
        op: 'add_interaction',
        on: 'hover',
        part: 'p1',
        actions: [
          { do: 'state', state: 'Hover', duration: 0.3, ease: 'spring' },
          { do: 'dance' },
        ],
      },
      {
        op: 'add_interaction',
        on: 'key',
        key: 'Space',
        toggle: true,
        actions: [
          { do: 'state', part: 'p2', state: 'Open' },
          { do: 'link', url: 'ftp://x' },
        ],
      },
      { op: 'add_interaction', on: 'wink', part: 'p1' },
      { op: 'set_interaction', id: 'e1', toggle: true },
      { op: 'delete_interaction', id: 'e2' },
      { op: 'delete_interaction', id: 'x' },
    ],
    ids,
  );
  assert.deepEqual(ops, [
    {
      t: 'stateAdd',
      id: 'p1',
      name: 'Hover',
      values: { move: [0, 0.05, 0], grow: 1.08, glow: '#ffaa00' },
    },
    {
      t: 'stateSet',
      id: 'p1',
      state: 'Hover',
      values: { color: null, opacity: 1 },
    },
    { t: 'stateDel', id: 'p1', state: 'Hover' },
    {
      t: 'eventAdd',
      event: {
        on: 'hover',
        part: 'p1',
        actions: [
          { do: 'state', state: 'Hover', duration: 0.3, ease: 'spring' },
        ],
      },
    },
    {
      t: 'eventAdd',
      event: {
        on: 'key',
        key: 'Space',
        toggle: true,
        actions: [{ do: 'state', part: 'p2', state: 'Open' }, { do: 'link' }],
      },
    },
    { t: 'eventSet', id: 'e1', set: { toggle: true } },
    { t: 'eventDel', id: 'e2' },
  ]);
  const rules = model3dRules();
  for (const w of [
    '"op":"add_state"',
    '"op":"add_interaction"',
    '"op":"set_interaction"',
    'Preview',
  ])
    assert.ok(rules.includes(w), w);
});
