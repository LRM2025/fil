import { CURSORS, cursorOfCss, cursorSvg } from './cursors.js';
import { relayFrames } from '../pointerRelay.js';

/* The cursor recorded as data while a Fil page is recorded (ScreenRecorder
   .jsx; another Fil tab through captureHandle.js): where the pointer goes
   (each move the browser saw, not only those it sent), the cursor it
   shows, its clicks, as cursorTrack.js keeps them. With `hide`, the page's
   own cursor is hidden while it's recorded (a tab's recording draws it in
   otherwise) and Fil shows the person one of its own, outside the part of
   the page that's recorded (recHost: Element Capture leaves it out), so
   Fil can draw it in the video bigger and smoothed. Live pages in preview
   frames pass their pointer up while it records (pointerRelay.js), so the
   cursor and clicks over them are recorded too. */

const HIDE = 'fil-rec-hide';
/** Where Fil's own things go while this tab is recorded (the Stop bar, the
    cursor it shows the person): beside the page's <body>, not in it, so
    recording the body (Element Capture, ScreenRecorder.jsx), the menus and
    popovers put on it included, leaves them out. */
export function recHost() {
  let el = document.querySelector('html > [data-fil-rec-host]');
  if (!el) {
    el = document.createElement('div');
    el.setAttribute('data-fil-rec-host', '');
    document.documentElement.appendChild(el);
  }
  return el;
}
let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = `html.${HIDE}, html.${HIDE} * { cursor: none !important; } .fil-rec-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; will-change: transform; } .fil-rec-cursor svg { display: block; }`;
  document.head.appendChild(el);
}
// Where text goes, the browser's auto cursor is a text cursor.
const TEXTY =
  'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

/** Records the cursor over `area()` (a DOMRect-like, CSS pixels: what's
    recorded) from `t0` (performance.now()); `hide` as above. Its `stop()`
    gives the data. */
export function recordCursor({ area, hide = false, t0 } = {}) {
  const now = () => performance.now();
  t0 ??= now();
  const pts = [],
    shapes = [],
    clicks = [],
    ups = [];
  const root = document.documentElement;
  let shape = null,
    target = null,
    // The cursor a live page's frame said it shows.
    frameCur = null,
    checked = 0,
    dom = null,
    domShape = null;
  const r0 = area();
  // Events' times are the page's own (as performance.now()).
  const ms = (ts) => Math.max(0, Math.round(ts - t0));
  const at = (x, y) => {
    const r = area();
    return [
      Math.round(((x - r.left) / Math.max(1, r.width)) * 10000),
      Math.round(((y - r.top) / Math.max(1, r.height)) * 10000),
    ];
  };
  // The cursor the page means to show over `el` (asked with the hiding
  // taken off for a moment: only when what's under the pointer changes).
  const meant = (el) => {
    if (!el || el.nodeType !== 1) return 'arrow';
    if (hide) root.classList.remove(HIDE);
    let v = '';
    try {
      v = getComputedStyle(el).cursor;
    } finally {
      if (hide) root.classList.add(HIDE);
    }
    let s = cursorOfCss(v);
    if ((v === 'auto' || !v) && el.closest?.(TEXTY)) s = 'text';
    return s;
  };
  const show = (x, y, s) => {
    if (!dom) return;
    if (s !== domShape) {
      domShape = s;
      dom.innerHTML = s === 'none' ? '' : cursorSvg(s, 32);
    }
    const c = CURSORS[s] || CURSORS.arrow;
    dom.style.transform = `translate(${x - c.hot[0]}px, ${y - c.hot[1]}px)`;
    dom.style.visibility = 'visible';
  };
  const move = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen')
      return;
    const list = e.getCoalescedEvents?.() || [];
    for (const c of list.length ? list : [e]) {
      const [x, y] = at(c.clientX, c.clientY);
      pts.push(ms(c.timeStamp || now()), x, y);
    }
    const t = now();
    if (
      e.target !== target ||
      t - checked > 300 ||
      (e.cur && e.cur !== frameCur)
    ) {
      target = e.target;
      frameCur = e.cur || null;
      checked = t;
      const s = e.cur ? cursorOfCss(e.cur) : meant(target);
      if (s !== shape) {
        shape = s;
        shapes.push([ms(t), s]);
      }
    }
    show(e.clientX, e.clientY, shape || 'arrow');
  };
  // Fil's own controls while recording (the Stop bar) aren't clicks of
  // the take.
  const ours = (e) => !!e.target?.closest?.('[data-fil-rec-ui]');
  const down = (e) => {
    if (ours(e)) return move(e);
    const [x, y] = at(e.clientX, e.clientY);
    clicks.push([ms(e.timeStamp || now()), x, y, e.button || 0]);
    // A press can change the cursor (grabbing).
    target = null;
    move(e);
  };
  const up = (e) => {
    if (ours(e)) return move(e);
    ups.push(ms(e.timeStamp || now()));
    target = null;
    move(e);
  };
  const leave = () => dom && (dom.style.visibility = 'hidden');
  if (hide) {
    style();
    root.classList.add(HIDE);
    dom = document.createElement('div');
    dom.className = 'fil-rec-cursor';
    dom.style.visibility = 'hidden';
    recHost().appendChild(dom);
  }
  const opt = { capture: true, passive: true };
  window.addEventListener('pointermove', move, opt);
  window.addEventListener('pointerdown', down, opt);
  window.addEventListener('pointerup', up, opt);
  document.addEventListener('pointerleave', leave, opt);
  // Over a live page: its frame's moves and presses, as this page's.
  const unrelay = relayFrames({
    hide,
    on: (type, e) =>
      type === 'pointermove'
        ? move(e)
        : type === 'pointerdown'
          ? down(e)
          : up(e),
  });
  return {
    stop() {
      window.removeEventListener('pointermove', move, opt);
      window.removeEventListener('pointerdown', down, opt);
      window.removeEventListener('pointerup', up, opt);
      document.removeEventListener('pointerleave', leave, opt);
      unrelay();
      if (hide) root.classList.remove(HIDE);
      dom?.remove();
      dom = null;
      return {
        v: 1,
        w: Math.round(r0.width),
        h: Math.round(r0.height),
        dpr: window.devicePixelRatio || 1,
        hidden: !!hide,
        pts,
        shapes,
        clicks,
        ups,
      };
    },
  };
}
