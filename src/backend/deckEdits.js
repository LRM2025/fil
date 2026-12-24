import * as D from './decks.js';
import { sceneFont } from '../data/sceneFonts.js';

/* What the Slides agent changes (deck/DeckAgent.jsx, server/deckChat.js):
   a reply's deck_edit, a list of ops on the deck, its slides and the
   things on them, each named by its id. The server keeps the ops that name
   what's there, or what an op before them added (cleanDeckOps); the editor
   makes them in order as one step to undo (applyDeckOps), each thing read
   as a deck keeps it (decks.js readEl, outlineSlide). Plain functions on
   data, for the browser and the server alike.

   - set { el, set }: a thing's fields (its place and size, words, style,
     fill, picture, a table's cells, a chart's numbers, its link…); style
     merges.
   - add { slide, el }: a new thing on a slide, in front.
   - remove { el } · order { el, to: front | back | forward | backward }.
   - slide { slide, set }: its layout (laid out again), bg, deco,
     transition, notes, skip.
   - outline { slide, outline }: the slide written again from an outline
     (a layout and its words, as a deck is written), its id kept.
   - add_slide { after, id, outline | els } (after "" puts it first, a
     missing after last) · duplicate_slide { slide, id } ·
     move_slide { slide, to } · remove_slide { slide }.
   - deck { set }: title, theme (every slide laid out again), look, mode,
     fonts { display, text, mono }, numbers.
   - go { slide }: shows that slide once the changes are made.
   - undo: takes back the agent's change before this one (the editor's).
   A new thing's or slide's `id` may be one the reply makes up, so later
   ops can name it; one that's taken gets another. */

export const MAX_OPS = 80;
export const DECK_OPS = [
  'set',
  'add',
  'remove',
  'order',
  'slide',
  'outline',
  'add_slide',
  'duplicate_slide',
  'move_slide',
  'remove_slide',
  'deck',
  'go',
  'undo',
];
const ID = /^[\w-]{1,60}$/;
const ORDER = ['front', 'back', 'forward', 'backward'];
// What an op may give a thing; its type and id stay its own.
const EL_KEYS = [
  'x',
  'y',
  'w',
  'h',
  'rot',
  'opacity',
  'name',
  'role',
  'text',
  'style',
  'shape',
  'fill',
  'stroke',
  'sw',
  'radius',
  'rows',
  'cols',
  'src',
  'fit',
  'grayscale',
  'alt',
  'cells',
  'head',
  'first',
  'stripe',
  'mark',
  'lines',
  'kind',
  'labels',
  'series',
  'prefix',
  'suffix',
  'legend',
  'values',
  'grid',
  'build',
  'link',
  'url',
  'frame',
  'mode',
  'shadow',
  'zoom',
];
const SLIDE_KEYS = ['layout', 'bg', 'deco', 'transition', 'notes', 'skip'];
const DECK_KEYS = ['title', 'theme', 'look', 'mode', 'fonts', 'numbers'];

// Fields that are numbers: one that isn't keeps what the thing had.
const NUM_KEYS = [
  'x',
  'y',
  'w',
  'h',
  'rot',
  'opacity',
  'sw',
  'radius',
  'rows',
  'cols',
  'mark',
  'zoom',
];
const numeric = (v) =>
  typeof v === 'number'
    ? Number.isFinite(v)
    : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));

const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v, keys) =>
  Object.fromEntries(Object.entries(v).filter(([k]) => keys.includes(k)));
const idOf = (v) => (typeof v === 'string' && ID.test(v) ? v : '');

/** The ops of a reply that name what's on deck `slides` and `els` (ids),
    or what an op before them added, in order, at most MAX_OPS. */
