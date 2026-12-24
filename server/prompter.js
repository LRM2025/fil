/* The teleprompter following your voice (src/backend/video/Prompter.jsx), and
   a take's words checked as it records (TakeWords.jsx): the page sends its
   microphone to ElevenLabs Scribe v2 Realtime (scribeLive.js) with a pass
   from here that opens one socket, so your key stays here. A session lasts
   15 minutes at most. What it cost, by the sound the page says it sent and
   never more than the time it's been going, is kept for Settings › Usage. */

import { hasKey, keyFor, missingKey } from './keys.js';
import { helperCost } from './helperRuns.js';
import {
  PROMPTER_BLOCK,
  PROMPTER_USD_HOUR,
} from '../src/backend/video/prompter.js';

const TOKEN = 'https://api.elevenlabs.io/v1/single-use-token/realtime_scribe';
// The passes one session may have (a new one each time it hears again after
// a pause): one every 15 seconds of its 15 minutes.
const PASSES = PROMPTER_BLOCK / 15;
const ID = /^[0-9a-f-]{36}$/i;
const KINDS = {
  prompter: 'Following your voice',
  takes: 'Checking a take’s words',
};
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });

// Sessions going now: { kind, at, passes, late (ends it if the page never does) }.
const going = new Map();

async function pass() {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'xi-api-key': keyFor('elevenlabs') },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.token !== 'string')
    throw fail(
      `ElevenLabs couldn’t start listening (${res.status}). Try again.`,
      502,
    );
  return data.token;
}

async function end(id, seconds) {
  const s = going.get(id);
  if (!s) return;
  going.delete(id);
  clearTimeout(s.late);
  const heard = Math.min(
    Math.max(0, Number(seconds) || 0),
    (Date.now() - s.at) / 1000 + 5,
    PROMPTER_BLOCK,
  );
  await helperCost(s.kind, {
    model: 'scribe-v2-realtime',
    usd: (heard / 3600) * PROMPTER_USD_HOUR,
  });
}

/** Answers `body`: `op` 'start' begins session `job` ({ token, block }),
    'resume' hears it again after a pause ({ token, block }), and 'end' ends
    it after `seconds` of sound. */
export async function prompterRequest({ op, job, kind = 'prompter', seconds }) {
  if (!ID.test(job || '') || !Object.hasOwn(KINDS, kind))
    throw fail('Invalid teleprompter request.');
  if (op === 'end') {
    await end(job, seconds);
    return { ended: true };
  }
  if (!hasKey('elevenlabs')) throw missingKey('elevenlabs', KINDS[kind]);
  if (op === 'resume') {
    const s = going.get(job);
    if (!s || s.passes >= PASSES) throw fail('That session ended.', 409);
    s.passes++;
    return { token: await pass(), block: PROMPTER_BLOCK };
  }
  if (op !== 'start') throw fail('Invalid teleprompter request.');
  if (going.has(job)) throw fail('That session started already.', 409);
  const token = await pass();
  const late = setTimeout(
    () => end(job, PROMPTER_BLOCK),
    (PROMPTER_BLOCK + 60) * 1000,
  );
  late.unref?.();
  going.set(job, { kind, at: Date.now(), passes: 1, late });
  return { token, block: PROMPTER_BLOCK };
}
