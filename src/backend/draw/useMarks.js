/* The marks of every drawing on a canvas (marks.js): read once as the
   canvas opens, kept current by live updates, and changed here first, then
   saved a moment later in batches (the draw_marks function), so a stroke shows
   at once and many strokes make one request. Each drawing has its own undo: a
   step is what each mark it changed held before and after. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase as db } from '../supabase.js';
import { readMark, forkId, sameData, MAX_MARKS } from './marks.js';

// How long changes wait to go in one request.
const BATCH_MS = 180;
// Steps with the same key this close together are one (typing, a slider).
const MERGE_MS = 1200;
const PAGE = 1000;
const UNDO_MAX = 200;

// Each saved or changed mark read once: its data object is kept until it
// changes, so the board redraws only what changed.
const reads = new WeakMap();
function read(data) {
  if (!data || typeof data !== 'object') return null;
  let d = reads.get(data);
  if (d === undefined) {
    d = readMark(data);
    reads.set(data, d);
  }
  return d;
}

const stamp = (r) => Date.parse(r.updated_at || 0) || 0;

/** The canvas's marks. `onError(message)` hears saves that fail. */
export function useMarks({ canvas, enabled = true, onError }) {
  // Saved rows by id: { id, board, z, data, updated_at }.
  const saved = useRef(new Map());
  // Changes not saved yet, by id: { board, z, data } or { board, gone }.
  const pending = useRef(new Map());
  // Which change of each id is the newest (a save clears only its own).
  const gen = useRef(new Map());
  const history = useRef(new Map());
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const errRef = useRef(onError);
  errRef.current = onError;

  /* ---------- reading ---------- */
  const applyRow = useCallback(
    (r) => {
      if (!r?.id) return;
      const had = saved.current.get(r.id);
      // An older copy of a row never replaces a newer one.
      if (had && stamp(had) > stamp(r)) return;
      if (r.deleted_at) saved.current.delete(r.id);
      else
        saved.current.set(r.id, {
          id: r.id,
          board: r.board,
          z: +r.z || 0,
          data: r.data,
          updated_at: r.updated_at,
        });
      bump();
    },
    [bump],
  );
  const load = useCallback(async () => {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from('canvas_marks')
        .select('id,board,z,data,updated_at,deleted_at')
        .eq('canvas_id', canvas.id)
        .is('deleted_at', null)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    const m = new Map();
    for (const r of rows)
      m.set(r.id, {
        id: r.id,
        board: r.board,
        z: +r.z || 0,
        data: r.data,
        updated_at: r.updated_at,
      });
    // What changed while the pages came in stays.
    for (const [id, r] of saved.current)
      if (!m.has(id) || stamp(m.get(id)) < stamp(r)) m.set(id, r);
    saved.current = m;
    bump();
  }, [canvas.id, bump]);
  // Another canvas starts afresh; the same one shown again keeps what it
  // has (changes not saved yet too) and reads what it missed.
  const shown = useRef(null);
  if (shown.current !== canvas.id) {
    shown.current = canvas.id;
    saved.current = new Map();
    pending.current = new Map();
    history.current = new Map();
  }
  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    const ch = db
      .channel('marks:' + canvas.id)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'canvas_marks',
          filter: `canvas_id=eq.${canvas.id}`,
        },
        (p) => !gone && p.new?.id && applyRow(p.new),
      )
      // Once listening, read what's there (anything sooner is in the read).
      .subscribe((status) => {
        // Read once listening; or anyway, when listening fails.
        if (
          gone ||
          !['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT'].includes(status)
        )
          return;
        load()
          .catch(() => {})
          .then(() => !gone && setReady(true));
      });
    return () => {
      gone = true;
      db.removeChannel(ch);
    };
  }, [canvas.id, enabled, applyRow, load]);

  /* ---------- the marks as they stand ---------- */
  /** Every mark of drawing `board` as it stands here: [{ id, z, d }],
      `d` read by readMark; marks it can't read are left out. */
  const boards = useMemo(() => {
    const out = new Map();
    const put = (id, board, z, data) => {
      const d = read(data);
      if (!d) return;
      if (!out.has(board)) out.set(board, []);
      out.get(board).push({ id, z, d });
    };
    for (const [id, r] of saved.current) {
      const p = pending.current.get(id);
      if (p) continue;
      put(id, r.board, r.z, r.data);
    }
    for (const [id, p] of pending.current)
      if (!p.gone) put(id, p.board, p.z, p.data);
    return out;
    // `tick` is when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  const marksOf = useCallback((board) => boards.get(board) || EMPTY, [boards]);
  /** Mark `id` as it stands: { board, z, data } or null. */
  const current = (id) => {
    const p = pending.current.get(id);
    if (p) return p.gone ? null : p;
    const r = saved.current.get(id);
    return r ? { board: r.board, z: r.z, data: r.data } : null;
  };

  /* ---------- saving ---------- */
  const timer = useRef(null);
  const flying = useRef(false);
  const failures = useRef(0);
  const flush = useCallback(async () => {
    timer.current = null;
    if (flying.current || !pending.current.size) return;
    flying.current = true;
    // One drawing per request, the oldest change first.
    const [first] = pending.current.values();
    const board = first.board;
    const sent = [];
    const put = [],
      drop = [];
    for (const [id, p] of pending.current) {
      if (p.board !== board || put.length + drop.length >= 200) continue;
      sent.push([id, gen.current.get(id)]);
      if (p.gone) drop.push(id);
      else put.push({ id, z: p.z, data: p.data });
    }
    try {
      const { data, error } = await db.rpc('draw_marks', {
        board: canvas.id,
        drawing: board,
        put,
        removed: drop,
      });
      if (error) throw error;
      failures.current = 0;
      for (const r of data || []) applyRow(r);
      // A mark dropped: gone here even before a live update says so.
      for (const id of drop) saved.current.delete(id);
      for (const [id, g] of sent)
        if (gen.current.get(id) === g) pending.current.delete(id);
      bump();
    } catch (e) {
      const msg = e?.message || String(e);
      failures.current++;
      // Changes it turned down for good (no access, too many): dropped.
      if (
        /access|Trash|too many|at most|invalid/i.test(msg) ||
        failures.current > 4
      ) {
        for (const [id, g] of sent)
          if (gen.current.get(id) === g) pending.current.delete(id);
        failures.current = 0;
        bump();
        errRef.current?.(msg);
      } else if (failures.current === 2)
        errRef.current?.('The drawing couldn’t be saved. Trying again…');
    }
    flying.current = false;
    if (pending.current.size)
      timer.current = setTimeout(
        flush,
        failures.current ? 1500 * failures.current : 0,
      );
  }, [canvas.id, applyRow, bump]);
  const schedule = useCallback(() => {
    if (!timer.current) timer.current = setTimeout(flush, BATCH_MS);
  }, [flush]);
  // Saved before leaving, as far as the page lets it.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current.size) flush();
    },
    [flush],
  );

  /** Changes marks of drawing `board`: [{ id, z?, data? } | { id, gone:
      true }]; a change without data keeps the mark's (a z alone, a move
      given in full). An undoable step unless `record` is false; steps
      with one `key` a moment apart are one. */
  const change = useCallback(
    (board, list, { record = true, key = null } = {}) => {
      const step = [];
      for (const c of list) {
        const before = current(c.id);
        let after;
        if (c.gone) after = null;
        else {
          const data = c.data ?? before?.data;
          if (!data) continue;
          after = { board, z: c.z ?? before?.z ?? 0, data };
        }
        if (!before && !after) continue;
        if (
          before &&
          after &&
          before.z === after.z &&
          sameData(before.data, after.data)
        )
          continue;
        step.push({
          id: c.id,
          before: before && { z: before.z, data: before.data },
          after: after && { z: after.z, data: after.data },
        });
        gen.current.set(c.id, (gen.current.get(c.id) || 0) + 1);
        pending.current.set(c.id, after ? after : { board, gone: true });
      }
      if (!step.length) return;
      if (record) {
        const h = history.current.get(board) || { undo: [], redo: [] };
        const last = h.undo[h.undo.length - 1];
        if (key && last?.key === key && Date.now() - last.at < MERGE_MS) {
          for (const s of step) {
            const had = last.changes.find((x) => x.id === s.id);
            if (had) had.after = s.after;
            else last.changes.push(s);
          }
          last.at = Date.now();
        } else {
          h.undo.push({ changes: step, key, at: Date.now() });
          if (h.undo.length > UNDO_MAX) h.undo.shift();
        }
        h.redo = [];
        history.current.set(board, h);
      }
      bump();
      schedule();
    },
    // `current` reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bump, schedule],
  );

  /** Undo (`back`) or redo drawing `board`'s last step. A mark changed
      elsewhere since stays as it was left. Returns the ids it touched, and
      whether some were left. */
  const travel = useCallback(
    (board, back) => {
      const h = history.current.get(board);
      const stack = h && (back ? h.undo : h.redo);
      if (!stack?.length) return null;
      const step = stack.pop();
      const ids = [];
      let theirs = false;
      for (const c of [...step.changes].reverse()) {
        const want = back ? c.before : c.after,
          had = back ? c.after : c.before;
        // As this step left it (saved since or not), or changed elsewhere.
        const now = current(c.id);
        if (had ? !now || !sameData(now.data, had.data) : !!now) {
          theirs = true;
          continue;
        }
        gen.current.set(c.id, (gen.current.get(c.id) || 0) + 1);
        pending.current.set(
          c.id,
          want ? { board, z: want.z, data: want.data } : { board, gone: true },
        );
        if (want) ids.push(c.id);
      }
      (back ? h.redo : h.undo).push(step);
      bump();
      schedule();
      return { ids, theirs };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bump, schedule],
  );
  const steps = useCallback(
    (board) => {
      const h = history.current.get(board);
      return { undo: h?.undo.length || 0, redo: h?.redo.length || 0 };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [tick],
  );

  /** Copies drawing `fromBoard` of canvas `fromCanvas` into this canvas's
      drawing `toBoard`, once: the copies' ids come from the originals',
      so it's the same copy whoever makes it. Arrows keep holding on to
      the copies of what they held. */
  const fork = useCallback(
    async (fromCanvas, fromBoard, toBoard) => {
      if (marksOf(toBoard).length) return 0;
      const rows = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db
          .from('canvas_marks')
          .select('id,z,data')
          .eq('canvas_id', fromCanvas)
          .eq('board', fromBoard)
          .is('deleted_at', null)
          .order('id')
          .range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE || rows.length >= MAX_MARKS) break;
      }
      if (!rows.length) return 0;
      const to = (id) => forkId(id, canvas.id, toBoard);
      const list = rows.map((r) => {
        const data = { ...r.data };
        if (data.sb?.id) data.sb = { ...data.sb, id: to(data.sb.id) };
        if (data.eb?.id) data.eb = { ...data.eb, id: to(data.eb.id) };
        return { id: to(r.id), z: +r.z || 0, data };
      });
      change(toBoard, list, { record: false });
      return list.length;
    },
    [canvas.id, change, marksOf],
  );

  return {
    ready,
    marksOf,
    change,
    travel,
    steps,
    fork,
    tick,
  };
}
const EMPTY = [];
