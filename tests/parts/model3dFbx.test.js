import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { encodeFbx, fbxFile } from '../../src/backend/model3d/fbx.js';

const deflate = (b) => deflateSync(b);

function character() {
  const root = new Group();
  root.name = 'Hero';
  const hips = new Bone();
  hips.name = 'Hips';
  hips.position.set(0, 1, 0);
  const spine = new Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.4, 0);
  const head = new Bone();
  head.name = 'Head';
  head.position.set(0, 0.4, 0);
  hips.add(spine);
  spine.add(head);
  const geo = new BoxGeometry(0.4, 1.2, 0.3, 1, 6, 1).translate(0, 1.4, 0);
  const pos = geo.attributes.position;
  const idx = [];
  const w = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const b = y < 1.2 ? 0 : y < 1.6 ? 1 : 2;
    idx.push(b, 0, 0, 0);
    w.push(1, 0, 0, 0);
  }
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute(w, 4));
  const body = new SkinnedMesh(
    geo,
    new MeshStandardMaterial({
      name: 'Cloth',
      color: 0xcc3322,
      roughness: 0.7,
      metalness: 0.1,
    }),
  );
  body.name = 'Body';
  root.add(hips, body);
  root.updateMatrixWorld(true);
  body.bind(new Skeleton([hips, spine, head]));
  const box = new BoxGeometry(0.3, 0.3, 0.3);
  box.clearGroups();
  box.addGroup(0, 18, 0);
  box.addGroup(18, 18, 1);
  const prop = new Mesh(box, [
    new MeshStandardMaterial({ name: 'Wood', color: 0x8a5a2b }),
    new MeshStandardMaterial({
      name: 'Gold',
      color: 0xffcc33,
      metalness: 1,
      transparent: true,
      opacity: 0.5,
    }),
  ]);
  prop.name = 'Chest';
  prop.position.set(1, 0.15, 0);
  root.add(prop);
  const turn = (deg) =>
    new Quaternion()
      .setFromAxisAngle(new Vector3(0, 1, 0), (deg * Math.PI) / 180)
      .toArray();
  const wave = new AnimationClip('Wave', 1, [
    new QuaternionKeyframeTrack(
      'Spine.quaternion',
      [0, 0.5, 1],
      [...turn(0), ...turn(170), ...turn(-20)],
    ),
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, 1, 0, 0, 1.3, 0]),
  ]);
  const idle = new AnimationClip('Idle', 2, [
    new VectorKeyframeTrack('Head.scale', [0, 2], [1, 1, 1, 1.2, 1.2, 1.2]),
  ]);
  return { root, body, prop, clips: [wave, idle] };
}

const read = async (bytes) =>
  new FBXLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
const named = (o, n) => {
  let hit = null;
  o.traverse((x) => (hit ||= x.name === n ? x : null));
  return hit;
};

test('an FBX is a binary FBX 7.4 file: its header, its records, its footer', async () => {
  const { root, clips } = character();
  const bytes = await fbxFile(root, clips, { deflate });
  assert.equal(
    new TextDecoder().decode(bytes.subarray(0, 18)),
    'Kaydara FBX Binary',
  );
  assert.deepEqual([...bytes.subarray(20, 23)], [0, 0x1a, 0]);
  assert.equal(
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(23, true),
    7400,
  );
  assert.deepEqual(
    [...bytes.subarray(-16)],
    [
      0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3,
      0x75, 0x8f, 0x29, 0x0b,
    ],
  );
  const plain = await fbxFile(root, clips, { deflate: null });
  assert.ok(bytes.length < plain.length);
  const one = encodeFbx([
    {
      name: 'A',
      props: [],
      kids: [{ name: 'B', props: [{ t: 'I', v: 7 }], kids: [] }],
    },
  ]);
  const dv = new DataView(one.buffer);
  assert.equal(dv.getUint32(27, true), 27 + 14 + (14 + 5) + 13);
});