export function cleanDeckOps(
  list,
  { slides = new Set(), els = new Set() } = {},
) {
  const S = new Set(slides);
  const E = new Set(els);
  const out = [];
  for (const o of (Array.isArray(list) ? list : []).slice(0, MAX_OPS)) {
    if (!obj(o) || !DECK_OPS.includes(o.op)) continue;
    const { op } = o;
    if (op === 'undo') out.push({ op });
    else if (op === 'set' && E.has(o.el) && obj(o.set))
      out.push({ op, el: o.el, set: only(o.set, EL_KEYS) });
    else if (op === 'add' && S.has(o.slide) && obj(o.el)) {
      const id = idOf(o.el.id);
      if (id) E.add(id);
      out.push({
        op,
        slide: o.slide,
        el: { ...only(o.el, EL_KEYS), type: o.el.type, ...(id ? { id } : {}) },
      });
    } else if (op === 'remove' && E.has(o.el)) out.push({ op, el: o.el });
    else if (op === 'order' && E.has(o.el) && ORDER.includes(o.to))
      out.push({ op, el: o.el, to: o.to });
    else if (op === 'slide' && S.has(o.slide) && obj(o.set))
      out.push({ op, slide: o.slide, set: only(o.set, SLIDE_KEYS) });
    else if (op === 'outline' && S.has(o.slide) && obj(o.outline))
      out.push({ op, slide: o.slide, outline: o.outline });
    else if (op === 'add_slide' && (obj(o.outline) || Array.isArray(o.els))) {
      const id = idOf(o.id);
      if (id) S.add(id);
      for (const e of Array.isArray(o.els) ? o.els : [])
        if (obj(e) && idOf(e.id)) E.add(e.id);
      const after = o.after === '' ? '' : S.has(o.after) ? o.after : null;
      out.push({
        op,
        after,
        ...(id ? { id } : {}),
        ...(Array.isArray(o.els)
          ? { els: o.els.filter(obj).slice(0, 200) }
          : { outline: o.outline }),
      });
    } else if (op === 'duplicate_slide' && S.has(o.slide)) {
      const id = idOf(o.id);
      if (id) S.add(id);
      out.push({ op, slide: o.slide, ...(id ? { id } : {}) });
    } else if (op === 'move_slide' && S.has(o.slide) && Number.isInteger(o.to))
      out.push({ op, slide: o.slide, to: o.to });
    else if (op === 'remove_slide' && S.has(o.slide))
      out.push({ op, slide: o.slide });
    else if (op === 'deck' && obj(o.set))
      out.push({ op, set: only(o.set, DECK_KEYS) });
    else if (op === 'go' && S.has(o.slide)) out.push({ op, slide: o.slide });
  }
  return out;
}

/** Deck `deck` with `ops` made, in order: { deck, count (the changes
    made), notes (what couldn't be), go (the slide to show) }. */
