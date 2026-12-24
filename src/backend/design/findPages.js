import { useEffect, useState } from 'react';
import { pageText } from '../media.jsx';

/* Find's results on the site's other pages (FindPanel.jsx shows them),
   kept apart from the panel so the editor can ask for them without
   loading Find's code (findText.js), which comes with the first search. */

// Other pages' files, by version: a search per key typed reads each once.
const FILES = new Map();
function readPage(asset) {
  if (!FILES.has(asset.id)) {
    if (FILES.size > 80) FILES.clear();
    FILES.set(
      asset.id,
      Promise.resolve(pageText(asset)).catch(() => null),
    );
  }
  return FILES.get(asset.id);
}

/** What `search` finds on `pages` ({ key, name, asset, kind }), each page's
    rows as its file has them (a design system's, in its components), and
    whether that's still being read. */
export function useOtherPages(pages, search) {
  const [found, setFound] = useState({ of: null, list: [], busy: false });
  const names = pages.map((p) => `${p.key}:${p.asset?.id}`).join();
  const asked = search ? search.source + search.flags : '';
  useEffect(() => {
    if (!search || !pages.length)
      return setFound({ of: null, list: [], busy: false });
    let live = true;
    setFound((f) => ({ ...f, busy: true }));
    const t = setTimeout(async () => {
      const { findOnPage } = await import('./findText.js');
      if (!live) return;
      const list = [];
      for (const p of pages) {
        const text = await readPage(p.asset);
        if (!live) return;
        if (!text) continue;
        const hits = findOnPage(
          new DOMParser().parseFromString(text, 'text/html').body,
          search,
          { mains: p.kind === 'system' },
        );
        if (hits.length) list.push({ key: p.key, name: p.name, hits });
      }
      if (live) setFound({ of: asked, list, busy: false });
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, names]);
  return found;
}
