import test from 'node:test';
import assert from 'node:assert/strict';

import { readPost } from '../../src/backend/posts.js';
import {
  EDITS,
  TAGS,
  askFor,
  editsKey,
  tagsKey,
} from '../../src/backend/postSuggestions.js';

const tag = (t) => ({ tag: t, why: '' });
const answer = (tags) => async () => ({
  options: [{ text: 'Another way', note: 'Shorter' }],
  tags: tags.map(tag),
});

test('two posts opened one after the other each show their own hashtags', async () => {
  const a = readPost(
    JSON.stringify({
      platform: 'x',
      posts: [{ text: 'A 3D landing page in Three.js' }],
    }),
  );
  const b = readPost(
    JSON.stringify({ platform: 'x', posts: [{ text: 'Claude meets Framer' }] }),
  );
  assert.equal(a.posts[0].id, 'p1');
  assert.equal(b.posts[0].id, 'p1');
  const ka = tagsKey('node-a', a.platform, a.posts[0].id);
  const kb = tagsKey('node-b', b.platform, b.posts[0].id);
  assert.notEqual(ka, kb);
  await askFor(
    editsKey('x', 0, '', a.posts[0].text),
    ka,
    answer(['ThreeJS', 'ClaudeCode', 'Higgsfield']),
  );
  await askFor(
    editsKey('x', 0, '', b.posts[0].text),
    kb,
    answer(['Framer', 'ClaudeCode', 'MCP']),
  );
  assert.deepEqual(
    TAGS.get(ka).map((t) => t.tag),
    ['ThreeJS', 'ClaudeCode', 'Higgsfield'],
  );
  assert.deepEqual(
    TAGS.get(kb).map((t) => t.tag),
    ['Framer', 'ClaudeCode', 'MCP'],
  );
  assert.equal(EDITS.has(editsKey('x', 0, '', a.posts[0].text)), true);
  await askFor(editsKey('x', 0, '', a.posts[0].text), ka, async () => ({
    options: [],
    tags: [tag('Other')],
  }));
  assert.deepEqual(
    TAGS.get(ka).map((t) => t.tag),
    ['ThreeJS', 'ClaudeCode', 'Higgsfield'],
  );
});

test('a post’s hashtags stay through its new versions, less the ones added', async () => {
  const k = tagsKey('node-c', 'linkedin', 'p1');
  await askFor(
    editsKey('linkedin', 0, '', 'Shipped it'),
    k,
    answer(['Design', 'AI']),
  );
  TAGS.set(
    k,
    TAGS.get(k).filter((t) => t.tag !== 'Design'),
  );
  await askFor(
    editsKey('linkedin', 0, '', 'Shipped it #Design'),
    k,
    answer(['Design', 'Startups']),
  );
  assert.deepEqual(
    TAGS.get(k).map((t) => t.tag),
    ['AI'],
  );
});

test('two posts with the same words share one ask, each keeping its hashtags', async () => {
  let asks = 0;
  const ask = async () => {
    asks++;
    await new Promise((ok) => setTimeout(ok, 5));
    return { options: [], tags: [tag('Same')] };
  };
  const key = editsKey('threads', 0, '', 'Same words on two canvases');
  const [ka, kb] = [
    tagsKey('node-d', 'threads', 'p1'),
    tagsKey('node-e', 'threads', 'p1'),
  ];
  await Promise.all([askFor(key, ka, ask), askFor(key, kb, ask)]);
  assert.equal(asks, 1);
  assert.deepEqual(TAGS.get(ka), [tag('Same')]);
  assert.deepEqual(TAGS.get(kb), [tag('Same')]);
});

test('a failed ask says so on the item’s edits and keeps no hashtags', async () => {
  const key = editsKey('x', 0, '', 'Will fail');
  const k = tagsKey('node-f', 'x', 'p1');
  await askFor(key, k, async () => {
    throw new Error('Claude is busy.');
  });
  assert.deepEqual(EDITS.get(key), { error: 'Claude is busy.' });
  assert.equal(TAGS.has(k), false);
});
