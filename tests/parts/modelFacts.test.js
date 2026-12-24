import test from 'node:test';
import assert from 'node:assert/strict';
import { modelFacts, noteBesides } from '../../src/backend/modelFacts.js';

const shield = {
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 1 }, indices: 0 }] }],
  accessors: [{ count: 29514 }, { count: 5957 }],
  materials: [
    {
      normalTexture: { index: 0 },
      pbrMetallicRoughness: {
        baseColorTexture: { index: 1 },
        metallicRoughnessTexture: { index: 2 },
      },
    },
  ],
  textures: [0, 1, 2].map((source) => ({
    extensions: { EXT_texture_webp: { source } },
  })),
};

test('a model’s triangles and maps come from its glTF JSON', () => {
  assert.deepEqual(modelFacts(shield), {
    triangles: 9838,
    maps: 3,
    slots: ['Color', 'Normal', 'Metal/rough'],
  });
});

test('triangles count as drawn: instances, strips and unindexed meshes', () => {
  const json = {
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, children: [2] },
      {
        mesh: 1,
        extensions: {
          EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 2 } },
        },
      },
      { mesh: 0 },
    ],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0 } }] },
      {
        primitives: [
          { attributes: { POSITION: 0 }, indices: 1, mode: 5 },
          { attributes: { POSITION: 0 }, mode: 1 },
        ],
      },
    ],
    accessors: [{ count: 12 }, { count: 6 }, { count: 5 }],
  };
  assert.equal(modelFacts(json).triangles, 28);
  assert.equal(modelFacts({ ...json, scenes: undefined }).triangles, 8);
});

test('one image in two slots is one map; no materials, no maps', () => {
  const packed = {
    materials: [
      {
        occlusionTexture: { index: 0 },
        pbrMetallicRoughness: { metallicRoughnessTexture: { index: 1 } },
        extensions: {
          KHR_materials_clearcoat: { clearcoatRoughnessTexture: { index: 2 } },
        },
      },
    ],
    textures: [{ source: 0 }, { source: 0 }, { source: 1 }],
  };
  assert.deepEqual(modelFacts(packed), {
    triangles: 0,
    maps: 2,
    slots: ['Metal/rough', 'Occlusion', 'Clearcoat roughness'],
  });
  assert.deepEqual(modelFacts({}), { triangles: 0, maps: 0, slots: [] });
});

test('a node’s note shows without the counts the facts already give', () => {
  assert.equal(
    noteBesides(
      '[Tripo3D] · 9,838 tris · 481.8 KB · 3 maps · Reconstruction brief',
    ),
    'Tripo3D · Reconstruction brief',
  );
  assert.equal(
    noteBesides('[Tripo3D] · [via Higgsfield] · 21,920 tris · 0 maps'),
    'Tripo3D · via Higgsfield',
  );
  assert.equal(noteBesides('1 maps · 205.0 KB'), null);
  assert.equal(noteBesides(''), null);
  assert.equal(noteBesides(undefined), null);
  assert.equal(
    noteBesides('Cut to 3 maps for mobile'),
    'Cut to 3 maps for mobile',
  );
});
