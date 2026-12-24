import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { keepText, keptText, pageText } from '../pageText.js';
import { PlanBridge } from '../planBridge.js';
import * as D from '../decks.js';
import { mergeDeck } from './mergeDeck.js';

/* A deck's file read, and the deck as it's being edited: every change
   shown at once, undoable, and saved as a new version of the file a
   moment after the last one (never later than MAX_WAIT after the first),
   as a calendar's or board's are (planView.jsx). A version saved
   elsewhere meanwhile (an agent's write_file, another tab) comes in under the
   changes made here (mergeDeck.js), and a save only ever goes on top of the
   version it was made on: the server answers with a newer one instead, to bring
   in first. */

/** The deck in `asset`, read: { deck, id } or { error }. */
export function useDeckFile(asset) {
  // Text just saved from here (a new deck, say) draws in the first frame,
  // not after a moment of loading.
  const [state, setState] = useState(() => {
    const t = keptText(asset.id);
    return t == null ? null : { deck: D.readDeck(t), text: t, id: asset.id };
  });
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    setState((s) => (s?.id === id ? s : null));
    if (!url) return;
    pageText({ id, url })
      .then((t) => on && setState({ deck: D.readDeck(t), text: t, id }))
      .catch(
        (e) =>
          on &&
          setState({
            error: e?.plain ? e.message : 'These slides couldn’t be read.',
            id,
          }),
      );
    return () => {
      on = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!url]);
  return state;
}

const QUIET = 1200;
const MAX_WAIT = 8000;
const HISTORY = 120;
// Versions kept here by id, to find the one a version came from.
const KEEP = 24;
// Saves refused in a row for a newer version before waiting a moment.
const MOST_MOVES = 4;
// How often a change that came in is said.
const TELL_EVERY = 30000;

/** Whether file version `a` was saved after `b`: only then does a
    version shown take the place of the one the editor's on (a view a
    moment behind, or the file it opened on, is older). */
export const savedAfter = (a, b) =>
  a?.created_at && b?.created_at
    ? Date.parse(a.created_at) > Date.parse(b.created_at)
    : a?.id !== b?.id;

/** The deck in `asset` to edit: { deck, error, set(fn, note, group),
    undo, redo, can: { undo, redo }, saving, flush }. `set` takes the deck
    as it is and returns the new one; changes in one `group` (a drag, a
    run of typing) a moment apart are one undo step. Without `save` (the
    file can only be read) nothing changes. */
