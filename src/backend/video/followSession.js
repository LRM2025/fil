/* Following your voice, for the teleprompter (Prompter.jsx's useFollow),
   out of React: Fil's sessions (server/prompter.js: 15 minutes at most) heard
   by ElevenLabs Scribe (scribeLive.js listen). One is ended when it's stopped
   or the page goes; the next starts a little before its 15 minutes are up. Kept
   (`keep`, as Learn has it), it starts as its sound first goes and is kept
   through pauses and hides, sending nothing then (only the sound sent is paid
   for). ElevenLabs closes a socket sent nothing for 15 seconds, so the next
   Start hears with a new socket in the same session ('idle' between, quietly),
   or with a new session once its 15 minutes are up; a recorder's take paused
   (P) is heard again so too as it carries on. */

// The next session, this many seconds before one's 15 minutes are up.
const AHEAD = 20;

/** A session following your voice through `api(op, payload, opts)`, heard
    with `listen` from microphone `track`, its sound going from the start
    when `send`: `onWords(text)` as it hears, `onState({ s: 'starting' |
    'on' | 'idle' | 'failed', note })` as that changes. Its `send(yes)`,
    `use(track)`, `anew()` (heard afresh, what was heard before left
    behind, in the same session), `gone()` (the page going: ended as it
    goes) and `stop()`. `hear`: more for `listen` (a take's words checked:
    `timed`, `verbatim`, `onPartial`, `onCommit`), its callbacks heard from the
    socket now only, each commit told the session's sound sent before that
    socket (`base`, seconds) and when its first sound came (`started`,
    performance.now()). Its `seconds()` is the sound sent so far, and `flush()`
    has what's still being said heard whole. */
export function followSession({
  api,
  listen,
  track,
  send = false,
  keep = false,
  onWords,
  onState,
  hear: more = {},
  uuid = () => crypto.randomUUID(),
}) {
  let off = false,
    busy = false,
    sending = !!send,
    mic = track;
  // The session now: { job, at (when it started), block, sent (its sound
  // before this socket), live (its socket, while there's one) }.
  let cur = null;
  const say = (s, note = '') => !off && onState?.({ s, note });
  const secs = (s) => s.sent + (s.live?.seconds() || 0);
  const end = (s, keepalive = false) => {
    if (!s || s.over) return;
    s.over = true;
    const seconds = Math.round(secs(s) * 10) / 10;
    s.live?.stop();
    api('end', { job: s.job, seconds }, { keepalive }).catch(() => {});
  };
  // Session `s` heard with token `token`.
  const hear = (s, token) => {
    const now = () => !off && cur === s && s.live === live;
    const live = listen({
      track: mic,
      token,
      timed: !!more.timed,
      verbatim: !!more.verbatim,
      onPartial: more.onPartial && ((t) => now() && more.onPartial(t)),
      onCommit:
        more.onCommit &&
        ((c) =>
          now() &&
          more.onCommit({
            ...c,
            base: s.sent,
            started: live.started?.() || 0,
          })),
      onWords: (t) => !off && cur === s && s.live === live && onWords?.(t),
      onOpen: () => cur === s && s.live === live && say('on'),
      onTrouble: (m, { idle } = {}) => {
        if (off || cur !== s || s.live !== live) return;
        // Closed for want of sound (paused): heard again as it goes.
        if (idle) {
          s.sent += live.seconds();
          s.live = null;
          say('idle');
          if (sending) wake();
          return;
        }
        end(s);
        cur = null;
        say('failed', m);
      },
    });
    s.live = live;
    live.send(sending);
  };
  const begin = async () => {
    const job = uuid();
    const at = Date.now();
    const r = await api('start', { job });
    if (off) {
      api('end', { job, seconds: 0 }).catch(() => {});
      return null;
    }
    const s = { job, at, block: r.block, sent: 0, live: null };
    hear(s, r.token);
    return s;
  };
  // Heard (again): the session's socket, else a new session.
  const wake = () => {
    if (off || busy || cur?.live) return;
    busy = true;
    const s = cur;
    if (!s) say('starting');
    (async () => {
      if (s) {
        try {
          const r = await api('resume', { job: s.job });
          if (!off && cur === s && !s.over) hear(s, r.token);
          return;
        } catch {
          // Its 15 minutes are up (or it ended): a new one.
          if (off) return;
          end(s);
          cur = null;
          say('starting');
        }
      }
      const got = await begin();
      if (got) cur = got;
    })().then(
      () => (busy = false),
      (e) => {
        busy = false;
        say('failed', e?.message || 'It couldn’t start.');
      },
    );
  };
  // A little before its 15 minutes are up: the next session, or (kept,
  // paused) settled, the next Start starting another.
  const tick = () => {
    const s = cur;
    if (
      off ||
      busy ||
      !s ||
      s.block - Math.max(secs(s), (Date.now() - s.at) / 1000) > AHEAD
    )
      return;
    if (keep && !(sending && s.live)) {
      end(s);
      cur = null;
      say('idle');
      return;
    }
    if (!s.live) return;
    busy = true;
    begin().then(
      (got) => {
        busy = false;
        if (!got || off) return;
        cur = got;
        setTimeout(() => end(s), 1500);
      },
      () => {
        /* this one runs on to its end, then it scrolls at your speed */
        busy = false;
      },
    );
  };
  const timer = setInterval(tick, 2000);
  if (!keep || sending) wake();
  return {
    /** Its sound sent from now (`yes`), or held back. */
    send(yes) {
      const again = !!yes && !sending;
      sending = !!yes;
      cur?.live?.send(sending);
      if (again && (keep || (cur && !cur.live))) wake();
    },
    /** Heard afresh from now (a new take, in the teleprompter's Learn): a
        new socket in the same session, ready before its sound goes, so
        the words heard last are only the ones said since. */
    anew() {
      if (off) return;
      const s = cur;
      if (s?.live) {
        s.sent += s.live.seconds();
        s.live.stop();
        s.live = null;
      }
      wake();
    },
    /** The sound sent so far, in seconds. */
    seconds: () => (cur ? secs(cur) : 0),
    /** What's still being said heard whole now (listen's flush). */
    flush: (wait) => cur?.live?.flush?.(wait) || Promise.resolve(),
    /** Another microphone heard (one switched). */
    use(next) {
      if (!next) return;
      mic = next;
      cur?.live?.use(next);
    },
    gone() {
      end(cur, true);
      cur = null;
    },
    stop() {
      if (off) return;
      end(cur);
      cur = null;
      off = true;
      clearInterval(timer);
    },
  };
}
