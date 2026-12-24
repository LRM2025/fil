import { recordCursor } from './cursorRec.js';

/* A take of another Fil tab gets that tab's cursor too (ScreenRecorder.jsx).
   Every Fil tab listens on a BroadcastChannel: when a tab is being
   recorded, each records its cursor from that moment, and when it stops,
   says how big it is, how long it was in view and how much its pointer
   moved; the recorder keeps the one shaped as what it recorded that was in
   view and used the most (a Capture Handle, where the browser gives one,
   names the tab outright). That tab's own cursor stays in its video (only
   a tab recording itself can leave things out), so the zooms follow it but
   Fil doesn't draw it again. Times are from the recording's start, on
   the recorded tab's own clock from when the start reached it (a few ms
   after it was sent): tabs' clocks drift apart (performance.now() stops
   while the Mac sleeps, so timeOrigin + now() falls behind the time by
   every sleep since the tab opened), and a shared clock froze the cursor
   of a tab opened before a sleep. */

const CHANNEL = 'fil-capture';
export const TAB = 'fil:' + Math.random().toString(36).slice(2, 12);

let started = false;
/** Listens (once, at the studio's start), and names this tab to a tab
    recording it where the browser can. */
export function shareHandle() {
  if (started || typeof window === 'undefined' || window.top !== window) return;
  started = true;
  try {
    navigator.mediaDevices?.setCaptureHandleConfig?.({
      handle: TAB,
      exposeOrigin: true,
      permittedOrigins: [location.origin],
    });
  } catch {
    /* not this browser */
  }
  if (typeof BroadcastChannel === 'undefined') return;
  const ch = new BroadcastChannel(CHANNEL);
  const going = new Map();
  ch.onmessage = (e) => {
    const m = e.data || {};
    if (m.from === TAB || (m.tab && m.tab !== TAB)) return;
    if (m.type === 'start' && !going.has(m.id)) {
      // How long it's in view while it's recorded.
      const g = {
        seen: 0,
        since:
          document.visibilityState === 'visible' ? performance.now() : null,
      };
      g.vis = () => {
        if (document.visibilityState === 'visible')
          g.since ??= performance.now();
        else if (g.since != null)
          ((g.seen += performance.now() - g.since), (g.since = null));
      };
      document.addEventListener('visibilitychange', g.vis);
      // From now, on this tab's clock.
      g.rec = recordCursor({
        area: () => ({
          left: 0,
          top: 0,
          width: innerWidth,
          height: innerHeight,
        }),
        t0: performance.now(),
      });
      going.set(m.id, g);
    } else if (m.type === 'stop' && going.has(m.id)) {
      const g = going.get(m.id);
      going.delete(m.id);
      document.removeEventListener('visibilitychange', g.vis);
      g.vis();
      const seen = g.seen + (g.since != null ? performance.now() - g.since : 0);
      const data = g.rec.stop();
      ch.postMessage({
        type: 'data',
        id: m.id,
        tab: TAB,
        data,
        w: innerWidth,
        h: innerHeight,
        seen,
        moves: data.pts.length / 3,
      });
    }
  };
}

/** Records the cursor of the Fil tab being recorded as a `w` × `h` tab
    (its Capture Handle `handle` when there's one), from now: `stop()`
    resolves to its data, or null when no Fil tab fits. */
export function recordTab({ handle, w, h } = {}) {
  if (typeof BroadcastChannel === 'undefined') return null;
  const tab =
    handle?.handle?.startsWith('fil:') && handle.origin === location.origin
      ? handle.handle
      : null;
  const ch = new BroadcastChannel(CHANNEL);
  const id = Math.random().toString(36).slice(2);
  const replies = [];
  ch.onmessage = (e) => {
    const m = e.data || {};
    if (m.id === id && m.type === 'data') replies.push(m);
  };
  ch.postMessage({ type: 'start', from: TAB, tab, id });
  return {
    stop: () =>
      new Promise((done) => {
        ch.postMessage({ type: 'stop', from: TAB, tab, id });
        // Answers from every Fil tab that heard, in a moment.
        setTimeout(() => {
          ch.close();
          done(pickTab(replies, { tab, w, h }));
        }, 600);
      }),
  };
}

/** The reply of the tab that was recorded: the one named, else of those
    shaped as the recording (within 2%) and in view, the one used most. */
export function pickTab(replies, { tab, w, h } = {}) {
  if (tab) return replies.find((r) => r.tab === tab)?.data || null;
  const ar = w > 0 && h > 0 ? w / h : null;
  const fits = replies.filter(
    (r) =>
      r.seen > 300 &&
      r.moves >= 5 &&
      (!ar || Math.abs(r.w / r.h / ar - 1) < 0.02),
  );
  fits.sort((a, b) => b.moves - a.moves || b.seen - a.seen);
  return fits[0]?.data || null;
}
