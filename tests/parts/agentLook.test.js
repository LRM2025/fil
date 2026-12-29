import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seenRefs } from '../../server/jobs.js';
import { claudeContent, claudeSystem, tokenUsage } from '../../server/code.js';
import { resolveAgentMedia, MAX_AGENT_LOOK } from '../../server/agentMedia.js';
import { tokenUsd } from '../../server/models.js';

const page = { id: 'p', kind: 'code' };
const hero = { id: 'h', kind: 'image' };
const logo = { id: 'l', kind: 'image' };
const clip = { id: 'v', kind: 'video' };

test('an agent edit sends only the images it looks at; any other run sends them all', () => {
  const rows = [page, hero, clip, logo];
  assert.deepEqual(seenRefs(rows, ['l']), [page, clip, logo]);
  assert.deepEqual(seenRefs(rows, []), [page, clip]);
  assert.deepEqual(seenRefs(rows, undefined), rows);
});

test('the planner picks the attached images an edit looks at, each once, from those it was told about', () => {
  const plan = resolveAgentMedia(
    { reply: '', edit: true, look: [2, 0, 2, 7, -1, 1.5], media: [] },
    [],
    3,
  );
  assert.deepEqual(plan.look, [2, 0]);
  const many = resolveAgentMedia(
    { reply: '', edit: true, look: [...Array(12).keys()], media: [] },
    [],
    16,
  );
  assert.equal(many.look.length, MAX_AGENT_LOOK);
  assert.deepEqual(
    resolveAgentMedia({ reply: 'It uses Inter.', look: [0], media: [] }, [], 2)
      .look,
    [],
  );
});

const PAGE = '<!doctype html><html><body><h1>Orbit</h1></body></html>';
const edit = {
  model: 'claude-sonnet-5-6',
  format: 'site',
  edit: true,
  prompt: 'Add an intro animation',
  images: ['https://x.test/hero.jpg?token=1'],
  codes: [{ name: 'Home', text: PAGE }],
  history: ['Make it dark'],
  focus: 'Page › Hero',
  addresses: [
    { id: 'h', about: 'A hero photo' },
    { id: 'l', about: 'The Orbit logo', unseen: true, placed: true },
    { id: 'c', about: 'A cutout of a phone', unseen: true, cutout: true },
  ],
};

test('an edit puts its page first, kept in Claude’s cache, then the images and what it’s asked', () => {
  const content = claudeContent(edit);
  assert.match(content[0].text, /^Current page \(Home\):/);
  assert.deepEqual(content[0].cache_control, { type: 'ephemeral' });
  assert.equal(content.filter((b) => b.cache_control).length, 1);
  const list = content[1].text;
  assert.match(list, /^Images for this page, by address\./);
  assert.match(list, /1\. facet:asset\/h \(attached\) — A hero photo/);
  assert.match(
    list,
    /2\. facet:asset\/l \(not attached; on the page already\) — The Orbit logo/,
  );
  assert.match(
    list,
    /3\. facet:asset\/c \(not attached; a cutout on a transparent background\) — A cutout of a phone/,
  );
  assert.deepEqual(content[2], {
    type: 'image',
    source: { type: 'url', url: edit.images[0] },
  });
  assert.match(content.at(-3).text, /Earlier requests on this page/);
  assert.match(content.at(-2).text, /What the person has selected/);
  assert.equal(content.at(-1).text, 'Add an intro animation');
});

test('a new page keeps its images first and the list as it was, with nothing marked but its instructions', () => {
  const made = claudeContent({
    ...edit,
    edit: false,
    addresses: [{ id: 'h', about: 'A hero photo' }],
  });
  assert.equal(
    made[0].text,
    'Attached images, in order:\n1. facet:asset/h — A hero photo',
  );
  assert.equal(made[1].type, 'image');
  assert.match(made[2].text, /^Current page/);
  assert.ok(made.every((b) => !b.cache_control));
  const [system] = claudeSystem(edit);
  assert.deepEqual(system.cache_control, { type: 'ephemeral', ttl: '1h' });
  assert.match(system.text, /<<<<<<< FIND/);
});

test('an hour’s cache entry is paid at twice the input price, five minutes’ at 1.25 times', () => {
  const usd = (u) => tokenUsd('claude-sonnet-5-6', u);
  assert.equal(usd({ cacheWrite1h: 1e6 }), 4);
  assert.equal(usd({ cacheWrite: 1e6 }), 2.5);
  assert.equal(usd({ cached: 1e6 }), 0.1);
  const usage = tokenUsage('claude-sonnet-5-6', {
    input: 1000,
    cacheWrite1h: 9000,
    cached: 30000,
    output: 2000,
  });
  assert.equal(usage.input_tokens, 40000);
  assert.equal(usage.cached_tokens, 30000);
  assert.equal(
    usage.usd,
    (1000 * 2 + 9000 * 4 + 30000 * 0.1 + 2000 * 10) / 1e6,
  );
});
