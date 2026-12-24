import test from 'node:test';
import assert from 'node:assert/strict';
import { newAnswers, stillReading } from '../../src/backend/chatAnswers.js';

const FRESH = 'fresh-chat',
  LATEST = 'latest-chat';
const answer = (id) => ({ id: 'm-' + id, role: 'user', made: { answer: id } });
const OLD = [
  answer('temple'),
  { id: 'r1', role: 'assistant', made: null },
  answer('diorama'),
];

function play(renders) {
  let seen = null;
  const shown = [];
  for (const r of renders) {
    const [now, fresh] = newAnswers(
      seen,
      r.chat,
      r.messages,
      stillReading(r.chat, r.read),
    );
    seen = now;
    shown.push(...fresh);
  }
  return shown;
}

test('a chat is still being read until it is the one read, the moment it opens too', () => {
  assert.equal(stillReading(null, null), false);
  assert.equal(stillReading(FRESH, null), true);
  assert.equal(stillReading(FRESH, FRESH), false);
  assert.equal(stillReading(LATEST, FRESH), true);
  assert.equal(stillReading(LATEST, LATEST), false);
});

test('the latest chat opening as the canvas loads brings none of its answers into view', () => {
  const shown = play([
    { chat: FRESH, messages: [], read: null },
    { chat: FRESH, messages: [], read: FRESH },
    { chat: LATEST, messages: [], read: FRESH },
    { chat: LATEST, messages: OLD, read: LATEST },
  ]);
  assert.deepEqual(shown, []);
});

test('before, that render counted every answer the latest chat held as new', () => {
  let seen = null;
  const shown = [];
  for (const [chat, messages, loading] of [
    [FRESH, [], false],
    [LATEST, [], false],
    [LATEST, OLD, false],
  ]) {
    const [now, fresh] = newAnswers(seen, chat, messages, loading);
    seen = now;
    shown.push(...fresh);
  }
  assert.deepEqual(shown, ['temple', 'diorama']);
});

test('an answer placed after the chat opens comes into view, once', () => {
  const placed = [...OLD, answer('lanterns')];
  const shown = play([
    { chat: LATEST, messages: OLD, read: LATEST },
    { chat: LATEST, messages: placed, read: LATEST },
    { chat: LATEST, messages: placed, read: LATEST },
  ]);
  assert.deepEqual(shown, ['lanterns']);
});

test('picking another chat brings none of its answers into view, nor coming back', () => {
  const other = [answer('cover')];
  const shown = play([
    { chat: LATEST, messages: OLD, read: LATEST },
    { chat: 'other', messages: OLD, read: LATEST },
    { chat: 'other', messages: other, read: 'other' },
    { chat: LATEST, messages: other, read: 'other' },
    { chat: LATEST, messages: OLD, read: LATEST },
  ]);
  assert.deepEqual(shown, []);
});
