import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { bodySurface } from '../../src/backend/model3d/bind.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function dressed({ arms = false } = {}) {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const add = (name, geo, at, fid) => {
    const x = new Mesh(geo, m);
    x.name = name;
    x.userData.fid = fid;
    x.position.set(...at);
    g.add(x);
  };
  add('Head', new SphereGeometry(0.11, 16, 12), j.head, 'p6');
  add('Torso', new CapsuleGeometry(0.16, 0.5, 6, 24), [0, 1.24, 0], 'p7');
  add('Legs', new CapsuleGeometry(0.12, 0.7, 4, 16), [0, 0.5, 0], 'p8');
  if (arms)
    for (const [x, id] of [
      [0.19, 'p9'],
      [-0.19, 'p10'],
    ])
      add(
        x > 0 ? 'Left arm' : 'Right arm',
        new CapsuleGeometry(0.05, 0.4, 4, 16),
        [x, 1.25, 0],
        id,
      );
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const plate = new Mesh(new CylinderGeometry(0.13, 0.13, 0.4, 32, 6, true), m);
  plate.name = 'Chest plate';
  plate.userData.fid = 'p20';
  plate.position.set(0, 1.3, 0);
  root.add(plate);
  root.updateMatrixWorld(true);
  return { root, plate: () => root.getObjectByName('Chest plate') };
}
function outside(root, mesh) {
  const body = bodySurface(root, mesh);
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const pos = mesh.geometry.attributes.position;
  const out = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3()
      .fromBufferAttribute(pos, i)
      .applyMatrix4(mesh.matrixWorld);
    body.bvh.closestPointToPoint(p, hit);
    const c = new Vector3(0, p.y, 0);
    out.push(p.clone().sub(c).length() - hit.point.clone().sub(c).length());
  }
  return out;
}

test('a plate that cuts into the chest is pushed out to a centimetre from it, and undo puts it back', () => {
  const { root, plate } = dressed();
  const before = outside(root, plate());
  assert.ok(
    Math.min(...before) < -0.02,
    `it cuts in ${Math.min(...before).toFixed(3)}`,
  );
  const step = applyOps({ root }, [{ t: 'fitBody', id: 'p20' }]);
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  assert.match(
    step.facts.join(' '),
    /Chest plate fitted to the body: [\d,]+ of its [\d,]+ points pushed out to 1[01] mm from it/,
  );
  const after = outside(root, plate());
  assert.ok(
    Math.min(...after) > 0.005,
    `nearest ${Math.min(...after).toFixed(4)} m outside`,
  );
  step.undo();
  assert.ok(
    Math.abs(Math.min(...outside(root, plate())) - Math.min(...before)) < 1e-6,
  );
  step.redo();
  assert.ok(Math.min(...outside(root, plate())) > 0.005);
});

test('on a body of parts, a plate under arms that go into the torso stays out of the torso', () => {
  const { root, plate } = dressed({ arms: true });
  applyOps({ root }, [{ t: 'fitBody', id: 'p20' }]);
  const mesh = plate();
  const pos = mesh.geometry.attributes.position;
  let inTorso = 0;
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3()
      .fromBufferAttribute(pos, i)
      .applyMatrix4(mesh.matrixWorld);
    if (p.y > 1.0 && p.y < 1.48 && Math.hypot(p.x, p.z) < 0.155) inTorso++;
  }
  assert.equal(
    inTorso,
    0,
    `${inTorso} of its ${pos.count} points inside the torso`,
  );
});

test('a piece clear of the body is left as it is; one already bending is refused; the agent can ask', () => {
  const { root, plate } = dressed();
  plate().position.set(0.8, 1.3, 0);
  root.updateMatrixWorld(true);
  const step = applyOps({ root }, [{ t: 'fitBody', id: 'p20' }]);
  assert.match(step.facts.join(' '), /doesn't cut into the body anywhere/);
  assert.equal(applyOps({ root }, [{ t: 'fitBody', id: 'p7' }]).count, 0);
  assert.deepEqual(
    cleanAgentOps(
      [{ op: 'fit_to_body', part: 'p20', offset: 0.2 }],
      new Set(['p20']),
    ).ops,
    [{ t: 'fitBody', id: 'p20', offset: 0.05 }],
  );
  assert.match(
    model3dRules(),
    /\{"op":"fit_to_body","part":"p9","offset":0\.01\}/,
  );
});
