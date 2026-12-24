import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addressText,
  attachedMedia,
  claudeContent,
  postMedia,
  videoAddresses,
} from '../../server/code.js';
import { POST_MIME, readPost, writePost } from '../../src/backend/posts.js';

const V = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const Q = '33333333-3333-4333-8333-333333333333';
const file = (post) => ({
  text: writePost(readPost(JSON.stringify(post))),
  mime: POST_MIME,
  name: 'Launch post',
});
const media = (f) => readPost(f.text).posts[0].media;

test('a post run lists its videos by address after its pictures, each with its length', () => {
  const rows = [
    { id: P, kind: 'image', name: 'hat.png' },
    { id: V, kind: 'video', name: 'demo.mp4' },
    { id: Q, kind: 'video', name: 'raw.mp4' },
  ];
  const videos = videoAddresses(
    rows,
    new Map([
      [V, 75],
      [Q, null],
    ]),
  );
  assert.deepEqual(videos, [
    { id: V, about: 'demo.mp4', video: true, length: '1:15' },
    { id: Q, about: 'raw.mp4', video: true },
  ]);
  const told = addressText([{ id: P, about: 'hat.png' }, ...videos]);
  assert.equal(
    told,
    `Attached images, in order:\n1. facet:asset/${P} — hat.png\n\nAttached videos, in order, each seen only as its storyboard: to show one in the post, write its address exactly as listed as a media item's "src", with "type": "video" and its length as "duration", never its storyboard.\n1. facet:asset/${V} (a video, 1:15 long) — demo.mp4\n2. facet:asset/${Q} (a video) — raw.mp4`,
  );
  const content = claudeContent({
    images: [],
    codes: [],
    addresses: videos.slice(0, 1),
    prompt: 'An X post from the demo',
  });
  assert.match(
    content[0].text,
    /^Attached videos, in order[\s\S]*facet:asset\/1111/,
  );
  assert.equal(
    addressText([{ id: P, about: 'hat.png' }]),
    `Attached images, in order:\n1. facet:asset/${P} — hat.png`,
  );
});

test('a video the writer put in shows as a video, with its length', () => {
  const addresses = [{ id: V, video: true, length: '0:42' }, { id: P }];
  const out = postMedia(
    [
      file({
        platform: 'x',
        posts: [
          {
            text: 'Shipped it.',
            media: [
              { src: `facet:asset/${V}`, type: 'image', alt: 'The demo' },
            ],
          },
          { text: 'More', media: [{ src: `facet:asset/${P}`, type: 'video' }] },
        ],
      }),
    ],
    addresses,
  );
  assert.deepEqual(media(out[0]), [
    {
      src: `facet:asset/${V}`,
      type: 'video',
      alt: 'The demo',
      duration: '0:42',
    },
  ]);
  assert.deepEqual(readPost(out[0].text).posts[1].media, [
    { src: `facet:asset/${P}`, type: 'image' },
  ]);
  const own = postMedia(
    [
      file({
        platform: 'x',
        posts: [
          {
            text: 'Hi',
            media: [
              { src: `facet:asset/${V}`, type: 'video', duration: '0:40' },
            ],
          },
        ],
      }),
    ],
    addresses,
  );
  assert.equal(media(own[0])[0].duration, '0:40');
  const both = postMedia(
    [
      file({
        platform: 'x',
        posts: [{ text: 'Hi', media: [{ src: `facet:asset/${V}` }] }],
        variants: {
          linkedin: {
            posts: [
              { text: 'Hello all', media: [{ src: `facet:asset/${V}` }] },
            ],
          },
        },
      }),
    ],
    addresses,
  );
  assert.equal(
    readPost(both[0].text).variants.linkedin.posts[0].media[0].type,
    'video',
  );
});

test('a new post that left out everything it was made from shows it, as its platform carries it', () => {
  const addresses = [
    { id: P },
    { id: V, video: true, length: '1:05' },
    { id: Q },
  ];
  const bare = (platform) =>
    postMedia(
      [
        file({
          platform,
          posts: [{ text: 'Shipped it.' }, { text: 'Try it.' }],
        }),
      ],
      addresses,
    )[0];
  const video = { src: `facet:asset/${V}`, type: 'video', duration: '1:05' };
  const pic = (id) => ({ src: `facet:asset/${id}`, type: 'image' });
  for (const p of ['x', 'linkedin', 'tiktok', 'youtube', 'youtube-short'])
    assert.deepEqual(media(bare(p)), [video], p);
  assert.equal(readPost(bare('x').text).posts[1].media, undefined);
  assert.deepEqual(media(bare('threads')), [pic(P), video, pic(Q)]);
  assert.deepEqual(media(bare('instagram')), [pic(P), video, pic(Q)]);
  assert.deepEqual(media(bare('youtube-post')), [pic(P), pic(Q)]);
  const five = Array.from({ length: 5 }, (_, i) => ({
    id: `${i}${P.slice(1)}`,
  }));
  assert.equal(attachedMedia(five, 'x').length, 4);
  const chose = postMedia(
    [file({ platform: 'threads', posts: [{ text: 'Hi', media: [pic(Q)] }] })],
    addresses,
  )[0];
  assert.deepEqual(media(chose), [pic(Q)]);
  const kept = postMedia(
    [file({ platform: 'x', posts: [{ text: 'Shorter now.' }] })],
    addresses,
    { fresh: false },
  )[0];
  assert.equal(media(kept), undefined);
  const page = { text: '<!doctype html><title>x</title>' };
  assert.equal(postMedia([page], addresses)[0], page);
  const alone = file({ platform: 'x', posts: [{ text: 'Words only.' }] });
  assert.equal(postMedia([alone], [])[0], alone);
});
