import { useEffect, useState } from 'react';
import { fontCalled, fontNamed, fontsHref } from '../data/fonts.js';
import { useWorkspaceFonts } from './workspaceFonts.js';

/* Fonts from Fil's list (src/data/fonts.js) loaded to draw with, the one
   way every editor does it: each family's Google Fonts stylesheet linked
   once in the document's head, as a <link> (a window that copies the
   page's stylesheets, like Present's presenter view, gets them too), then
   the weights asked for. A link the document has already for a family
   counts (index.html's, a deck's from before), but not the font picker's
   few letters (FontPicker.jsx keeps those under names of their own). */

const linked = new WeakMap(); // document → Map(family → its sheet, read)

const sheetIn = (link) =>
  link.sheet
    ? Promise.resolve()
    : new Promise((ok) => {
        link.addEventListener('load', ok, { once: true });
        link.addEventListener('error', ok, { once: true });
      });
/** Whether stylesheet address `href` loads all of Google Font `name`. */
const loads = (href, name) => {
  const h = decodeURIComponent(href || '');
  if (!h.includes('fonts.googleapis.com') || /[?&]text=/.test(h)) return false;
  const at = h.indexOf('family=' + name.replace(/ /g, '+'));
  if (at < 0) return false;
  const next = h[at + 7 + name.length];
  return next === undefined || next === ':' || next === '&';
};

/** Fonts `names` (on the list; others are skipped) linked into `doc`;
    resolves once their stylesheets are in. */
export function linkFonts(
  names,
  doc = typeof document === 'undefined' ? null : document,
) {
  if (!doc?.head) return Promise.resolve();
  let have = linked.get(doc);
  if (!have) linked.set(doc, (have = new Map()));
  const waits = [];
  for (const f of new Set([...names].map(fontNamed).filter(Boolean))) {
    if (!have.has(f.name)) {
      let link = [...doc.head.querySelectorAll('link[rel="stylesheet"]')].find(
        (l) => loads(l.getAttribute('href'), f.name),
      );
      if (!link) {
        link = doc.createElement('link');
        link.rel = 'stylesheet';
        // Exporters must read these rules to embed the actual font.
        link.crossOrigin = 'anonymous';
        link.href = fontsHref([f]);
        link.dataset.filFont = f.name;
        doc.head.appendChild(link);
      }
      // A pre-existing sheet also needs a CORS fetch for PDF embedding.
      if (link.crossOrigin !== 'anonymous') link.crossOrigin = 'anonymous';
      have.set(f.name, sheetIn(link));
    }
    waits.push(have.get(f.name));
  }
  return Promise.all(waits);
}

/** Fonts `names` ready to draw with: the list's linked, and `weights`
    (and their italics, if `italic`) loaded, a workspace's own too (its
    @font-face is in already, workspaceFonts.js); or after `ms`, whatever's
    there. */
export async function fontsReady(
  names,
  {
    doc = typeof document === 'undefined' ? null : document,
    weights = [400, 700],
    italic = false,
    ms = 4000,
  } = {},
) {
  const all = [
    ...new Set([...names].map((n) => fontCalled(n)?.name).filter(Boolean)),
  ];
  if (!all.length || !doc?.fonts) return;
  const styles = italic ? ['', 'italic '] : [''];
  const done = linkFonts(
    all.filter((n) => fontNamed(n)),
    doc,
  ).then(() =>
    Promise.all(
      all.flatMap((n) =>
        weights.flatMap((w) =>
          styles.map((s) =>
            doc.fonts.load(`${s}${w} 40px '${n}'`).catch(() => {}),
          ),
        ),
      ),
    ),
  );
  await Promise.race([done, new Promise((ok) => setTimeout(ok, ms))]);
}

/** Fonts `names` loaded while a component shows; the number it returns
    goes up each time a set of them is ready, for drawing again (a canvas
    doesn't redraw itself when a font arrives), and again when the
    workspace's own fonts arrive or change. */
export function useFonts(names, opts) {
  const { fonts: team } = useWorkspaceFonts();
  const key = [
    ...new Set(
      [...(names || [])].map((n) => fontCalled(n)?.name).filter(Boolean),
    ),
  ]
    .sort()
    .join('|');
  const teamKey = team.map((f) => f.url).join('|');
  const [ready, setReady] = useState(0);
  useEffect(() => {
    if (!key) return;
    let on = true;
    fontsReady(key.split('|'), opts).then(() => on && setReady((n) => n + 1));
    return () => {
      on = false;
    };
    // `opts` is read once per set of fonts.
  }, [key, teamKey]);
  return ready;
}
