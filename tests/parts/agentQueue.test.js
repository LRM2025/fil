import test from 'node:test';
import assert from 'node:assert/strict';

const disk = new Map();
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => disk.set(k, String(v)),
  removeItem: (k) => disk.delete(k),
};
const Q = await import('../../src/backend/agentQueue.js');
const { joinCtx } = await import('../../src/backend/design/agentThread.js');

const key = (e) => ({
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  nativeEvent: { isComposing: false },
  ...e,
});

test('Enter sends when the agent is free, queues while it works, and ⌘Enter steers', () => {
  assert.equal(Q.enterAction(key({ key: 'Enter' }), false), 'send');
  assert.equal(Q.enterAction(key({ key: 'Enter' }), true), 'queue');
  assert.equal(
    Q.enterAction(key({ key: 'Enter', metaKey: true }), true),
    'steer',
  );
  assert.equal(
    Q.enterAction(key({ key: 'Enter', ctrlKey: true }), true),
    'steer',
  );
  assert.equal(
    Q.enterAction(key({ key: 'Enter', shiftKey: true }), true),
    null,
  );
  assert.equal(
    Q.enterAction(
      key({ key: 'Enter', nativeEvent: { isComposing: true } }),
      true,
    ),
    null,
  );
  assert.equal(Q.enterAction(key({ key: 'a' }), true), null);
});

test('a queue is kept per thread and comes back held on the next visit', async () => {
  Q.setQueued('chat:a', [
    { id: '1', text: 'Make it warmer', at: 't1' },
    {
      id: '2',
      text: 'Then a phone layout',
      at: 't2',
      steer: true,
      with: { mentions: ['n1'] },
    },
  ]);
  Q.setQueued('chat:b', [{ id: '3', text: 'Another chat', at: 't3' }]);
  assert.deepEqual(
    Q.queued('chat:a').map((x) => x.text),
    ['Make it warmer', 'Then a phone layout'],
  );
  assert.equal(Q.queued('chat:a')[0].held, undefined);
  assert.equal(Q.queued(null).length, 0);
  const again = await import('../../src/backend/agentQueue.js?visit=2');
  const back = again.queued('chat:a');
  assert.deepEqual(
    back.map((x) => [x.text, x.held, !!x.steer]),
    [
      ['Make it warmer', true, false],
      ['Then a phone layout', true, true],
    ],
  );
  assert.deepEqual(back[1].with, { mentions: ['n1'] });
  assert.equal(again.nextToSend(back, true, true), null);
  Q.setQueued('chat:b', []);
  assert.equal(JSON.parse(disk.get('fil.agent.queue'))['chat:b'], undefined);
});

test('the first message goes once the agent is free; one steered goes at its next step', () => {
  const queued = [{ id: 'q', text: 'later' }];
  const steered = [{ id: 's', text: 'now', steer: true }, ...queued];
  assert.equal(Q.nextToSend(queued, false, false), null);
  assert.equal(Q.nextToSend(steered, false, false), null);
  assert.equal(Q.nextToSend(queued, false, true), null);
  assert.equal(Q.nextToSend(steered, false, true)?.id, 's');
  assert.equal(Q.nextToSend(queued, true, true)?.id, 'q');
  assert.equal(
    Q.nextToSend(
      [{ id: 'h', text: 'held', held: true }, ...queued],
      true,
      true,
    ),
    null,
  );
});

test('steered messages go before the rest, in the order they were steered', () => {
  const list = Q.ordered([
    { id: 'a', text: 'a' },
    { id: 'b', text: 'b', steer: true },
    { id: 'c', text: 'c', held: true, steer: true },
    { id: 'd', text: 'd', steer: true },
  ]);
  assert.deepEqual(
    list.map((x) => x.id),
    ['b', 'd', 'a', 'c'],
  );
});

test('the next message waits until the one just sent is taken up', () => {
  const g = { waiting: true, seen: false, at: 0 };
  assert.equal(Q.sentState(g, true, 1000), 'wait');
  g.waiting = false;
  g.at = 1000;
  assert.equal(Q.sentState(g, true, 1200), 'soon');
  assert.equal(Q.sentState(g, false, 1300), 'wait');
  assert.equal(Q.sentState(g, true, 1400), 'done');
  assert.equal(
    Q.sentState({ waiting: false, seen: false, at: 0 }, true, 6000),
    'done',
  );
  assert.equal(Q.sentState(null, false), 'done');
});

test('a message steered into the one before reads as one, with both its pictures', () => {
  assert.equal(
    Q.joinText('Make the hero bigger ', ' and use the brand blue'),
    'Make the hero bigger\n\nand use the brand blue',
  );
  assert.equal(Q.joinText('a'.repeat(3990), 'b'.repeat(40)).length, 4000);
  const was = {
    layer: { id: 'h1', name: 'Hero' },
    pics: [{ id: 'p1', attached: true }],
  };
  assert.deepEqual(
    joinCtx(was, {
      layer: { id: 'x' },
      pics: [{ id: 'p1' }, { id: 'p2', attached: true }],
    }),
    {
      layer: { id: 'h1', name: 'Hero' },
      pics: [
        { id: 'p1', attached: true },
        { id: 'p2', attached: true },
      ],
    },
  );
  assert.deepEqual(joinCtx(null, { pics: [] }), { pics: [] });
  assert.equal(joinCtx(null, null), null);
});
