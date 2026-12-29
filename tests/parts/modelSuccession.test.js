import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODELS,
  creditsFor,
  currentModel,
  defaultModel,
  modelFor,
  settingsFor,
  tokenUsd,
} from '../../server/models.js';
import { UNSHAPED, shaped, usageOf } from '../../server/anthropic.js';
import { startModelFor } from '../../src/backend/lastModels.js';
import { agentModel, agentModelName } from '../../src/backend/agentModels.js';
import { AGENT_MODELS } from '../../server/deckChat.js';
import { CHAT_MODELS } from '../../server/chat.js';

test('every retired model names a current one of its medium, by the same maker', () => {
  for (const [medium, list] of Object.entries(MODELS))
    for (const m of list.filter((x) => x.retired)) {
      const next = modelFor(medium, m.retired);
      assert.equal(next.id, m.retired, `${m.id} → ${m.retired}`);
      assert.equal(
        next.retired,
        undefined,
        `${m.id}’s successor is retired too`,
      );
      assert.equal(currentModel(m.id), next.id);
      // (OpenAI has no speech from text to follow its own, and Kling moved
      // from Higgsfield to its own API.)
      if (!['openai-tts', 'kling-3-pro'].includes(m.id))
        assert.equal(next.provider, m.provider, m.id);
      // Its node still opens and still has a price.
      assert.ok(creditsFor(m, { chars: 1000 }) > 0, m.id);
    }
  assert.equal(currentModel('claude-sonnet-5-6'), 'claude-sonnet-5-6');
  assert.equal(currentModel('nothing-like-it'), 'nothing-like-it');
  assert.equal(currentModel(undefined), undefined);
});

test('the newest Claude, GPT and Gemini are listed, and the default is current', () => {
  const listed = MODELS.code.filter((m) => !m.retired).map((m) => m.id);
  for (const id of [
    'claude-opus-5-6',
    'claude-sonnet-5-6',
    'claude-fable-5-2',
    'gpt-6.3-astra',
    'gpt-6.2-sol',
    'gemini-4-carbon',
    'gemini-helium',
  ])
    assert.ok(listed.includes(id), id);
  for (const id of [
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-fable-5-1',
    'gpt-6-astra',
    'gpt-6.1-sol',
    'gemini-4-argon',
    'gemini-3.8-flash',
  ])
    assert.ok(!listed.includes(id), id);
  for (const medium of Object.keys(MODELS))
    assert.ok(!defaultModel(medium).retired, medium);
  assert.equal(
    tokenUsd('claude-opus-5-6', {
      input: 1e6,
      cached: 1e6,
      cacheWrite: 1e6,
      output: 1e6,
    }),
    29.2,
  );
});

test('a model used last, picked in a chat or sent by an open page is its successor now', () => {
  assert.equal(
    startModelFor('code', { last: 'claude-opus-5-5' }).id,
    'claude-opus-5-6',
  );
  assert.equal(
    startModelFor('image', { last: 'gpt-image-2.5-sunburst' }).id,
    'gpt-image-2.6-sunburst',
  );
  const claudes = [
    ['claude-sonnet-5-6', 'Sonnet 5.6'],
    ['claude-opus-5-6', 'Opus 5.6'],
  ];
  assert.equal(agentModel('claude-opus-5-5', claudes), 'claude-opus-5-6');
  assert.equal(agentModel('claude-sonnet-5-5', claudes), 'claude-sonnet-5-6');
  // An older reply keeps the name of the model that wrote it.
  assert.equal(agentModelName('claude-opus-5-5', claudes), 'Opus 5.5');
  for (const list of [AGENT_MODELS, CHAT_MODELS])
    for (const id of ['claude-sonnet-5-5', 'claude-opus-5-5'])
      assert.ok(list.includes(currentModel(id)), id);
});

test('OpenAI’s voices read until its last day, then on Gemini’s', (t) => {
  const tts = modelFor('audio', 'openai-tts');
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 5, 23) });
  assert.equal(tts.runsAs, undefined);
  t.mock.timers.setTime(Date.UTC(2027, 0, 6));
  assert.deepEqual(tts.runsAs, { model: 'gemini-tts', set: {} });
  assert.equal(
    creditsFor(tts, { chars: 1000 }),
    creditsFor(modelFor('audio', 'gemini-tts'), { chars: 1000 }),
  );
});

test('Gemini Omni takes a length, 10 seconds unless picked', () => {
  const omni = modelFor('video', 'gemini-omni-flash');
  assert.equal(settingsFor(omni, {}).dur, 10);
  assert.equal(settingsFor(omni, { dur: 5 }).dur, 5);
  assert.ok(creditsFor(omni, { dur: 5 }) < creditsFor(omni, {}));
});

test('a reply out of shape is asked for once more, both paid for; twice is an error with its usage', async () => {
  const bad = {
    stop_reason: UNSHAPED,
    content: [],
    usage: {
      input_tokens: 10,
      output_tokens: 5,
      cache_creation: { ephemeral_1h_input_tokens: 3 },
    },
  };
  const good = {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: '{}' }],
    usage: { input_tokens: 10, output_tokens: 7 },
  };
  const asked = (...replies) => {
    const calls = [];
    return {
      calls,
      create: shaped(
        async (body) => (calls.push(body), replies[calls.length - 1]),
      ),
    };
  };
  const once = asked(good);
  assert.equal(await once.create({ model: 'm' }), good);
  assert.equal(once.calls.length, 1);
  const twice = asked(bad, good);
  const out = await twice.create({ model: 'm' });
  assert.equal(twice.calls.length, 2);
  assert.equal(twice.calls[0], twice.calls[1]);
  assert.equal(out.content, good.content);
  assert.equal(out.usage.input_tokens, 20);
  assert.equal(out.usage.output_tokens, 12);
  assert.equal(out.usage.cache_creation.ephemeral_1h_input_tokens, 3);
  const never = asked(bad, bad);
  await assert.rejects(
    never.create({ model: 'm' }),
    (e) =>
      e.safe && /wrong shape/.test(e.message) && e.usage.output_tokens === 10,
  );
  assert.equal(never.calls.length, 2);
  // A stream is the caller's to ask again.
  const stream = {};
  assert.equal(shaped(() => stream)({ stream: true }), stream);
  assert.deepEqual(usageOf(undefined, { input_tokens: 2 }), {
    input_tokens: 2,
  });
});
