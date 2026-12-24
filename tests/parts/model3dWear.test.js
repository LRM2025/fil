import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Box3,
  BoxGeometry,
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import { applyOps, bodyPartsOf } from '../../src/backend/model3d/scene.js';
import {
  slotBox,
  wearFit,
  wornIn,
  WEAR_SLOTS,
} from '../../src/backend/model3d/wear.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function person({ wrapped = false } = {}) {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const add = (name, geo, at) => {
    const x = new Mesh(geo, m);
    x.name = name;
    x.userData.fid = 'p' + (g.children.length + 10);
    x.position.set(...at);
    if (!wrapped) return void g.add(x);
    const w = new Group();
    w.name = name;
    w.add(x);
    g.add(w);
  };
  add('Head', new SphereGeometry(0.11, 16, 12), j.head);
  add('Neck', new CapsuleGeometry(0.05, 0.08, 4, 12), [
    0,
    (j.head[1] + 1.55) / 2 - 0.04,
    0,
  ]);
  add('Torso', new CapsuleGeometry(0.16, 0.5, 4, 12), [0, 1.24, 0]);
  for (const s of ['left', 'right']) {
    add(s + ' leg', new CapsuleGeometry(0.07, 0.75, 4, 12), [
      j[s + 'Knee'][0],
      0.5,
      0,
    ]);
    add(s + ' foot', new BoxGeometry(0.09, 0.07, 0.22), [
      j[s + 'Ankle'][0],
      0.035,
      0.05,
    ]);
    add(s + ' arm', new CapsuleGeometry(0.045, 0.55, 4, 12), [
      j[s + 'Elbow'][0],
      1.2,
      0,
    ]);
    add(s + ' hand', new SphereGeometry(0.045, 12, 8), j[s + 'Wrist']);
  }
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  return { root, body: bodyPartsOf(root) };
}
const piece = (w, h, d) => {
  const g = new Group();
  const b = new Mesh(new BoxGeometry(d, h, w), new MeshStandardMaterial());
  b.position.y = h / 2;
  g.add(b);
  return g;
};
const worldBox = (root, obj, fit) => {
  const g = new Group();
  g.position.copy(fit.position);
  g.quaternion.copy(fit.quaternion);
  g.scale.copy(fit.scale);
  g.add(obj);
  root.add(g);
  root.updateMatrixWorld(true);
  const b = new Box3().setFromObject(obj);
  g.removeFromParent();
  return b;
};

test('hair is sized to the head and sits over it; armour on the chest, boots on the floor', () => {
  const { root, body } = person();
  for (const k of ['head', 'chest', 'hips', 'leftHand', 'rightFoot'])
    assert.ok(body[k], `no ${k}`);
  const head = slotBox(body, 'head');
  const hair = piece(0.5, 0.4, 0.45);
  const fit = wearFit(root, hair, {
    slot: 'head',
    body,
    faces: [0, 1],
    name: 'White bob',
  });
  assert.equal(fit.bone, 'head');
  assert.equal(fit.bend, false);
  const hb = worldBox(root, hair, fit);
  const want = (head.max.x - head.min.x) * 1.12;
  assert.ok(
    Math.abs(hb.max.x - hb.min.x - want) < 0.01,
    `hair ${(hb.max.x - hb.min.x).toFixed(3)} wide, the head ×1.12 ${want.toFixed(3)}`,
  );
  assert.ok(
    hb.max.y > head.max.y && hb.max.y < head.max.y + 0.03,
    'its top just over the head',
  );
  assert.match(fit.fact, /White bob on the head, sized to it/);
  assert.ok(
    new Vector3(1, 0, 0)
      .applyQuaternion(fit.quaternion)
      .distanceTo(new Vector3(0, 0, 1)) < 1e-6,
  );
  const chest = slotBox(body, 'chest');
  assert.ok(
    body.torso && body.torso.max[1] < body.chest.max[1],
    'the torso stops below the neck',
  );
  assert.deepEqual(chest.max.toArray(), body.torso.max);
  const armour = piece(0.6, 0.5, 0.4);
  const ab = worldBox(
    root,
    armour,
    wearFit(root, armour, { slot: 'chest', body, faces: [0, 1] }),
  );
  assert.ok(
    Math.abs(ab.max.x - ab.min.x - 0.32 * 1.12) < 0.01,
    `armour ${(ab.max.x - ab.min.x).toFixed(3)} wide`,
  );
  assert.ok(
    Math.abs(ab.max.y - chest.max.y) < 0.02,
    'its top at the shoulders',
  );
  assert.ok(Math.abs((ab.min.x + ab.max.x) / 2) < 0.01);
  const boots = piece(0.4, 0.3, 0.3);
  const bb = worldBox(
    root,
    boots,
    wearFit(root, boots, { slot: 'feet', body, faces: [0, 1] }),
  );
  assert.ok(
    Math.abs(bb.min.y - slotBox(body, 'feet').min.y) < 1e-3,
    'boots stand where the feet do',
  );
  const neck = slotBox(body, 'neck');
  assert.ok(
    neck.max.y > neck.min.y &&
      neck.min.y < head.min.y &&
      neck.max.y > chest.max.y - 0.2,
  );
});

