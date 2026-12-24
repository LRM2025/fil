import test from 'node:test';
import assert from 'node:assert/strict';
import { RealtimeClient } from '@supabase/realtime-js';
import { ownChannel } from '../../src/backend/ownChannel.js';

const rows = {
  event: '*',
  schema: 'public',
  table: 'canvas_chat_messages',
  filter: 'chat_id=eq.99999999-9999-4999-8999-000000000001',
};
const client = () =>
  new RealtimeClient('ws://127.0.0.1:9/realtime/v1', {
    params: { apikey: 'test' },
    reconnectAfterMs: () => 60000,
  });
const follow = (ch) => ch.on('postgres_changes', rows, () => {}).subscribe();

test('a second view of one chat on a shared name throws, as it did', async () => {
  const c = client();
  const name = 'chat:99999999-9999-4999-8999-000000000001';
  follow(c.channel(name));
  assert.throws(() => follow(c.channel(name)), /after `subscribe\(\)`/);
  await c.removeAllChannels();
  c.disconnect();
});

test('two views of one chat each get a channel of their own', async () => {
  const c = client();
  const name = 'chat:99999999-9999-4999-8999-000000000001';
  const panel = follow(ownChannel(c, name));
  const agent = follow(ownChannel(c, name));
  assert.notEqual(panel, agent);
  assert.notEqual(panel.topic, agent.topic);
  assert.ok(panel.topic.startsWith('realtime:' + name + ':'));
  await c.removeChannel(panel);
  assert.ok(c.getChannels().includes(agent));
  await c.removeAllChannels();
  c.disconnect();
});

test('a view mounted, cleaned up and mounted again (development) can follow at once', async () => {
  const c = client();
  const first = follow(ownChannel(c, 'comments:canvas-1'));
  c.removeChannel(first);
  assert.doesNotThrow(() => follow(ownChannel(c, 'comments:canvas-1')));
  await c.removeAllChannels();
  c.disconnect();
});
