import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAgentMedia } from '../../server/agentMedia.js';

const PAGES = {
  newPage: true,
  pages: ['Home', 'About', 'Pricing'],
  home: 'Home',
};
const plan = (name, extra = {}) => ({
  reply: '',
  page: { name: '', prompt: '' },
  remove: { name },
  edit: true,
  look: [0],
  media: [
    {
      kind: 'image',
      target: null,
      prompt: 'A team photo',
      alt: '',
      name: 'Team',
      shape: '16:9',
      size: 'large',
      transparent: false,
    },
  ],
  ...extra,
});

test('a page of the site deleted is planned as one, by the name Pages gives it', () => {
  const none = { edit: false, media: [], look: [] };
  assert.deepEqual(resolveAgentMedia(plan('About'), [], 1, PAGES), {
    remove: { name: 'About' },
    ...none,
  });
  assert.deepEqual(
    resolveAgentMedia(plan(' “the PRICING page.” '), [], 1, PAGES),
    { remove: { name: 'Pricing' }, ...none },
  );
  assert.deepEqual(resolveAgentMedia(plan('about page'), [], 1, PAGES).remove, {
    name: 'About',
  });
});

test('only where pages can be made and deleted: elsewhere it’s what it was', () => {
  const r = resolveAgentMedia(plan('About'), [], 1);
  assert.equal(r.remove, undefined);
  assert.equal(r.edit, true);
  assert.equal(r.media.length, 1);
});

test('the home page isn’t deleted: it’s answered', () => {
  const r = resolveAgentMedia(plan('home'), [], 1, PAGES);
  assert.equal(r.remove, undefined);
  assert.deepEqual([r.edit, r.media, r.look], [false, [], []]);
  assert.match(r.reply, /^Home is the home page/);
  assert.match(r.reply, /Set another page as the home page in Pages/);
});

test('a page the site doesn’t have is answered, naming those it has', () => {
  const r = resolveAgentMedia(plan('Careers'), [], 1, PAGES);
  assert.equal(r.remove, undefined);
  assert.equal(
    r.reply,
    'This site has no Careers page. Its pages: Home, About, Pricing.',
  );
});

test('an answer wins, and an empty name is no page deleted', () => {
  assert.deepEqual(
    resolveAgentMedia(plan('About', { reply: 'Which page?' }), [], 0, PAGES),
    { reply: 'Which page?', edit: false, media: [], look: [] },
  );
  const edit = resolveAgentMedia(
    {
      reply: '',
      page: { name: '', prompt: '' },
      remove: { name: '' },
      edit: true,
      look: [],
      media: [],
    },
    [],
    0,
    PAGES,
  );
  assert.deepEqual(edit, { edit: true, media: [], look: [] });
  assert.deepEqual(
    resolveAgentMedia(
      {
        reply: '',
        page: { name: '', prompt: '' },
        edit: true,
        look: [],
        media: [],
      },
      [],
      0,
      PAGES,
    ),
    { edit: true, media: [], look: [] },
  );
});
