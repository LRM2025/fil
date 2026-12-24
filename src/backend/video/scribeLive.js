/* What's said, heard as it's said, for the teleprompter (Prompter.jsx):
   a microphone's sound sent to ElevenLabs Scribe v2 Realtime over its
   WebSocket with a single-use token from Fil's server (server/prompter.js:
   the key stays there), 16 kHz 16-bit PCM in tenths of a second, and the
   words it hears coming back as they're said (partial, then committed at a
   pause). Only the sound sent is billed, so it counts it. ElevenLabs
   closes a socket sent nothing for 15 seconds (held back, as the teleprompter
   is while it's paused): told as idle. (Its context, previous_text, made the
   words come back seconds apart: not sent.) */

const SOCKET = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime';
const RATE = 16000;
// A tenth of a second a message.
const CHUNK = RATE / 10;
// The words heard last kept to match (committed ones before the partial).
const KEEP = 40;
// Closed this long after it last sent sound: closed for want of it
// (ElevenLabs waits 15 seconds).
const IDLE = 10_000;
// `timed` keeps this much sound (tenths) heard before the socket opens, and
// send it as it does, so the first words aren't lost.
const EARLY = 60;

// Turns the microphone's sound into 16 kHz PCM16 in the audio thread:
// smoothed (one pole, against aliasing), then resampled.
const WORKLET = `
class FilPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / ${RATE};
    this.a = 1 - Math.exp((-2 * Math.PI * 7000) / sampleRate);
    this.y = 0;
    this.last = 0;
    this.pos = 0;
    this.out = new Int16Array(${CHUNK});
    this.k = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const s = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) s[i] = this.y += this.a * (ch[i] - this.y);
    for (; this.pos < ch.length; this.pos += this.step) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = i < 0 ? this.last : s[i];
      const b = i + 1 < s.length ? s[i + 1] : s[i];
      const v = Math.max(-1, Math.min(1, a + (b - a) * f));
      this.out[this.k++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (this.k === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(${CHUNK});
        this.k = 0;
      }
    }
    this.pos -= ch.length;
    this.last = s[s.length - 1];
    return true;
  }
}
registerProcessor('fil-pcm16', FilPcm);
`;
let workletUrl = null;