test('it keeps the skeleton, the skin and where the bones were bound', async () => {
  const { root, clips } = character();
  const got = await read(await fbxFile(root, clips, { deflate }));
  const body = named(got, 'Body');
  assert.ok(body?.isSkinnedMesh, 'the body is still skinned');
  assert.deepEqual(body.skeleton.bones.map((b) => b.name).sort(), [
    'Head',
    'Hips',
    'Spine',
  ]);
  const hips = named(got, 'Hips');
  assert.equal(named(got, 'Spine').parent, hips);
  assert.equal(named(got, 'Head').parent.name, 'Spine');
  got.updateMatrixWorld(true);
  const at = (n) => named(got, n).getWorldPosition(new Vector3());
  assert.ok(
    at('Head').distanceTo(new Vector3(0, 1.8, 0)) < 1e-4,
    `head at ${at('Head').toArray()}`,
  );
  const g = body.geometry;
  assert.equal(g.attributes.position.count > 0, true);
  for (let i = 0; i < g.attributes.skinWeight.count; i++) {
    const w = g.attributes.skinWeight;
    assert.ok(
      Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-4,
    );
  }
  const hb = body.skeleton.bones.findIndex((b) => b.name === 'Head');
  const want = new Matrix4().makeTranslation(0, -1.8, 0);
  body.skeleton.boneInverses[hb].elements.forEach((v, i) =>
    assert.ok(Math.abs(v - want.elements[i]) < 1e-4),
  );
});

test('a model moved after it was bound (the editor centres it) is bound where it is now', async () => {
  const { root, clips } = character();
  root.position.set(0.5, -0.2, 0.3);
  root.rotation.y = 0.6;
  root.updateMatrixWorld(true);
  const got = await read(await fbxFile(root, clips, { deflate }));
  got.updateMatrixWorld(true);
  const was = named(root, 'Body');
  const now = named(got, 'Body');
  now.skeleton.update();
  was.skeleton.update();
  const g = was.geometry.attributes.position;
  const corners = now.geometry.attributes.position.count;
  assert.equal(corners, was.geometry.index.count);
  let worst = 0;
  for (let k = 0; k < corners; k += 7) {
    const i = was.geometry.index.getX(k);
    const a = new Vector3().fromBufferAttribute(g, i);
    was.applyBoneTransform(i, a).applyMatrix4(was.matrixWorld);
    const b = new Vector3().fromBufferAttribute(
      now.geometry.attributes.position,
      k,
    );
    now.applyBoneTransform(k, b).applyMatrix4(now.matrixWorld);
    worst = Math.max(worst, a.distanceTo(b));
  }
  assert.ok(worst < 1e-4, `points off by ${worst}`);
  const hb = now.skeleton.bones.findIndex((b) => b.name === 'Head');
  const head = now.skeleton.boneInverses[hb].clone().invert();
  assert.ok(
    new Vector3()
      .setFromMatrixPosition(head)
      .distanceTo(named(root, 'Head').getWorldPosition(new Vector3())) < 1e-4,
  );
});

test('a skeleton bound at another scale (as KayKit’s) is bound where it stands, skinning as it did', async () => {
  const { root, body, clips } = character();
  const k = new Matrix4().makeScale(2, 2, 2);
  body.geometry.applyMatrix4(k);
  body.skeleton.boneInverses.forEach((m) =>
    m.multiply(new Matrix4().makeScale(0.5, 0.5, 0.5)),
  );
  root.position.set(0.2, 0, -0.1);
  root.updateMatrixWorld(true);
  const got = await read(await fbxFile(root, clips, { deflate }));
  got.updateMatrixWorld(true);
  const now = named(got, 'Body');
  for (const b of now.skeleton.bones) {
    const bind = new Vector3().setFromMatrixPosition(
      now.skeleton.boneInverses[now.skeleton.bones.indexOf(b)].clone().invert(),
    );
    assert.ok(
      bind.distanceTo(named(root, b.name).getWorldPosition(new Vector3())) <
        1e-4,
      `${b.name} bound at ${bind.toArray()}`,
    );
    const s = new Vector3().setFromMatrixScale(
      now.skeleton.boneInverses[now.skeleton.bones.indexOf(b)].clone().invert(),
    );
    assert.ok(Math.abs(s.x - 1) < 1e-4, `${b.name} bound at scale ${s.x}`);
  }
  const was = body;
  for (const t of [0, 0.5]) {
    for (const [r, clip] of [
      [root, clips[0]],
      [got, got.animations.find((c) => c.name === 'Wave')],
    ]) {
      const m = new AnimationMixer(r);
      m.clipAction(clip).play();
      m.setTime(t);
      r.updateMatrixWorld(true);
    }
    let worst = 0;
    for (let c = 0; c < now.geometry.attributes.position.count; c += 7) {
      const i = was.geometry.index.getX(c);
      const a = was
        .applyBoneTransform(
          i,
          new Vector3().fromBufferAttribute(
            was.geometry.attributes.position,
            i,
          ),
        )
        .applyMatrix4(was.matrixWorld);
      const b = now
        .applyBoneTransform(
          c,
          new Vector3().fromBufferAttribute(
            now.geometry.attributes.position,
            c,
          ),
        )
        .applyMatrix4(now.matrixWorld);
      worst = Math.max(worst, a.distanceTo(b));
    }
    assert.ok(worst < 1e-3, `points off by ${worst} at ${t}s`);
  }
});

