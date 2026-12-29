/* Audio generation: voiceover, sound effects and music. Every provider here
   answers one request with the finished file, so runs go on in
   the background. Keys stay on the server.

   ElevenLabs (elevenlabs.io/docs, `xi-api-key`): text to speech (v3, v4,
   v4 Turbo and Multilingual v2), sound effects and Eleven Music. OpenAI:
   /v1/audio/speech. xAI (docs.x.ai): /v1/tts. Google (Gemini API,
   `x-goog-api-key`): Gemini TTS and Lyria, both through generateContent. */

import { keyFor } from './keys.js';
import { AUDIO_USD, songUsd, voicePerChar } from './models.js';

const ELEVEN = 'https://api.elevenlabs.io/';
// ElevenLabs' speech models, all on text-to-speech with the same voices.
const ELEVEN_VOICES = [
  'eleven_v3',
  'eleven_v4',
  'eleven_v4_turbo',
  'eleven_multilingual_v2',
];
const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta/';
const MAX_BYTES = 100 * 1024 * 1024;
const LONG = 10 * 60 * 1000;

async function readError(response, who) {
  const data = await response.json().catch(() => ({}));
  const raw =
    data.detail?.message ??
    data.detail ??
    data.error?.message ??
    data.error ??
    data.message;
  const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
  const e = new Error(
    `${who} rejected the request (${response.status})` +
      (detail ? `: ${detail}` : '.'),
  );
  e.status = response.status;
  return e;
}

/** A provider answer that is the audio file itself. */
async function audioBody(response, who, fallback = 'audio/mpeg') {
  if (!response.ok) throw await readError(response, who);
  const mime = (response.headers.get('content-type') || fallback).split(';')[0];
  if (!/^audio\//.test(mime)) throw new Error(`${who} returned no audio.`);
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.byteLength) throw new Error(`${who} returned no audio.`);
  if (data.byteLength > MAX_BYTES) throw new Error('The audio is too large.');
  return { data, mime: mime === 'audio/mp3' ? 'audio/mpeg' : mime };
}

const eleven = (path, body) =>
  fetch(ELEVEN + path, {
    method: 'POST',
    headers: {
      'xi-api-key': keyFor('elevenlabs'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LONG),
    redirect: 'error',
  });

/** The request each audio model sends: a path and a JSON body. */
export function audioRequest({
  model,
  kind,
  prompt,
  voice,
  dur,
  loop,
  influence,
}) {
  const mp3 = '?output_format=mp3_44100_128';
  if (ELEVEN_VOICES.includes(model))
    return {
      provider: 'elevenlabs',
      path: `v1/text-to-speech/${encodeURIComponent(voice)}${mp3}`,
      body: { text: prompt, model_id: model },
    };
  if (/^eleven_text_to_sound_/.test(model))
    return {
      provider: 'elevenlabs',
      path: `v1/sound-generation${mp3}`,
      body: {
        text: prompt,
        model_id: model,
        duration_seconds: dur,
        prompt_influence: influence ?? 0.3,
        loop: !!loop,
      },
    };
  if (kind === 'music' && model.startsWith('music_'))
    return {
      provider: 'elevenlabs',
      path: `v1/music${mp3}`,
      body: { prompt, model_id: model, music_length_ms: dur * 1000 },
    };
  if (model === 'gpt-4o-mini-tts')
    return {
      provider: 'openai',
      path: 'v1/audio/speech',
      body: { model, input: prompt, voice, response_format: 'mp3' },
    };
  // xAI names no model: one endpoint, the voice, and the language, here
  // detected from the text. MP3 at xAI's default 24 kHz and 128 kbps.
  if (model === 'grok-tts')
    return {
      provider: 'xai',
      path: 'v1/tts',
      body: {
        text: prompt,
        voice_id: String(voice || 'Eve').toLowerCase(),
        language: 'auto',
        output_format: { codec: 'mp3', sample_rate: 24000, bit_rate: 128000 },
      },
    };
  if (kind === 'voice')
    return {
      provider: 'google',
      path: `models/${model}:generateContent`,
      body: {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
          },
        },
      },
    };
  if (kind === 'music')
    return {
      provider: 'google',
      path: `models/${model}:generateContent`,
      body: {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['AUDIO', 'TEXT'] },
      },
    };
  throw new Error('This model is not available.');
}

/** Raw 16-bit PCM (Gemini's L16) as a WAV file. */
export function pcmToWav(pcm, rate = 24000, channels = 1) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** The audio part of a Gemini answer, as a file. */
export function geminiAudio(data) {
  const parts = data.candidates?.[0]?.content?.parts || [];
  const part = parts.find((p) => /^audio\//.test(p.inlineData?.mimeType || ''));
  if (!part) {
    const e = new Error(
      'Google returned no audio. Its safety filters may have blocked this prompt.',
    );
    e.blocked = true;
    throw e;
  }
  const bytes = Buffer.from(part.inlineData.data, 'base64');
  const mime = part.inlineData.mimeType.toLowerCase();
  // Streaming and older models send headerless 16-bit PCM.
  if (/^audio\/(l16|pcm)/.test(mime)) {
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
    return { data: pcmToWav(bytes, rate), mime: 'audio/wav' };
  }
  return {
    data: bytes,
    mime: /wav/.test(mime)
      ? 'audio/wav'
      : mime === 'audio/mp3'
        ? 'audio/mpeg'
        : mime,
  };
}

/** Runs an audio job: returns its file and what it cost, in USD. */
export async function audioRun(input) {
  const req = audioRequest(input);
  const chars = input.prompt.length;
  if (req.provider === 'elevenlabs') {
    const file = await audioBody(
      await eleven(req.path, req.body),
      'ElevenLabs',
    );
    const usd =
      input.kind === 'voice'
        ? chars * voicePerChar(input.model)
        : ((input.dur || 0) / 60) *
          (input.kind === 'sfx'
            ? AUDIO_USD.sfxPerMinute
            : AUDIO_USD.musicPerMinute);
    return { files: [file], usage: { usd } };
  }
  if (req.provider === 'openai') {
    const response = await fetch('https://api.openai.com/' + req.path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyFor('openai')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(LONG),
      redirect: 'error',
    });
    const file = await audioBody(response, 'OpenAI');
    return {
      files: [file],
      usage: { usd: chars * AUDIO_USD.openaiVoicePerChar },
    };
  }
  if (req.provider === 'xai') {
    // The answer is the audio itself; xAI reports no cost, so the run
    // costs its list price.
    const response = await fetch('https://api.x.ai/' + req.path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyFor('xai')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(LONG),
      redirect: 'error',
    });
    const file = await audioBody(response, 'xAI');
    return {
      files: [file],
      usage: { usd: chars * AUDIO_USD.grokVoicePerChar },
    };
  }
  const response = await fetch(GOOGLE + req.path, {
    method: 'POST',
    headers: {
      'x-goog-api-key': keyFor('google'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(req.body),
    signal: AbortSignal.timeout(LONG),
    redirect: 'error',
  });
  if (!response.ok) throw await readError(response, 'Google');
  const data = await response.json();
  const file = geminiAudio(data);
  let usd;
  if (input.kind === 'music') usd = songUsd(input.model);
  else {
    const u = data.usageMetadata || {};
    const g = AUDIO_USD.gemini;
    usd =
      u.candidatesTokenCount != null
        ? (Number(u.promptTokenCount) || 0) * g.input +
          Number(u.candidatesTokenCount) * g.audio
        : undefined;
  }
  return { files: [file], usage: usd != null ? { usd } : undefined };
}