function base64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000)
    s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Hears microphone `track` (a MediaStreamTrack, read and left as it is:
    a muted one is heard as silence) with token `token`, from when
    `send(true)` lets its sound go: `onWords(text)` with the words heard
    last, as they change; `onTrouble(message, { idle })` once, when it
    stops by itself (`idle`: closed for want of sound). Its `use(track)`
    hears another (a microphone switched), `seconds()` is the sound sent so
    far, `stop()`. `language`: ISO 639-1, else Scribe tells. `timed` asks for
    each word's time and language and leaves out ums and ahs: `onPartial(text)`
    with what's being said, `onCommit({ text, words, sent, language })` with
    each stretch heard whole, its words [{ text, start, end }] timed from the
    socket's first sound (null when Scribe gave none), `sent` the sound sent by
    then and `language` what Scribe heard it in (ISO 639, or null). `verbatim`
    (a take's words checked, Recorder.jsx) keeps the ums and ahs. Its `flush()`
    has what's still being said heard whole (a take stopped). */
export function listen({
  track,
  token,
  language,
  onWords,
  onTrouble,
  onOpen,
  timed = false,
  verbatim = false,
  onPartial,
  onCommit,
}) {
  let ws = null,
    ctx = null,
    node = null,
    source = null,
    on = false,
    done = false,
    sent = 0,
    // When it last sent sound (or opened).
    last = 0,
    committed = [],
    partial = '',
    // A committed stretch waiting for its timed words (`timed`), and the
    // last one timed before its plain commit came.
    waiting = null,
    early = null,
    // Sound heard before the socket opened (`timed`).
    queued = [],
    // A flush waiting for what's being said to be heard whole.
    flushed = null,
    // When its first sound to send came (performance.now()), 0 till then.
    first = 0;
  const trouble = (message, idle = false) => {
    if (done) return;
    stop();
    onTrouble?.(message, { idle });
  };
  const words = () =>
    [...committed, ...partial.split(/\s+/).filter(Boolean)]
      .slice(-KEEP)
      .join(' ');
  const q = new URLSearchParams({
    model_id: 'scribe_v2_realtime',
    token,
    audio_format: 'pcm_16000',
    commit_strategy: 'vad',
    ...(language ? { language_code: language } : {}),
    ...(timed
      ? {
          include_timestamps: 'true',
          include_language_detection: 'true',
          ...(verbatim ? {} : { no_verbatim: 'true' }),
        }
      : {}),
  });
  // A stretch heard whole, timed or (Scribe gave no times) not.
  const commit = (text, words = null, language = null) => {
    waiting = null;
    if (String(text || '').trim())
      onCommit?.({ text: String(text).trim(), words, sent, language });
    if (flushed && !partial) flushed();
  };
  try {
    ws = new WebSocket(`${SOCKET}?${q}`);
  } catch (e) {
    queueMicrotask(() => trouble(e?.message || 'It couldn’t connect.'));
    return { send() {}, seconds: () => 0, stop };
  }
  const chunk = (buf) => {
    ws.send(
      JSON.stringify({
        message_type: 'input_audio_chunk',
        audio_base_64: base64(buf),
        commit: false,
        sample_rate: RATE,
      }),
    );
    sent += 0.1;
    last = Date.now();
  };
  ws.onopen = () => {
    last = Date.now();
    if (done) return;
    for (const buf of queued.splice(0)) chunk(buf);
    onOpen?.();
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const t = m.message_type;
    if (t === 'partial_transcript') {
      if (waiting != null) commit(waiting);
      partial = m.text || '';
      onWords?.(words());
      onPartial?.(partial);
    } else if (t === 'committed_transcript') {
      committed = [
        ...committed,
        ...String(m.text || '')
          .split(/\s+/)
          .filter(Boolean),
      ].slice(-KEEP);
      partial = '';
      onWords?.(words());
      // (Its timed words follow it, when asked for: once.)
      if (waiting != null) commit(waiting);
      if (!timed) commit(m.text);
      else if (early != null && early === (m.text || '')) early = null;
      else waiting = m.text || '';
    } else if (t === 'committed_transcript_with_timestamps') {
      if (!timed) return;
      const timedWords = (m.words || [])
        .filter((w) => w?.type !== 'spacing' && String(w?.text || '').trim())
        .map((w) => ({
          text: String(w.text).trim(),
          start: +w.start || 0,
          end: +w.end || +w.start || 0,
        }));
      if (waiting == null) early = m.text || '';
      commit(m.text ?? waiting, timedWords, m.language_code || null);
    } else if (t === 'insufficient_audio_activity')
      trouble('It heard nothing for a while.', true);
    else if (t && t !== 'session_started' && t !== 'warning' && m.error)
      trouble(
        t === 'quota_exceeded'
          ? 'ElevenLabs is out of quota.'
          : t === 'auth_error'
            ? 'Its session ran out.'
            : String(m.error).slice(0, 160),
      );
  };
  const idle = () => last > 0 && Date.now() - last >= IDLE;
  ws.onerror = () => trouble('The connection to ElevenLabs dropped.', idle());
  ws.onclose = (e) =>
    !done &&
    trouble(
      e.reason === 'session_time_limit_exceeded'
        ? 'Its session ran out.'
        : 'The connection to ElevenLabs closed.',
      e.reason !== 'session_time_limit_exceeded' && idle(),
    );

  (async () => {
    try {
      ctx = new AudioContext();
      if (!workletUrl)
        workletUrl = URL.createObjectURL(
          new Blob([WORKLET], { type: 'text/javascript' }),
        );
      await ctx.audioWorklet.addModule(workletUrl);
      if (done) return;
      node = new AudioWorkletNode(ctx, 'fil-pcm16');
      node.port.onmessage = (e) => {
        if (!on || done) return;
        first ||= performance.now();
        if (ws?.readyState === 1) return chunk(e.data);
        if (timed && ws?.readyState === 0)
          queued = [...queued, e.data].slice(-EARLY);
      };
      // Pulled only while it's heard: silently, through a muted gain.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source = ctx.createMediaStreamSource(new MediaStream([track]));
      source.connect(node);
      node.connect(mute).connect(ctx.destination);
      await ctx.resume().catch(() => {});
    } catch (e) {
      trouble(e?.message || 'The microphone couldn’t be heard.');
    }
  })();

  function stop() {
    if (done) return;
    done = true;
    flushed?.();
    try {
      ws?.close();
    } catch {
      /* closed */
    }
    source?.disconnect();
    node?.port.close();
    ctx?.close().catch(() => {});
  }
  return {
    /** Its sound sent from now (`yes`), or held back. */
    send: (yes) => (on = !!yes),
    use(next) {
      if (!next || next === track) return;
      track = next;
      if (!ctx || !node || done) return;
      source?.disconnect();
      source = ctx.createMediaStreamSource(new MediaStream([track]));
      source.connect(node);
    },
    seconds: () => sent,
    /** When its first sound to send came (performance.now(), a tenth of a
        second's sound after it starts), 0 till then. */
    started: () => first,
    /** What's still being said heard whole now: a moment of quiet sent and
        committed. Resolves once its words are in, or after `wait` ms; at
        once when nothing's waiting. */
    flush(wait = 2500) {
      if (done || ws?.readyState !== 1 || (!partial && waiting == null))
        return Promise.resolve();
      return new Promise((resolve) => {
        const t = setTimeout(() => flushed?.(), wait);
        flushed = () => {
          clearTimeout(t);
          flushed = null;
          resolve();
        };
        const quiet = new Int16Array(CHUNK).buffer;
        for (let k = 0; k < 3; k++)
          ws.send(
            JSON.stringify({
              message_type: 'input_audio_chunk',
              audio_base_64: base64(quiet),
              commit: k === 2,
              sample_rate: RATE,
            }),
          );
        sent += 0.3;
      });
    },
    stop,
  };
}
