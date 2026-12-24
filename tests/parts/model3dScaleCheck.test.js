import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import {
  applyOps,
  changeFacts,
  ensureIds,
} from '../../src/backend/model3d/scene.js';
import { skeletonOf } from '../../src/backend/model3d/pose.js';
import { model3dRules } from '../../server/model3dChat.js';

function person() {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const box = (name, size, at) => {
    const x = new Mesh(new BoxGeometry(...size, 2, 6, 2), m);
    x.name = name;
    x.position.set(...at);
    g.add(x);
  };
  box('Head', [0.2, 0.24, 0.22], [0, 1.68, 0]);
  box('Torso', [0.36, 0.62, 0.22], [0, 1.24, 0]);
  for (const s of [1, -1]) {
    box(
      s > 0 ? 'Left leg' : 'Right leg',
      [0.13, 0.82, 0.14],
      [0.1 * s, 0.5, 0],
    );
    box(
      s > 0 ? 'Left foot' : 'Right foot',
      [0.1, 0.07, 0.24],
      [0.11 * s, 0.035, 0.05],
    );
    box(
      s > 0 ? 'Left arm' : 'Right arm',
      [0.08, 0.5, 0.08],
      [0.27 * s, 1.2, 0],
    );
    box(
      s > 0 ? 'Left hand' : 'Right hand',
      [0.06, 0.15, 0.09],
      [j[s > 0 ? 'leftWrist' : 'rightWrist'][0] + 0.01 * s, 0.83, 0],
    );
  }
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  const step = applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5', joints: j }]);
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  return { root, sk: skeletonOf(root) };
}
function held(root, sk, role, name, size) {
  const piece = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial());
  piece.name = name;
  sk.roles[role].add(piece);
  ensureIds(root);
  root.updateMatrixWorld(true);
  const fact = changeFacts(root, [piece.userData.fid])[0];
  piece.removeFromParent();
  return fact;
}

test('a sword longer than the hero is too big, with the scale that brings it to a sword’s size', () => {
  const { root, sk } = person();
  const fact = held(root, sk, 'rightHand', 'Sword', [0.04, 1.5, 0.04]);
  assert.match(
    fact,
    /; it's 1\.5 long, 8\d% of the character's height \(1\.8\d*\): too big for what it is \(a sword is about 0\.45 to 0\.6 of its wielder’s height, an axe or a mace 0\.35 to 0\.5, a dagger about 0\.2\), so it reads as a giant's: scale it by about 0\.6\d about its grip/,
  );
  assert.doesNotMatch(
    held(root, sk, 'rightHand', 'Sword', [0.04, 0.95, 0.04]),
    /too (big|small)/,
  );
  assert.doesNotMatch(
    held(root, sk, 'rightHand', 'Greatsword', [0.05, 1.5, 0.05]),
    /too (big|small)/,
  );
  assert.doesNotMatch(
    held(root, sk, 'leftHand', 'Oak staff', [0.05, 1.75, 0.05]),
    /too (big|small)/,
  );
  assert.match(
    held(root, sk, 'leftHand', 'Oak staff', [0.05, 3.2, 0.05]),
    /too big for what it is \(a staff or a spear is about 0\.8 to 1\.2 of its wielder’s height\)/,
  );
});

test('a sword shrunk to a toy is too small, and says how much bigger', () => {
  const { root, sk } = person();
  assert.match(
    held(root, sk, 'rightHand', 'Sword', [0.01, 0.1, 0.01]),
    /; it's 0\.1 long, 6% of the character's height .*too small for what it is .* so it reads as a toy: scale it by about 9\.\d+ about its grip/,
  );
});

test('a helmet three heads wide is too big for the head, one a little wider than it fits', () => {
  const { root, sk } = person();
  assert.match(
    held(root, sk, 'head', 'Helmet', [0.7, 0.7, 0.7]),
    /; it's 3\.18\u00d7 the head's width: too big for the head \(a helmet, a hood or a crown sits close, about 1\.1 to 1\.4 of the head\u2019s width\), so scale it by about 0\.39 about where it sits$/,
  );
  assert.match(
    held(root, sk, 'head', 'Gold helmet', [0.66, 0.24, 0.66]),
    /too big for the head/,
  );
  assert.doesNotMatch(
    held(root, sk, 'head', 'Straw hat', [0.45, 0.12, 0.45]),
    /too (big|small)/,
  );
  assert.match(
    held(root, sk, 'head', 'Wizard hat', [0.7, 0.4, 0.7]),
    /too big for the head \(a hat with a brim is up to about 2\.4/,
  );
  assert.doesNotMatch(
    held(root, sk, 'head', 'Helmet', [0.27, 0.3, 0.28]),
    /too (big|small)/,
  );
  assert.match(
    held(root, sk, 'head', 'Crown', [0.08, 0.05, 0.08]),
    /too small for the head/,
  );
});

test('a helmet sized right but sat over the eyes says to lift it to the brows; one perched on top, to lower it', () => {
  const { root, sk } = person();
  const head = sk.roles.head;
  assert.match(
    held(root, sk, 'head', 'Gold helmet', [0.26, 0.2, 0.26]),
    /so its rim comes down over the face \(a helmet's or a hat's rim sits at the brows, about 60 to 70% up the head\): lift it by about 0\.\d+/,
  );
  assert.ok(head);
  assert.doesNotMatch(
    held(root, sk, 'head', 'Gold mask', [0.26, 0.2, 0.26]),
    /rim comes down/,
  );
});

test('a piece worn taller than the whole character is out of scale with it', () => {
  const { root, sk } = person();
  assert.match(
    held(root, sk, 'chest', 'Banner pole', [0.05, 2.4, 0.05]),
    /taller than the character \(1\d\d% of its height\): too big for it/,
  );
  assert.doesNotMatch(
    held(root, sk, 'chest', 'Breastplate', [0.4, 0.45, 0.3]),
    /too big/,
  );
});

test('without a whole person to measure (no head or feet), nothing is said about scale', () => {
  const { root, sk } = person();
  root.traverse(
    (o) => /Head|foot/.test(o.name) && o.isMesh && (o.visible = false),
  );
  assert.doesNotMatch(
    held(root, sk, 'rightHand', 'Sword', [0.04, 3, 0.04]),
    /too big/,
  );
});

test('the agent is told the check says when gear is out of scale', () => {
  assert.match(
    model3dRules(),
    /The check says when what's held or worn is out of scale with the character/,
  );
});
