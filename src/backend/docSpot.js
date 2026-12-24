/* Where each document was left in this browser, so it opens there again:
   Markdown, plain text and PDFs full screen, read or edited. A spot is the
   first block showing at the top (a paragraph, a heading, a list item, a
   PDF's page) and how far into it, so it holds when the page is wider, in
   another font, or edited since; and how far down the whole way, for when
   that block has gone. */

// What scrolls a document, and the blocks it's read by (as DocEditor's
// docPoint has them, so View and Edit agree).
export const DOC_SCROLLERS = '.lv-md-file, .lv-pdf';
const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,pre,td,th,.lv-pdf-page';
// Long blocks are told apart by their start.
const HEAD = 300;

const KEY = 'fil.docSpots';
const MAX = 300;

const headOf = (el) => (el.textContent || '').slice(0, HEAD);

/** Where `el` (a document's scroller) is scrolled to: { ratio } at the top,
    else also the block at its top { head, nth, index, into }. */
export function spotIn(el) {
  const max = el.scrollHeight - el.clientHeight;
  const ratio = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
  if (el.scrollTop <= 0) return { ratio: 0 };
  const top = el.getBoundingClientRect().top;
  const blocks = [...el.querySelectorAll(BLOCKS)];
  const index = blocks.findIndex(
    (b) => b.getBoundingClientRect().bottom > top + 1,
  );
  if (index < 0) return { ratio };
  const b = blocks[index],
    r = b.getBoundingClientRect(),
    head = headOf(b);
  return {
    ratio: Math.round(ratio * 10000) / 10000,
    head,
    nth: blocks.slice(0, index).filter((x) => headOf(x) === head).length,
    index,
    into: r.height
      ? Math.round(Math.min(1, Math.max(0, (top - r.top) / r.height)) * 1000) /
        1000
      : 0,
  };
}

/** The block `spot` was at in `el`, by its words (the nth with them), else
    by its place; null when there's none. */
function blockOf(el, spot) {
  if (spot.index == null) return null;
  const blocks = [...el.querySelectorAll(BLOCKS)];
  const same = spot.head ? blocks.filter((b) => headOf(b) === spot.head) : [];
  return same[spot.nth] || same[0] || blocks[spot.index] || null;
}

/** Scrolls `el` to `spot` (spotIn's). */
export function goToSpot(el, spot) {
  if (!spot) return;
  const b = blockOf(el, spot);
  if (b) {
    const r = b.getBoundingClientRect();
    el.scrollTop +=
      r.top - el.getBoundingClientRect().top + (spot.into || 0) * r.height;
    return;
  }
  el.scrollTop = (spot.ratio || 0) * (el.scrollHeight - el.clientHeight);
}

/** Where an editor opening on `spot` puts its caret: at the start of its
    block (DocEditor's `at.point`), its words given only when short enough
    to have been kept whole. */
export const pointOf = (spot) =>
  spot?.index != null
    ? {
        text: spot.head?.length < HEAD ? spot.head : null,
        nth: spot.nth || 0,
        index: spot.index,
        offset: 0,
      }
    : null;

/** The spots of `storage` (localStorage when it's there), by document. */
export function docSpots(storage = () => localStorage, now = Date.now) {
  const all = () => {
    try {
      const v = JSON.parse(storage().getItem(KEY) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  return {
    get(key) {
      const s = key && all()[key];
      return s && Number.isFinite(s.ratio) ? s : null;
    },
    set(key, spot) {
      if (!key || !spot || !Number.isFinite(spot.ratio)) return;
      const kept = all();
      kept[key] = { ...spot, at: now() };
      const keys = Object.keys(kept);
      if (keys.length > MAX)
        for (const old of keys
          .sort((a, b) => (kept[a].at || 0) - (kept[b].at || 0))
          .slice(0, keys.length - MAX))
          delete kept[old];
      try {
        storage().setItem(KEY, JSON.stringify(kept));
      } catch {
        /* Private windows can refuse storage: it opens at the top. */
      }
    },
  };
}

export const spotsOfDocs = docSpots();
