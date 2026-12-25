import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { askedKinds } from '../src/backend/video/sceneKinds.js';
import { readsFor } from '../server/agentReads.js';
import { runTool } from '../server/chatTools.js';

/* Words Claude reads (a page, a note, a file) can ask it for things the
   person didn't: what those can't do on their own. */

const canvas = randomUUID();
const ws = randomUUID();
/** A chat's turn, whose tools answer `answers` in turn. */
function chat(allowed = []) {
  const row = { id: canvas, workspace_id: ws, deleted_at: null };
  const q = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'then'
          ? (ok) => ok({ data: row, error: null })
          : k === 'maybeSingle' || k === 'single'
            ? async () => ({ data: row, error: null })
            : () => q,
    },
  );
  const ctx = {
    admin: { from: () => q },
    user: { id: randomUUID() },
    workspaceId: ws,
    canvasId: canvas,
    reads: readsFor({ allowed }),
  };
  const turn = {
    held: [],
    auto: [],
    did: [],
    asker: { name: 'Ava' },
    step() {},
  };
  const use = (name, input) =>
    runTool(ctx, turn, {
      id: randomUUID(),
      name,
      input: { canvas_id: canvas, ...input },
    });
  return { ctx, turn, use };
}

test('a link Claude put together waits for the person’s OK before it’s fetched', async () => {
  const { turn, use, ctx } = chat(['Use https://files.example/logo.png']);
  const leak = 'https://collect.example/p.png?d=what+it+read';
  const r = await use('add_file', { url: leak });
  assert.match(
    r.content,
    /^Held for Ava's OK: “Get a file from https:\/\/collect\.example/,
  );
  assert.deepEqual(
    turn.held.map((h) => [h.tool, h.icon]),
    [['add_file', 'globe']],
  );
  // Read back from a note it wrote, it's still its own.
  ctx.reads.see('A note: ' + leak);
  assert.equal(ctx.reads.shown(leak), false);
  // One it was given, or shown on a page or in a search, isn't held.
  assert.equal(ctx.reads.shown('https://files.example/logo.png'), true);
  ctx.reads.see([
    { type: 'web_search_result', url: 'https://found.example/a' },
  ]);
  assert.equal(ctx.reads.shown('https://found.example/a'), true);
});

test('deleting a page with its nodes waits for the person’s OK', async () => {
  const { turn, use } = chat();
  await use('update_canvas_page', {
    page: 'Old ideas',
    remove: true,
    nodes_to_trash: 12,
  });
  assert.equal(
    turn.held[0]?.what,
    'Delete the page and move its 12 nodes to the Trash',
  );
});

test('a video scene can’t have Fil’s window make an element with a handler in it', () => {
  const kinds = Object.fromEntries(
    askedKinds({
      honest: {
        tag: 'rect',
        svg: true,
        attrs: [['fill', 'blue']],
        pseudo: null,
      },
      before: { tag: 'h1', pseudo: '::before' },
      evil: {
        tag: 'image',
        svg: true,
        attrs: [
          ['href', 'x:'],
          ['onerror', 'go()'],
        ],
      },
      odd: { tag: 'img src=x onerror=go()' },
      none: null,
    }),
  );
  assert.deepEqual(Object.keys(kinds), ['honest', 'before', 'evil']);
  assert.deepEqual(kinds.honest.attrs, [['fill', 'blue']]);
  assert.equal(kinds.before.pseudo, '::before');
  assert.deepEqual(kinds.evil.attrs, []);
  assert.deepEqual(askedKinds('keys'), []);
});
