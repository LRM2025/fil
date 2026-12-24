import {
  attrsOf,
  jsxElements,
  ownText,
  withAttr,
  withText,
} from './jsxSource.js';
import { snippet } from './findText.js';

/* Find in a React app (⌘F): the words written in its modules' JSX, and alt
   text, each a row in FindPanel; and those words replaced, in the code, as a
   person would. Words its code works out, or its data holds, aren't here. */

const count = (t, search) => (String(t).match(search) || []).length;

/** What `search` finds in module `path`'s `code`: rows for FindPanel, with
    `src` the element as the preview names it. */
export function findInModule(code, path, search) {
  const els = jsxElements(code, path);
  if (!els || !search) return [];
  const out = [];
  els.forEach((el, k) => {
    const text = ownText(el);
    const row = (kind, t) => ({
      key: path,
      path: String(k),
      k,
      src: `${path}:${k}`,
      kind,
      name: el.name,
      count: count(t, search),
      ...snippet(t, search),
    });
    if (text != null && count(text, search))
      return void out.push(row('text', text));
    const alt = attrsOf(el).find(([n]) => n === 'alt')?.[1];
    if (alt && count(alt, search)) out.push(row('alt', alt));
  });
  return out;
}

/** Element `k` of `code` with what `search` finds in it replaced by `to`; null
    when there's nothing to change. */
export function replaceInElement(code, path, k, search, to) {
  const el = jsxElements(code, path)?.[k];
  if (!el) return null;
  const text = ownText(el);
  if (text != null && count(text, search))
    return withText(
      code,
      el,
      text.replace(search, () => to),
    );
  const alt = attrsOf(el).find(([n]) => n === 'alt')?.[1];
  if (alt && count(alt, search))
    return withAttr(
      code,
      el,
      'alt',
      alt.replace(search, () => to),
    );
  return null;
}

/** All of it replaced in `code`: { code, count }. From the last element back,
    as each change moves what's after it. */
export function replaceInModule(code, path, search, to) {
  let next = code;
  let n = 0;
  const hits = findInModule(code, path, search);
  for (const h of [...hits].reverse()) {
    const out = replaceInElement(next, path, h.k, search, to);
    if (out == null) continue;
    next = out;
    n += h.count;
  }
  return { code: next, count: n };
}
