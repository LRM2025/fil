import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readPost,
  writePost,
  forPlatform,
  withPlatform,
  patchText,
  applyEdit,
  spreadEdit,
  postAssetIds,
} from '../../src/backend/posts.js';
import { POST_SYSTEM } from '../../server/code.js';

const A = 'facet:asset/0d4c6a1e-2b3f-4c5d-8e9f-0a1b2c3d4e5f';
const B = 'facet:asset/1d4c6a1e-2b3f-4c5d-8e9f-0a1b2c3d4e5f';
const FILE = {
  title: 'Game studio',
  platform: 'x',
  posts: [
    {
      id: 'a',
      text: 'Ok so I gave the agent my skills.\n\nFirst playable in ⟨N⟩ min. Play it: ⟨play link⟩',
    },
    { id: 'b', text: 'How it split the work.' },
  ],
};

test('a platform without edits of its own shows the posts every platform shares', () => {
  const post = readPost(JSON.stringify(FILE));
  assert.equal(post.variants, undefined);
  const li = forPlatform(post, 'linkedin');
  assert.equal(li.platform, 'linkedin');
  assert.deepEqual(li.posts, post.posts);
  assert.equal(forPlatform(post).platform, 'x');
});

test('an edit on one platform is that platform’s own, and opens on it', () => {
  const post = readPost(JSON.stringify(FILE));
  const li = forPlatform(post, 'linkedin');
  const edited = readPost(
    writePost(
      withPlatform(post, {
        ...li,
        posts: [
          {
            ...li.posts[0],
            text: 'A longer LinkedIn opening.\n\n' + li.posts[0].text,
          },
          li.posts[1],
        ],
      }),
    ),
  );
  assert.equal(edited.platform, 'linkedin');
  assert.deepEqual(edited.posts, post.posts, 'the others keep theirs');
  assert.match(
    forPlatform(edited, 'linkedin').posts[0].text,
    /^A longer LinkedIn opening/,
  );
  assert.deepEqual(forPlatform(edited, 'threads').posts, post.posts);
});

test('a platform’s posts the same as everyone’s, or for no platform, aren’t kept apart', () => {
  const post = readPost(
    JSON.stringify({
      ...FILE,
      variants: {
        x: { posts: FILE.posts },
        myspace: { posts: [{ text: 'Hi' }] },
        threads: [{ id: 'a', text: 'Threads’ own' }],
      },
    }),
  );
  assert.deepEqual(Object.keys(post.variants), ['threads']);
  assert.equal(post.variants.threads.posts[0].text, 'Threads’ own');
});

test('a change is made where the same words are, around another platform’s own', () => {
  const a = 'First playable in ⟨N⟩ min. Play it: ⟨play link⟩';
  const b = 'First playable in 12 min. Play it: https://fil.test/play';
  const x =
    'A LinkedIn intro.\n\nFirst playable in ⟨N⟩ min. Play it: ⟨play link⟩\n\n#gamedev #ai';
  assert.equal(
    patchText(x, a, b),
    'A LinkedIn intro.\n\nFirst playable in 12 min. Play it: https://fil.test/play\n\n#gamedev #ai',
  );
  assert.equal(patchText(a, a, b), b, 'the same words become the new ones');
  assert.equal(
    patchText('Nothing alike here.', a, b),
    'Nothing alike here.',
    'words it can’t place are left out',
  );
  assert.equal(
    patchText(
      'Say hello to Fil today',
      'Say hello to Fil',
      'Say hello to Fil, the canvas',
    ),
    'Say hello to Fil, the canvas today',
    'words added after the ones before them',
  );
});

test('posts added, removed, moved and pictures changed on one platform are made on another', () => {
  const before = [
    { id: 'a', text: 'One', media: [{ src: A, type: 'image' }] },
    { id: 'b', text: 'Two' },
    { id: 'c', text: 'Three' },
  ];
  const after = [
    { id: 'c', text: 'Three' },
    { id: 'a', text: 'One', media: [{ src: B, type: 'image' }] },
    { id: 'n', text: 'New', suggestions: [{ id: 's1', text: 'Newer' }] },
  ];
  const target = [
    { id: 'a', text: 'One, at length', media: [{ src: A, type: 'image' }] },
    { id: 'b', text: 'Two' },
    { id: 'c', text: 'Three' },
    { id: 'z', text: 'Its own comment' },
  ];
  assert.deepEqual(applyEdit(target, before, after), [
    { id: 'c', text: 'Three' },
    { id: 'a', text: 'One, at length', media: [{ src: B, type: 'image' }] },
    { id: 'n', text: 'New' },
    { id: 'z', text: 'Its own comment' },
  ]);
});

test('Update all platforms makes the edit on every platform, and one the same as everyone’s isn’t kept apart', () => {
  let post = readPost(
    JSON.stringify({
      ...FILE,
      variants: {
        linkedin: {
          posts: [
            { id: 'a', text: 'LinkedIn: ' + FILE.posts[0].text },
            FILE.posts[1],
          ],
        },
      },
    }),
  );
  const before = forPlatform(post, 'x').posts;
  const x = forPlatform(post, 'x');
  post = readPost(
    writePost(
      withPlatform(post, {
        ...x,
        posts: [
          { ...x.posts[0], text: x.posts[0].text.replace('⟨N⟩', '12') },
          x.posts[1],
        ],
      }),
    ),
  );
  assert.ok(post.variants.x, 'kept apart until spread');
  const spread = readPost(writePost(spreadEdit(post, 'x', before)));
  assert.match(spread.posts[0].text, /in 12 min/);
  assert.match(
    spread.variants.linkedin.posts[0].text,
    /^LinkedIn: .*in 12 min/s,
  );
  assert.equal(spread.variants.x, undefined);
});

test('opened again later, what a platform has of its own spreads from the words everyone shares', () => {
  const x = [
    { id: 'a', text: FILE.posts[0].text.replace('⟨N⟩', '12') },
    { id: 'b', text: 'How it split the work, step by step.' },
  ];
  const post = readPost(
    JSON.stringify({
      ...FILE,
      variants: {
        x: { posts: x },
        linkedin: {
          posts: [
            { id: 'a', text: 'LinkedIn: ' + FILE.posts[0].text },
            FILE.posts[1],
          ],
        },
      },
    }),
  );
  const spread = readPost(writePost(spreadEdit(post, 'x', post.posts)));
  assert.match(spread.posts[0].text, /in 12 min/);
  assert.equal(spread.posts[1].text, 'How it split the work, step by step.');
  assert.match(
    spread.variants.linkedin.posts[0].text,
    /^LinkedIn: .*in 12 min/s,
  );
  assert.equal(
    spread.variants.linkedin.posts[1].text,
    'How it split the work, step by step.',
  );
  assert.equal(spread.variants.x, undefined, 'X shows everyone’s again');
});

test('every platform’s pictures are the post’s, and the writer keeps the platforms’ own', () => {
  const post = readPost(
    JSON.stringify({
      ...FILE,
      variants: {
        instagram: {
          posts: [{ id: 'a', text: 'IG', media: [{ src: B, type: 'image' }] }],
        },
      },
    }),
  );
  assert.deepEqual(postAssetIds(post), [B.slice(12)]);
  assert.match(POST_SYSTEM, /"variants"/);
});
