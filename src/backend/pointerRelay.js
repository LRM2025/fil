/* The pointer over a live page, for a recording of this tab (video/
   cursorRec.js): a page in a preview frame gets its own pointer events,
   which never reach Fil, so the cursor Fil records froze at the frame's
   edge and clicks there made no zooms. While Fil records, each preview
   frame (previewLinks.js puts this first in its head) passes its moves,
   presses and the cursor it shows up to Fil, and hides its own cursor
   when Fil draws one; it asks when it loads, so one opened during a take
   joins in. Fil reads them only from its own frames' windows, as data. */

// Runs in the page's frame: nothing here may use anything outside it.
function relay() {
  let on = null,
    last = null,
    cur = 'auto';
  const css = document.createElement('style');
  css.textContent = '*,*::before,*::after{cursor:none!important}';
  const TEXTY =
    'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]),textarea,[contenteditable=""],[contenteditable="true"]';
  const send = (e) => {
    if (e.target !== last) {
      last = e.target;
      try {
        if (on.hide) css.remove();
        cur =
          (last && last.nodeType === 1 && getComputedStyle(last).cursor) ||
          'auto';
        if (cur === 'auto' && last && last.closest && last.closest(TEXTY))
          cur = 'text';
      } finally {
        if (on.hide)
          (document.head || document.documentElement).appendChild(css);
      }
    }
    parent.postMessage(
      { filPointer: e.type, x: e.clientX, y: e.clientY, b: e.button || 0, cur },
      '*',
    );
  };
  const TYPES = ['pointermove', 'pointerdown', 'pointerup'];
  addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== parent || !d || d.filPointer !== 'record') return;
    if (d.on && !on) {
      on = { hide: !!d.hide };
      last = null;
      for (const t of TYPES)
        addEventListener(t, send, { capture: true, passive: true });
      if (on.hide) (document.head || document.documentElement).appendChild(css);
    } else if (!d.on && on) {
      for (const t of TYPES)
        removeEventListener(t, send, { capture: true, passive: true });
      css.remove();
      on = null;
    }
  });
  parent.postMessage({ filPointer: 'hello' }, '*');
}
/** The frame's side, for a <script> first in its head. */
export const RELAY_SCRIPT = `<script data-fil-relay>(${relay.toString()})();</script>`;

/** Fil's side, while it records: every preview frame told to pass its
    pointer up (`hide`: its own cursor hidden, Fil draws one), and each
    event it passes heard as `on(type, ev)` — ev as a pointer event in this
    page's coordinates: { clientX, clientY, button, timeStamp, target (the
    frame), cur (the cursor the page shows) }. Returns a stop. */
export function relayFrames({ hide = false, on }) {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !document.querySelectorAll
  )
    return () => {};
  const frames = () => [...document.querySelectorAll('iframe')];
  const tell = (w, yes) => {
    try {
      w?.postMessage({ filPointer: 'record', on: yes, hide }, '*');
    } catch {
      /* gone */
    }
  };
  for (const f of frames()) tell(f.contentWindow, true);
  const heard = (e) => {
    const d = e.data;
    if (!d || typeof d.filPointer !== 'string' || !e.source) return;
    const f = frames().find((x) => x.contentWindow === e.source);
    if (!f) return;
    if (d.filPointer === 'hello') return tell(e.source, true);
    if (
      !['pointermove', 'pointerdown', 'pointerup'].includes(d.filPointer) ||
      !Number.isFinite(d.x) ||
      !Number.isFinite(d.y)
    )
      return;
    // The frame's page as it's shown here: where its box is, and scaled as
    // the canvas shows it (the box's size over its own).
    const r = f.getBoundingClientRect();
    const k = f.offsetWidth > 0 ? r.width / f.offsetWidth : 1;
    on(d.filPointer, {
      clientX: r.left + ((f.clientLeft || 0) + d.x) * k,
      clientY: r.top + ((f.clientTop || 0) + d.y) * k,
      button: d.b | 0,
      timeStamp: performance.now(),
      target: f,
      cur: typeof d.cur === 'string' ? d.cur.slice(0, 120) : 'auto',
    });
  };
  window.addEventListener('message', heard);
  return () => {
    window.removeEventListener('message', heard);
    for (const f of frames()) tell(f.contentWindow, false);
  };
}
