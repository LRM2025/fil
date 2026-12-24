import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { pausesOf } from './prompter.js';
import { listen } from './scribeLive.js';
import { followSession } from './followSession.js';

/* The teleprompter's reading, for its panel in the recorders
   (Prompter.jsx): following your voice through a session
   (followSession.js), the script's words laid out, scrolled smoothly to
   the reading line frame by frame (at a speed, or where the voice is),
   the words read dimmed and the last one heard lit, and put somewhere by
   hand (a word tapped, the wheel). */

// Where the eyes go: this far down its view.
const READ_AT = 0.28;
// With eye contact on: this many lines down from its top, just under the
// camera, whatever its height (a line moves up a line as it's read, so it
// stays in sight to its last word).
export const EYES_READ_LINES = 0.8;

const OFF = { s: 'off', note: '' };
/** A session following your voice (want: following on, the take on its
    way; `keep`: kept through pauses, followSession.js)
    through `api`, hearing `track`, while `send` its sound goes:
    { s: 'off' | 'starting' | 'on' | 'idle' | 'failed', note }. One started
    is ended (settled at the sound sent) when the take stops, following's
    turned off, or the page goes; the next starts before its 15 minutes
    run out. Its `anew()` hears it afresh (followSession's). */
export function useFollow({ want, send, keep = false, track, api, onWords }) {
  const [st, setSt] = useState(OFF);
  const heard = useRef(onWords);
  heard.current = onWords;
  const now = useRef(null);
  const trackNow = useRef(track);
  trackNow.current = track;
  const sendNow = useRef(send);
  sendNow.current = send;
  const on = !!(want && track && api);
  useEffect(() => {
    if (!on) return undefined;
    const f = followSession({
      api,
      listen,
      keep,
      track: trackNow.current,
      send: sendNow.current,
      onWords: (t) => heard.current?.(t),
      onState: setSt,
    });
    now.current = f;
    const gone = () => f.gone();
    window.addEventListener('pagehide', gone);
    return () => {
      window.removeEventListener('pagehide', gone);
      f.stop();
      now.current = null;
      setSt(OFF);
    };
  }, [on, api, keep]);
  // Its sound goes only while the take records (kept: heard again as it
  // starts again).
  useEffect(() => now.current?.send(send), [send]);
  // A microphone switched: heard instead.
  useEffect(() => now.current?.use(track), [track]);
  const anew = useCallback(() => now.current?.anew(), []);
  return on ? { ...st, anew } : OFF;
}

/** The script's reading in view `view`, its words in column `col` (both
    refs), the reader at `at` (a ref: the next word to read, fractional
    while it scrolls at a speed): laid out as `script` (prompter.js
    scriptOf's, of `text`) is at `size` and `width`, scrolled while `run`
    (at `wpm` while `fixed`, holding a moment at each new paragraph and
    part, prompter.js pausesOf; else wherever `at` is put), back to where a
    take started when the recorder's `phase` goes back to 'setup' after
    one. `editing`: its script being written instead;
    `readLines`: how many lines down the view the reading line is, in place
    of READ_AT. Returns { redraw, onWheel, onPick }. */