test('a helmet with a crest covers the head: its dome just over it, not its crest', () => {
  const { root, body } = person();
  const head = slotBox(body, 'head');
  const helmet = new Group();
  const m = new MeshStandardMaterial();
  const dome = new Mesh(
    new SphereGeometry(0.25, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    m,
  );
  const crest = new Mesh(new BoxGeometry(0.3, 0.08, 0.03), m);
  crest.position.y = 0.29;
  helmet.add(dome, crest);
  const fit = wearFit(root, helmet, {
    slot: 'head',
    body,
    faces: [0, 1],
    name: 'Helmet',
  });
  const g = new Group();
  g.position.copy(fit.position);
  g.quaternion.copy(fit.quaternion);
  g.scale.copy(fit.scale);
  g.add(helmet);
  root.add(g);
  root.updateMatrixWorld(true);
  const top = new Vector3(0, 0.25, 0).applyMatrix4(dome.matrixWorld).y;
  const gap = top - head.max.y;
  assert.ok(
    gap > 0 && gap < 0.02,
    `the dome ${(gap * 100).toFixed(1)} cm over the head`,
  );
});

test('armour with pauldrons is sized to the torso by its middle, the pauldrons wider over the shoulders', () => {
  const { root, body } = person();
  const armour = new Group();
  const m = new MeshStandardMaterial();
  const plate = new Mesh(new BoxGeometry(0.2, 0.5, 0.4), m);
  plate.position.y = 0.25;
  const pads = new Mesh(new BoxGeometry(0.22, 0.1, 0.7), m);
  pads.position.y = 0.5;
  armour.add(plate, pads);
  const fit = wearFit(root, armour, { slot: 'chest', body, faces: [0, 1] });
  const want = 0.32 * 1.12;
  assert.ok(
    Math.abs(0.4 * fit.scale.x - want) < 0.005,
    `the plate ${(0.4 * fit.scale.x).toFixed(3)} across, the torso ×1.12 ${want.toFixed(3)}`,
  );
});

test('a worn piece that bends with the body goes under the character, whatever group its head is in', () => {
  const { root, body } = person({ wrapped: true });
  const hero = root.getObjectByName('Hero');
  const armour = piece(0.6, 0.5, 0.25);
  armour.userData.fid = 'p70';
  armour.name = 'Armour';
  const fit = wearFit(root, armour, { slot: 'chest', body, faces: [0, 1] });
  armour.position.copy(fit.position);
  armour.quaternion.copy(fit.quaternion);
  armour.scale.copy(fit.scale);
  root.add(armour);
  root.updateMatrixWorld(true);
  const step = applyOps({ root }, [
    { t: 'fitBody', id: 'p70' },
    { t: 'bind', id: 'p70' },
  ]);
  assert.equal(step.count, 2, JSON.stringify(step.skipped));
  assert.equal(root.getObjectByName('Armour').parent, hero);
});

test('a slot holds one piece: what’s worn there is found to swap, and slots the body lacks are refused', () => {
  const { root, body } = person();
  const a = new Group();
  a.userData = { fid: 'p90', worn: { slot: 'head' } };
  const b = new Group();
  b.userData = { fid: 'p91', worn: { slot: 'chest' } };
  root.add(a, b);
  assert.deepEqual(wornIn(root, 'head'), ['p90']);
  assert.deepEqual(wornIn(root, 'feet'), []);
  assert.throws(
    () => wearFit(root, piece(1, 1, 1), { slot: 'tail', body }),
    /go on the head, neck, chest, waist, hands, feet/,
  );
  assert.throws(
    () => wearFit(root, piece(1, 1, 1), { slot: 'head', body: {} }),
    /no head to measure/,
  );
  assert.deepEqual(Object.keys(WEAR_SLOTS), [
    'head',
    'neck',
    'chest',
    'waist',
    'hands',
    'feet',
  ]);
});

test('the agent wears a library model in a slot, and is told a slot swaps', () => {
  const out = cleanAgentOps(
    [
      {
        op: 'wear',
        model: 'Long hair',
        slot: 'head',
        fit: 3,
        front: '+z',
        name: 'Long hair',
      },
    ],
    new Set(),
  );
  assert.deepEqual(out.ops, [
    {
      t: 'wear',
      model: 'Long hair',
      slot: 'head',
      fit: 1.6,
      front: '+z',
      name: 'Long hair',
    },
  ]);
  assert.deepEqual(
    cleanAgentOps([{ op: 'wear', model: 'Hat', slot: 'tail' }], new Set()).ops,
    [],
  );
  const rules = model3dRules();
  assert.match(
    rules,
    /\{"op":"wear","model":"<a model in library3d>","slot":"head\|neck\|chest\|waist\|hands\|feet"/,
  );
  assert.match(rules, /wearing another in it swaps it/);
});
