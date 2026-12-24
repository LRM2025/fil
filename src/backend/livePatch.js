/* A page tile taking its data's changes in place. Loading the page again
   for each typed letter would replay its intro, lose its scroll and blink,
   so the frame is sent the page as it now reads and fills in only what's
   bound to data (design/dataBind.js marks), leaving everything its own
   scripts did. When the bound parts don't line up (a list grew or shrank)
   it says so, and the tile loads the page again. */

/** Fills in `doc`'s bound elements from `next` (the same page, its data
    changed), in place. False, changing nothing, when they don't line up.
    Runs in the page's frame, stringified: self-contained. */
export function patchBound(doc, next) {
  const BIND = /^data-fil-bind(?:-([\w:-]+))?$/;
  const bound = (el) =>
    el
      .getAttributeNames()
      .some(
        (n) => n === 'data-fil-each' || n === 'data-fil-if' || BIND.test(n),
      );
  // The bound elements in `root`, in order; a list's entries are its own.
  const within = (root) => {
    const out = [];
    const walk = (el) => {
      for (const k of el.children) {
        if (bound(k)) out.push(k);
        if (!k.hasAttribute('data-fil-each')) walk(k);
      }
    };
    walk(root);
    return out;
  };
  const pairs = [];
  const line = (a, b) => {
    const as = within(a),
      bs = within(b);
    if (as.length !== bs.length) return false;
    for (let i = 0; i < as.length; i++) {
      if (as[i].localName !== bs[i].localName) return false;
      pairs.push([as[i], bs[i]]);
      if (!as[i].hasAttribute('data-fil-each')) continue;
      // A list: entry by entry, while it has as many.
      const ak = [...as[i].children],
        bk = [...bs[i].children];
      if (ak.length !== bk.length) return false;
      for (let j = 0; j < ak.length; j++) {
        if (
          ak[j].localName !== bk[j].localName ||
          ak[j].hasAttribute('hidden') !== bk[j].hasAttribute('hidden')
        )
          return false;
        pairs.push([ak[j], bk[j], true]);
        if (!line(ak[j], bk[j])) return false;
      }
    }
    return true;
  };
  if (!line(doc.documentElement, next.documentElement)) return false;
  const set = (el, n, v) => {
    if (v == null) el.removeAttribute(n);
    else if (el.getAttribute(n) !== v) el.setAttribute(n, v);
  };
  for (const [a, b, entry] of pairs) {
    // An entry: which one it shows.
    if (entry) set(a, 'data-fil-i', b.getAttribute('data-fil-i'));
    // Shown while its data says so.
    if (b.hasAttribute('data-fil-if'))
      set(a, 'hidden', b.getAttribute('hidden'));
    for (const n of b.getAttributeNames()) {
      const m = BIND.exec(n);
      if (!m) continue;
      const attr = m[1];
      if (!attr) {
        if (/^(img|source|video)$/.test(a.localName))
          set(a, 'src', b.getAttribute('src'));
        else if (/^(input|textarea)$/.test(a.localName)) {
          set(a, 'value', b.getAttribute('value'));
          a.value = b.getAttribute('value') ?? '';
        } else if (a.textContent !== b.textContent)
          a.textContent = b.textContent;
      } else if (attr === 'html') {
        if (a.innerHTML !== b.innerHTML) a.innerHTML = b.innerHTML;
      } else set(a, attr, b.getAttribute(attr));
    }
  }
  return true;
}

// The frame's listener: a page sent as `filPatch` is filled in, or the
// tile is told it can't be.
const LISTENER = `addEventListener('message', (e) => {
  if (e.source !== parent || typeof e.data?.filPatch !== 'string') return;
  let ok = false;
  try {
    ok = (${patchBound.toString()})(document, new DOMParser().parseFromString(e.data.filPatch, 'text/html'));
  } catch {}
  if (!ok) parent.postMessage({ filPatched: false }, '*');
});`;

/** Page `html` with the listener that takes its data's changes in place,
    at the end of its body. */
export function withPatcher(html) {
  const tag = `<script data-fil-studio>${LISTENER.replace(/<\//g, '<\\/')}</script>`;
  const end = html.toLowerCase().lastIndexOf('</body>');
  return end >= 0 ? html.slice(0, end) + tag + html.slice(end) : html + tag;
}