export function usePrompterScroll({
  view,
  col,
  at,
  script,
  text,
  size,
  width,
  wpm,
  run,
  fixed,
  phase,
  editing = false,
  readLines = null,
}) {
  const n = script.words.length;
  const lay = useRef(null);
  const [, redraw] = useState(0);
  const runRef = useRef(run);
  runRef.current = run;
  const fixedRef = useRef(fixed);
  fixedRef.current = fixed;
  const linesRef = useRef(readLines);
  linesRef.current = readLines;
  const wpmRef = useRef(wpm);
  wpmRef.current = wpm;
  const nRef = useRef(n);
  nRef.current = n;
  // At a speed, it holds a moment at each new paragraph and part.
  const pauses = useMemo(() => pausesOf(script), [script]);
  const pausesRef = useRef(pauses);
  pausesRef.current = pauses;

  // A new script starts at the top.
  useEffect(() => {
    at.current = 0;
  }, [text]);
  // A take starts where it's put; a retake goes back there.
  const started = useRef(0);
  const was = useRef(phase);
  useEffect(() => {
    const before = was.current;
    was.current = phase;
    if (phase === 'rec' && before !== 'rec' && before !== 'paused')
      started.current = at.current;
    if (phase === 'setup' && (before === 'review' || before === 'saving'))
      at.current = started.current;
  }, [phase]);

  // Where each word read sits once it's laid out: its line's top, and the
  // words on that line.
  useLayoutEffect(() => {
    const c = col.current;
    if (!c) return undefined;
    const measure = () => {
      const els = [...c.querySelectorAll('[data-w]')];
      const top = new Float32Array(els.length);
      const from = new Int32Array(els.length);
      const to = new Int32Array(els.length);
      let s = 0;
      // What's already marked: a new script's words can be the last one's,
      // their marks still on them (a recorder that stays open from part to
      // part), and the next frame's mark clears what it knows of.
      let marked = 0,
        now = -1;
      for (let i = 0; i < els.length; i++) {
        top[i] = els[i].offsetTop;
        if (els[i].hasAttribute('data-r')) marked = i + 1;
        if (els[i].hasAttribute('data-now')) now = i;
        if (i > 0 && Math.abs(top[i] - top[i - 1]) > 2) {
          for (let k = s; k < i; k++) to[k] = i - 1;
          s = i;
        }
        from[i] = s;
      }
      for (let k = s; k < els.length; k++) to[k] = els.length - 1;
      // A line of the script's (a heading's is smaller).
      const lh =
        parseFloat(
          getComputedStyle(c.querySelector('p:not(.fp-h)') || c).lineHeight,
        ) || size * 1.36;
      lay.current = { els, top, from, to, lh, marked, now };
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [script, size, width, editing]);

  // Scrolled smoothly to the reading line, frame by frame.
  useEffect(() => {
    let raf = 0,
      last = performance.now(),
      y = null,
      held = 0;
    const yOf = (a) => {
      const L = lay.current;
      if (!L || !L.els.length) return 0;
      const N = L.els.length;
      if (a >= N) return L.top[N - 1] + L.lh;
      const k = Math.max(0, Math.floor(a));
      const span = L.to[k] - L.from[k] + 1;
      return L.top[k] + L.lh * Math.min(1, (a - L.from[k]) / span);
    };
    const mark = (a, lit) => {
      const L = lay.current;
      if (!L) return;
      const k = Math.min(L.els.length, Math.max(0, Math.floor(a)));
      for (let i = L.marked; i < k; i++) L.els[i].setAttribute('data-r', '');
      for (let i = k; i < L.marked; i++) L.els[i].removeAttribute('data-r');
      L.marked = k;
      const now = lit && k > 0 ? k - 1 : -1;
      if (now !== L.now) {
        L.els[L.now]?.removeAttribute('data-now');
        if (now >= 0) L.els[now]?.setAttribute('data-now', '');
        L.now = now;
      }
    };
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.5, Math.max(0, (t - last) / 1000));
      last = t;
      if (runRef.current && fixedRef.current) {
        // Holding before a new paragraph, its first line already moving up
        // to the reading line; else on at its speed, stopping at the next
        // one that holds.
        if (held > 0) held -= dt;
        else {
          const next = Math.min(
            nRef.current,
            at.current + (wpmRef.current / 60) * dt,
          );
          const k = Math.floor(at.current) + 1;
          const p = pausesRef.current[k] || 0;
          if (p > 0 && next >= k) {
            at.current = k;
            held = p;
          } else at.current = next;
        }
      } else held = 0;
      const v = view.current;
      const c = col.current;
      if (!v || !c) return;
      const target =
        yOf(at.current) -
        (linesRef.current != null
          ? (lay.current?.lh || 0) * linesRef.current
          : v.clientHeight * READ_AT);
      y = y == null ? target : y + (target - y) * (1 - Math.exp(-dt * 7));
      c.style.transform = `translateY(${(-y).toFixed(1)}px)`;
      mark(at.current, runRef.current && !fixedRef.current);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [editing]);

  // Put somewhere by hand: a word clicked, or a line at a time with the
  // wheel (between takes; a click while it follows too).
  const wheel = useRef(0);
  const onWheel = (e) => {
    const L = lay.current;
    if (run || !L || !L.els.length) return;
    wheel.current += e.deltaY;
    const step = L.lh * 0.8;
    while (Math.abs(wheel.current) >= step) {
      const k = Math.min(L.els.length - 1, Math.max(0, Math.floor(at.current)));
      at.current =
        wheel.current > 0
          ? Math.min(L.els.length, L.to[k] + 1)
          : k > L.from[k]
            ? L.from[k]
            : L.from[Math.max(0, L.from[k] - 1)];
      wheel.current -= Math.sign(wheel.current) * step;
    }
  };
  const onPick = (e) => {
    const w = e.target.closest?.('[data-w]');
    if (w) at.current = +w.dataset.w;
  };
  return { redraw, onWheel, onPick };
}

/** The script's lines in column `col` (a ref), each word read marked
    with its place (data-w) for the scroll to find. Drawn again only for
    another script: the scroll marks what's read itself. */
export const ScriptLines = memo(function ScriptLines({ script, col }) {
  return (
    <div ref={col} className="fp-col">
      {script.lines.map((l, i) =>
        l.kind === 'gap' ? (
          <div key={i} className="fp-gap" />
        ) : l.kind === 'h' ? (
          <p key={i} className="fp-h">
            {l.parts[0].t}
          </p>
        ) : (
          <p key={i}>
            {l.parts.map((t, j) => (
              <span key={j}>
                {j > 0 ? ' ' : ''}
                {t.i >= 0 ? (
                  <span className="fp-w" data-w={t.i}>
                    {t.t}
                  </span>
                ) : (
                  <span className="fp-dir">{t.t}</span>
                )}
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  );
});