export function applyDeckOps(deck, ops = []) {
  let d = deck;
  const taken = D.idsOf(deck);
  // The ids a reply made up, as they were given.
  const alias = new Map();
  const real = (id) => alias.get(id) || id;
  const fresh = (want, prefix) => {
    const id = want && !taken.has(want) ? want : D.newId(prefix, taken);
    taken.add(id);
    if (want) alias.set(want, id);
    return id;
  };
  const slideOf = (elId) =>
    d.slides.find((s) => s.els.some((e) => e.id === elId));
  // A slide read as a deck keeps it, its own ids kept.
  const mend = (s) => {
    const others = new Set(
      [...taken].filter((id) => id !== s.id && !s.els.some((e) => e.id === id)),
    );
    return D.outlineSlide(d, s, others);
  };
  let count = 0;
  let go = null;
  const notes = [];
  for (const o of ops) {
    const elId = o.el && typeof o.el === 'string' ? real(o.el) : null;
    const sid = o.slide ? real(o.slide) : null;
    const at = sid ? d.slides.findIndex((s) => s.id === sid) : -1;
    if (o.op === 'set') {
      const s = slideOf(elId);
      const e = s?.els.find((x) => x.id === elId);
      if (!e) {
        notes.push(`Nothing on the slides is ${o.el} any more.`);
        continue;
      }
      const set = Object.fromEntries(
        Object.entries(o.set).filter(
          ([k, v]) => !NUM_KEYS.includes(k) || v === null || numeric(v),
        ),
      );
      // A browser shown another page: its picture and what its site
      // allows were the old one's.
      const moved =
        e.type === 'browser' &&
        'url' in set &&
        D.readBrowserUrl(set.url) !== e.url
          ? { src: set.src || '', framed: undefined }
          : null;
      const next = D.readEl({
        ...e,
        ...set,
        ...moved,
        ...(obj(set.style) ? { style: { ...e.style, ...set.style } } : {}),
        id: e.id,
        type: e.type,
      });
      if (!next) continue;
      d = D.editEls(d, s.id, [e.id], () => next);
      count++;
    } else if (o.op === 'add') {
      if (at < 0) {
        notes.push('A slide to add to was gone.');
        continue;
      }
      const e = D.readEl({ ...o.el, id: '' });
      if (!e) {
        notes.push(`A ${o.el.type || 'thing'} couldn’t be added.`);
        continue;
      }
      e.id = fresh(idOf(o.el.id), 'e');
      d = D.editSlide(d, sid, (s) => ({ ...s, els: [...s.els, e] }));
      count++;
    } else if (o.op === 'remove' || o.op === 'order') {
      const s = slideOf(elId);
      if (!s) continue;
      d = D.editSlide(d, s.id, (x) => {
        const i = x.els.findIndex((e) => e.id === elId);
        const els = [...x.els];
        const [e] = els.splice(i, 1);
        if (o.op === 'order') {
          const to = {
            front: els.length,
            back: 0,
            forward: Math.min(els.length, i + 1),
            backward: Math.max(0, i - 1),
          }[o.to];
          els.splice(to, 0, e);
        }
        return { ...x, els };
      });
      count++;
    } else if (o.op === 'slide') {
      if (at < 0) continue;
      let s = d.slides[at];
      const { layout, ...rest } = o.set;
      if (layout && layout !== s.layout && D.LAYOUT_BY_ID[layout])
        s = D.relaySlide(d, s, layout, taken);
      if ('bg' in rest && !rest.bg) {
        const { bg: _bg, ...noBg } = s;
        s = noBg;
        delete rest.bg;
      }
      s = mend({ ...s, ...rest });
      d = { ...d, slides: d.slides.map((x, i) => (i === at ? s : x)) };
      count++;
    } else if (o.op === 'outline') {
      if (at < 0) continue;
      const was = d.slides[at];
      const s = D.outlineSlide(
        d,
        {
          ...o.outline,
          id: was.id,
          notes: o.outline.notes ?? was.notes,
          transition: o.outline.transition ?? was.transition,
          ...(was.skip ? { skip: true } : {}),
        },
        new Set([...taken].filter((id) => id !== was.id)),
      );
      if (!s) continue;
      for (const e of s.els) taken.add(e.id);
      d = { ...d, slides: d.slides.map((x, i) => (i === at ? s : x)) };
      count++;
    } else if (o.op === 'add_slide' || o.op === 'duplicate_slide') {
      if (o.op === 'duplicate_slide' && at < 0) continue;
      const want = o.id && !taken.has(o.id) ? o.id : '';
      let s;
      if (o.op === 'duplicate_slide') {
        s = D.copySlide(d.slides[at], taken, true);
        if (want) {
          taken.delete(s.id);
          s.id = want;
          taken.add(want);
        }
      } else {
        // Its things' ids as the reply gave them, where they're free.
        const els = o.els?.map((e) => ({
          ...e,
          id: e.id && !taken.has(e.id) ? e.id : '',
        }));
        s = D.outlineSlide(
          d,
          { ...(o.els ? { els } : o.outline), id: want },
          taken,
        );
        if (!s) continue;
        if (o.els && s.els.length === o.els.length)
          for (const [i, e] of s.els.entries())
            if (o.els[i].id) alias.set(o.els[i].id, e.id);
      }
      if (o.id) alias.set(o.id, s.id);
      // After the slide named, first for "", else last.
      const pos =
        o.op === 'duplicate_slide'
          ? at + 1
          : o.after === ''
            ? 0
            : o.after
              ? d.slides.findIndex((x) => x.id === real(o.after)) + 1 ||
                d.slides.length
              : d.slides.length;
      const slides = [...d.slides];
      slides.splice(pos, 0, s);
      d = { ...d, slides };
      go = s.id;
      count++;
    } else if (o.op === 'move_slide') {
      if (at < 0) continue;
      const slides = [...d.slides];
      const [s] = slides.splice(at, 1);
      slides.splice(Math.max(0, Math.min(slides.length, o.to)), 0, s);
      d = { ...d, slides };
      count++;
    } else if (o.op === 'remove_slide') {
      if (at < 0) continue;
      if (d.slides.length === 1) {
        notes.push('A deck keeps one slide at least.');
        continue;
      }
      d = { ...d, slides: d.slides.filter((_, i) => i !== at) };
      if (go === sid) go = null;
      count++;
    } else if (o.op === 'deck') {
      const v = o.set;
      if (v.theme && v.theme !== d.theme && D.THEME_BY_ID[v.theme])
        d = D.applyTheme(d, v.theme);
      const next = { ...d };
      if (typeof v.title === 'string' && v.title.trim())
        next.title = v.title.trim().slice(0, 120);
      if (D.LOOK_BY_ID[v.look]) next.look = v.look;
      if (v.mode === 'dark' || v.mode === 'light') next.mode = v.mode;
      if (obj(v.fonts))
        next.fonts = {
          ...d.fonts,
          ...Object.fromEntries(
            D.FONT_ROLES.filter((r) => sceneFont(v.fonts[r])).map((r) => [
              r,
              sceneFont(v.fonts[r]).name,
            ]),
          ),
        };
      if (typeof v.numbers === 'boolean') {
        if (v.numbers) next.numbers = true;
        else delete next.numbers;
      }
      d = next;
      count++;
    } else if (o.op === 'go') {
      if (at >= 0) go = sid;
    }
  }
  if (go && !d.slides.some((s) => s.id === go)) go = null;
  return { deck: d, count, notes, go };
}

/** The deck's ids, for cleanDeckOps: its slides' and its things'. */
export const deckIds = (deck) => ({
  slides: new Set((deck?.slides || []).map((s) => s.id)),
  els: new Set((deck?.slides || []).flatMap((s) => s.els.map((e) => e.id))),
});