export function useDeckDoc(asset, save, toast) {
  const file = useDeckFile(asset);
  const fresh = file?.deck && file.id === asset.id ? file : null;
  const bridge = useContext(PlanBridge);
  // The last deck read, shown while a new version loads.
  const last = useRef(null);
  if (fresh) last.current = fresh.deck;
  const [local, setLocal] = useState(null);
  const hist = useRef({ past: [], future: [], group: null, at: 0 });
  const [, bump] = useState(0);
  const dirty = useRef(false);
  const note = useRef('');
  const first = useRef(0);
  const timer = useRef(0);
  const saving = useRef(false);
  const moves = useRef(0);
  const told = useRef(0);
  // The version what's here is on ({ asset, deck }): what the next save
  // goes on top of, and what a version saved elsewhere is compared with.
  const base = useRef(null);
  // Goes up as a save ends, so a version that came in meanwhile is looked at.
  const [settled, setSettled] = useState(0);
  // Decks of versions seen here, by id.
  const known = useRef(new Map());
  const live = useRef({});
  const deck = local || fresh?.deck || last.current;
  live.current = { asset, save, deck, toast, from: bridge?.versionFrom };
  const know = (a, d) => {
    const m = known.current;
    m.delete(a.id);
    m.set(a.id, d);
    if (m.size > KEEP) m.delete(m.keys().next().value);
  };

  /** Version `a` (its deck `theirs`), saved elsewhere since the one here,
      brought in: what's changed here goes on top of it, and so does every
      undo step, so neither undo nor the next save takes it out again. */
  const takeIn = (a, theirs) => {
    know(a, theirs);
    const b = base.current;
    const cur = live.current.deck;
    // The version it was saved from: this one, an earlier one when it was
    // made from what was here a moment ago, or one between.
    const from = live.current.from;
    let at = from?.(a.id);
    for (
      let i = 0;
      at && at !== b.asset.id && !known.current.has(at) && i < 40;
      i++
    )
      at = from(at);
    const root = (at && known.current.get(at)) || b.deck;
    base.current = { asset: a, deck: theirs };
    const h = hist.current;
    const over = (d) => mergeDeck(root, theirs, d).deck;
    h.past = h.past.map(over);
    h.future = h.future.map(over);
    h.group = null;
    const { deck: next, clashes } = cur
      ? mergeDeck(root, theirs, cur)
      : { deck: theirs, clashes: 0 };
    if (next === theirs || D.writeDeck(next) === D.writeDeck(theirs)) {
      // Everything here is in it already. (Shown from here: the view may
      // not have read that version yet.)
      dirty.current = false;
      clearTimeout(timer.current);
      live.current.deck = theirs;
      setLocal(theirs);
    } else {
      live.current.deck = next;
      setLocal(next);
      if (!dirty.current) first.current = Date.now();
      dirty.current = true;
      later();
      // Said once in a while, not at every version an agent saves.
      if (Date.now() - told.current > TELL_EVERY) {
        told.current = Date.now();
        live.current.toast?.(
          clashes
            ? 'These slides were changed elsewhere and that came in. Where you both changed the same thing, yours is kept.'
            : 'These slides were changed elsewhere and that came in. Your changes are kept.',
          { quiet: true },
        );
      }
    }
    bump((n) => n + 1);
  };

  // A version made elsewhere (an agent, another tab) is taken in; what was
  // just saved from here reads the same and changes nothing.
  useEffect(() => {
    if (!fresh) return;
    const b = base.current;
    if (!b) {
      base.current = { asset, deck: fresh.deck };
      know(asset, fresh.deck);
      return;
    }
    if (b.asset.id === asset.id) return;
    // Only read (a canvas tile): as it's given.
    if (!live.current.save) {
      base.current = { asset, deck: fresh.deck };
      know(asset, fresh.deck);
      if (local) setLocal(null);
      return;
    }
    if (saving.current || !savedAfter(asset, b.asset)) return;
    takeIn(asset, fresh.deck);
  }, [fresh, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const { asset: a, save: s, deck: d, toast: t } = live.current;
    if (!dirty.current || !s || !d || saving.current) return;
    const text = D.writeDeck(d);
    // Just as the version it's on: nothing to save.
    const on = base.current || { asset: a, deck: d };
    on.text ??= D.writeDeck(on.deck);
    if (text === on.text) {
      dirty.current = false;
      return;
    }
    dirty.current = false;
    saving.current = true;
    bump((n) => n + 1);
    let out = null;
    try {
      out = await s(
        on.asset,
        text,
        (note.current || 'Edited the slides').slice(0, 120),
        { guard: true },
      );
    } catch {
      out = null;
    }
    saving.current = false;
    const newer = out?.moved || out?.behind;
    if (newer && typeof out.text === 'string') {
      // Saved elsewhere since (nothing saved), or a moment before (this
      // save is beside it): that comes in first, then a save on top of it.
      dirty.current = true;
      keepText(newer.id, out.text);
      let theirs = null;
      try {
        theirs = D.readDeck(out.text);
      } catch {
        theirs = null;
      }
      if (theirs) takeIn(newer, theirs);
      else if (moves.current === 0)
        t?.(
          'A newer version of these slides couldn’t be read, so your changes wait to be saved.',
          { bad: true },
        );
      moves.current += 1;
      clearTimeout(timer.current);
      timer.current = setTimeout(
        () => live.current.flushNow?.(),
        moves.current < MOST_MOVES ? 0 : 5000,
      );
      bump((n) => n + 1);
      return;
    }
    moves.current = 0;
    if (out?.asset?.id) {
      note.current = '';
      keepText(out.asset.id, text);
      base.current = { asset: out.asset, deck: d, text };
      know(out.asset, d);
    } else {
      dirty.current = true;
      t?.('Those changes couldn’t be saved. They’ll be tried again.', {
        bad: true,
      });
      timer.current = setTimeout(() => live.current.flushNow?.(), 5000);
    }
    bump((n) => n + 1);
    // A version that came in while it saved: brought in now.
    setSettled((n) => n + 1);
    // Changed while it saved: saved next.
    if (dirty.current && out?.asset?.id) later();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  live.current.flushNow = flush;
  const later = () => {
    clearTimeout(timer.current);
    const wait = Math.max(
      0,
      Math.min(QUIET, first.current + MAX_WAIT - Date.now()),
    );
    timer.current = setTimeout(() => live.current.flushNow?.(), wait);
  };
  const commit = (next, why) => {
    if (!dirty.current) first.current = Date.now();
    dirty.current = true;
    if (why)
      note.current =
        note.current && note.current !== why ? 'Edited the slides' : why;
    setLocal(next);
    later();
  };
  const set = useCallback((fn, why = '', group = null) => {
    const cur = live.current.deck;
    if (!cur || !live.current.save) return;
    const next = typeof fn === 'function' ? fn(cur) : fn;
    if (!next || next === cur) return;
    const h = hist.current;
    const now = Date.now();
    // One step for a drag or a run of typing.
    if (!(group && h.group === group && now - h.at < 1500)) {
      h.past.push(cur);
      if (h.past.length > HISTORY) h.past.shift();
    }
    h.future = [];
    h.group = group;
    h.at = now;
    live.current.deck = next;
    commit(next, why);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const travel = (back) => {
    const h = hist.current;
    const cur = live.current.deck;
    const from = back ? h.past : h.future;
    if (!from.length || !cur) return null;
    const next = from.pop();
    (back ? h.future : h.past).push(cur);
    h.group = null;
    live.current.deck = next;
    commit(next, back ? 'Undid a change' : 'Redid a change');
    bump((n) => n + 1);
    return next;
  };
  // Put away or gone: what's waiting is saved now.
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [flush]);
  return {
    deck,
    error: !deck && file?.error && file.id === asset.id ? file.error : null,
    set,
    undo: () => travel(true),
    redo: () => travel(false),
    can: {
      undo: hist.current.past.length > 0,
      redo: hist.current.future.length > 0,
    },
    // The deck as it is this moment, before the editor draws it again (a
    // change just made, as the agent's check sends it).
    now: () => live.current.deck,
    saving: saving.current || dirty.current,
    flush,
  };
}