test('a skeleton inside another part (KayKit’s Rig in its Knight) says where its holder is, as Blender reads it', async () => {
  const { root, clips } = character();
  const knight = new Group();
  knight.name = 'Knight';
  knight.scale.setScalar(0.652);
  knight.position.set(-0.006, 0, -0.307);
  knight.add(root);
  knight.updateMatrixWorld(true);
  const text = Buffer.from(
    await fbxFile(knight, clips, { deflate: null }),
  ).toString('latin1');
  const at = text.indexOf('TransformAssociateModel');
  assert.ok(at > 0);
  // (Copied out of Buffer's shared pool, where its bytes start anywhere.)
  const m = new Float64Array(
    Uint8Array.from(
      Buffer.from(text.slice(at + 23 + 13, at + 23 + 13 + 128), 'latin1'),
    ).buffer,
  );
  root.matrixWorld.elements.forEach((v, i) =>
    assert.ok(Math.abs(m[i] - v) < 1e-9, `element ${i}: ${m[i]} vs ${v}`),
  );
});

test('every motion goes in as a take, playing as it did', async () => {
  const { root, clips } = character();
  const got = await read(await fbxFile(root, clips, { deflate }));
  assert.deepEqual(got.animations.map((c) => c.name).sort(), ['Idle', 'Wave']);
  const wave = got.animations.find((c) => c.name === 'Wave');
  assert.ok(Math.abs(wave.duration - 1) < 0.05, `Wave lasts ${wave.duration}`);
  const play = (r, clip, t) => {
    const m = new AnimationMixer(r);
    m.clipAction(clip).play();
    m.setTime(t);
    r.updateMatrixWorld(true);
  };
  const original = character();
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    play(original.root, original.clips[0], t);
    play(got, wave, t);
    const a = named(original.root, 'Spine').quaternion;
    const b = named(got, 'Spine').quaternion;
    assert.ok(
      Math.abs(a.dot(b)) > 0.999,
      `the spine at ${t}s: ${a.toArray()} vs ${b.toArray()}`,
    );
    assert.ok(
      Math.abs(
        named(original.root, 'Hips').position.y - named(got, 'Hips').position.y,
      ) < 1e-3,
      `the hips at ${t}s`,
    );
  }
  const rot = wave.tracks.find((t) => /Spine\.quaternion/.test(t.name));
  assert.ok(rot, 'the spine turns');
});

test('its materials: colour, see-through, two on one mesh', async () => {
  const { root, clips } = character();
  const got = await read(await fbxFile(root, clips, { deflate }));
  const chest = named(got, 'Chest');
  assert.ok(
    Array.isArray(chest.material) && chest.material.length === 2,
    'the chest keeps both materials',
  );
  assert.deepEqual(
    chest.material.map((m) => m.name),
    ['Wood', 'Gold'],
  );
  assert.ok(chest.geometry.groups.length >= 2);
  const gold = chest.material[1];
  assert.ok(Math.abs(gold.opacity - 0.5) < 1e-3 && gold.transparent);
  const cloth = named(got, 'Body').material;
  const lin = new MeshStandardMaterial({ color: 0xcc3322 }).color;
  const want = new Color().setRGB(lin.r, lin.g, lin.b, SRGBColorSpace);
  for (const k of ['r', 'g', 'b'])
    assert.ok(Math.abs(cloth.color[k] - want[k]) < 1e-3, `cloth ${k}`);
  assert.ok(chest.position.distanceTo(new Vector3(1, 0.15, 0)) < 1e-6);
});

test('its pictures go inside the file, and hidden parts stay out', async () => {
  const { root, clips, prop } = character();
  const tex = { isTexture: true, name: 'cloth', flipY: false };
  named(root, 'Body').material.map = tex;
  const hidden = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  hidden.name = 'Ghost';
  hidden.visible = false;
  prop.add(hidden);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const bytes = await fbxFile(root, clips, {
    deflate: null,
    image: (t) => (t === tex ? { bytes: png, ext: 'png' } : null),
  });
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.includes('cloth.png'));
  assert.ok(
    Buffer.from(bytes).includes(Buffer.from(png)),
    'the picture is in the file',
  );
  assert.ok(text.includes('DiffuseColor'));
  assert.ok(!text.includes('Ghost'));
});
