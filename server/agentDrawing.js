import { take, uuid } from './jobs.js';
import { ToolError } from './mcpProtocol.js';
import {
  BOARD_H,
  BOARD_INSET,
  BOARD_W,
  FONT_SIZE,
  GEO_NAME,
  MAX_MARKS,
  MAX_POINTS,
  NOTE_W,
  boundsOf,
  canHold,
  readMark,
} from '../src/backend/draw/marks.js';

/* Agents' marks on a Drawing node, for Fil's MCP tools add_drawing, draw
   and get_drawing (server/mcpTools.js): what an agent gives, made into
   marks as the studio keeps them (src/backend/draw/marks.js, every one
   through readMark), and written to canvas_marks as public.draw_marks
   writes them. The server writes as the
   service role, so it makes the function's checks itself: the caller can
   edit the canvas and it's out of the Trash (the tools open it with
   openCanvas's edit), the drawing is a Drawing node on it, at most 200
   marks a call, each under 64 KB, at most 10,000 on a drawing, and only
   that drawing's own marks are changed or removed. */

export const CALL_MAX = 200;
const DATA_MAX = 65536;
const R = (v) => Math.round(v * 10) / 10;
// A letter's width, about, as a share of its size, in each font.
const LETTER = { draw: 0.6, sans: 0.56, serif: 0.5, mono: 0.62 };
const TEXT_PAD = 4;

/** How many lines `text` takes at `size` in `font`, wrapped at `width`
    (or at its own line breaks alone), and its longest line's width. */
function linesOf(text, font, size, width = null) {
  const per = (LETTER[font] || 0.6) * size;
  const lines = String(text || '').split('\n');
  const longest = Math.max(...lines.map((l) => l.length * per), size);
  const count = width
    ? lines.reduce(
        (n, l) =>
          n + Math.max(1, Math.ceil((l.length * per) / Math.max(10, width))),
        0,
      )
    : lines.length;
  return { count, longest };
}

/** Mark `m` as given, with the size the studio would give it where it
    has none: a sticky note square at 200 and as tall as its words, text
    as wide as its words (or wrapped at its width), a shape the size the
    shape tool makes, wide enough for its words. */
function sized(m) {
  const font = m.font || 'draw';
  const size = FONT_SIZE[m.size] || FONT_SIZE.m;
  if (m.t === 'note') {
    const w = m.w ?? NOTE_W;
    const fs = size * 0.75;
    return {
      ...m,
      w,
      h:
        m.h ??
        Math.max(w, R(linesOf(m.text, font, fs, w - 32).count * fs * 1.3 + 40)),
    };
  }
  if (m.t === 'text') {
    if (m.auto === false || (m.auto == null && m.w != null)) {
      const { count } = linesOf(m.text, font, size, m.w - TEXT_PAD * 2);
      return {
        ...m,
        auto: false,
        h: m.h ?? R(Math.max(1, count) * size * 1.3 + TEXT_PAD * 2),
      };
    }
    const { count, longest } = linesOf(m.text, font, size);
    return {
      ...m,
      auto: true,
      w: R(longest + TEXT_PAD * 2),
      h: R(count * size * 1.3 + TEXT_PAD * 2),
    };
  }
  if (m.t === 'geo') {
    const geo = m.geo || 'rectangle';
    const [gw, gh] =
      geo === 'arrow-right'
        ? [180, 100]
        : geo === 'bubble'
          ? [200, 140]
          : [160, ['rectangle', 'cloud', 'hexagon'].includes(geo) ? 112 : 160];
    const w =
      m.w ??
      (m.text
        ? Math.max(
            gw,
            Math.min(480, R(linesOf(m.text, font, size).longest + 48)),
          )
        : gw);
    return {
      ...m,
      w,
      h:
        m.h ??
        (m.text
          ? Math.max(
              gh,
              R(linesOf(m.text, font, size, w - 32).count * size * 1.3 + 32),
            )
          : gh),
    };
  }
  return m;
}

/** A mark's data as Postgres keeps it in jsonb, about: its text, with a
    space after each colon and comma. */
const storedBytes = (d) =>
  Buffer.byteLength(JSON.stringify(d).replace(/[,:]/g, '$& '), 'utf8');

/** The rows a call writes to a drawing whose marks are now `list` ([{ id,
    z, d }], canvasRead.js readBoard's): marks in `add` (new, on top, each
    with a `ref` of the agent's own for arrows to hold on to), in `change`
    (marks on the drawing by id, the fields given over theirs, null
    clearing one) and the ids in `remove`, all checked first. Returns {
    rows: [{ id, z, data }], made (the new ids), refs (new ids by ref) }. */
export function marksFrom(list, { add = [], change = [], remove = [] }) {
  if (add.length + change.length + remove.length > CALL_MAX)
    throw new ToolError(
      `At most ${CALL_MAX} marks a call: add, change and remove the rest in another.`,
    );
  const on = new Map(list.map((m) => [m.id, m]));
  const gone = new Set();
  for (const [i, id] of remove.entries()) {
    if (!on.has(id))
      throw new ToolError(
        `remove[${i}]: there’s no mark ${id} on this drawing. get_drawing lists them.`,
      );
    gone.add(id);
  }
  const changed = new Set();
  for (const [i, c] of change.entries()) {
    if (!on.has(c.id))
      throw new ToolError(
        `change[${i}]: there’s no mark ${c.id} on this drawing. get_drawing lists them.`,
      );
    if (changed.has(c.id) || gone.has(c.id))
      throw new ToolError(
        `change[${i}]: mark ${c.id} is named twice in this call.`,
      );
    changed.add(c.id);
  }
  const refs = new Map();
  for (const [i, m] of add.entries()) {
    if (m.ref == null) continue;
    if (refs.has(m.ref) || on.has(m.ref))
      throw new ToolError(
        `add[${i}].ref “${m.ref}” names two marks: give each its own.`,
      );
    refs.set(m.ref, crypto.randomUUID());
  }
  let z = list.reduce((top, m) => Math.max(top, +m.z || 0), 0);
  const fresh = add.map(({ ref, ...raw }, i) => ({
    id: ref != null ? refs.get(ref) : crypto.randomUUID(),
    z: ++z,
    raw,
    given: new Set(Object.keys(raw)),
    at: `add[${i}]`,
  }));
  const edits = change.map((c, i) => {
    const was = on.get(c.id);
    const raw = { ...was.d };
    for (const [k, v] of Object.entries(c))
      if (k !== 'id') v === null ? delete raw[k] : (raw[k] = v);
    // Sizes that follow the words are worked out again when they change:
    // text that sizes itself (unless it's given a width, to wrap at), and
    // a sticky note's height.
    const words = ['text', 'size', 'font'].some((k) => k in c);
    if (raw.t === 'text' && c.w != null) raw.auto = false;
    else if (raw.t === 'text' && raw.auto && words) delete raw.w;
    if (raw.t === 'note' && words && c.h == null) delete raw.h;
    if (raw.t === 'text' && words && c.h == null) delete raw.h;
    return {
      id: c.id,
      z: was.z,
      raw,
      given: new Set(Object.keys(c)),
      at: `change[${i}]`,
    };
  });
  // Where every mark is, for the ends that hold on to them: those staying,
  // then these, the arrows and lines last.
  const boxes = new Map(
    list.filter((m) => !gone.has(m.id)).map((m) => [m.id, m.d]),
  );
  const all = [...fresh, ...edits];
  for (const m of all)
    if (m.raw.t !== 'arrow' && m.raw.t !== 'line')
      m.d = shaped(m, m.raw, boxes);
  for (const m of all) {
    if (m.d) continue;
    const raw = { ...m.raw };
    // An end given here must hold on to a mark there; one kept from
    // before stays as it was, even when what it held is gone.
    for (const end of ['sb', 'eb']) {
      if (!raw[end] || !m.given.has(end)) continue;
      const id =
        refs.get(raw[end].id) || (uuid(raw[end].id) ? raw[end].id : null);
      if (!id || !boxes.has(id))
        throw new ToolError(
          `${m.at}.${end} holds on to “${raw[end].id}”, which isn’t a mark on this drawing: give a ref from add, or an id from get_drawing.`,
        );
      if (id === m.id)
        throw new ToolError(`${m.at}.${end} holds on to itself.`);
      if (!canHold(boxes.get(id)))
        throw new ToolError(
          `${m.at}.${end}: an arrow or line holds on to a shape, sticky note, text, stroke or stamp, not another line.`,
        );
      raw[end] = { ...raw[end], id };
    }
    // Ends held on to need no points: they're where the marks are.
    if (!(Array.isArray(raw.pts) && raw.pts.length === 4)) {
      if (!boxes.has(raw.sb?.id) || !boxes.has(raw.eb?.id))
        throw new ToolError(
          `${m.at}.pts: an arrow or line needs its two ends, [x1, y1, x2, y2], unless sb and eb hold them on to two marks.`,
        );
      const at = (bd) => {
        const b = boundsOf(boxes.get(bd.id), boxes);
        return [R(b.x + b.w * (bd.nx ?? 0.5)), R(b.y + b.h * (bd.ny ?? 0.5))];
      };
      Object.assign(raw, { x: 0, y: 0, pts: [...at(raw.sb), ...at(raw.eb)] });
    }
    m.d = shaped(m, raw, boxes);
  }
  const rows = all.map((m) => {
    if (storedBytes(m.d) >= DATA_MAX)
      throw new ToolError(
        `${m.at} is too big: a mark is under 64 KB. Split a long stroke into several.`,
      );
    return { id: m.id, z: m.z, data: m.d };
  });
  return { rows, made: new Set(fresh.map((m) => m.id)), refs };
}

/** Mark `m`'s fields `raw` read as the studio reads them, with its size,
    and kept in `boxes` for the ends that hold on to it. */
function shaped(m, raw, boxes) {
  if (raw.t === 'draw' || raw.t === 'highlight') {
    if (
      !(
        Array.isArray(raw.pts) &&
        raw.pts.length >= 2 &&
        raw.pts.length % 2 === 0
      )
    )
      throw new ToolError(
        `${m.at}.pts: a stroke is its points from x, y, as [x0, y0, x1, y1, …].`,
      );
    if (raw.pts.length > MAX_POINTS * 2)
      throw new ToolError(
        `${m.at}.pts: a stroke has at most ${MAX_POINTS} points. Carry on in another stroke.`,
      );
  }
  const d = readMark(sized(raw));
  if (!d)
    throw new ToolError(
      `${m.at}.t: “${raw.t}” isn’t a mark. It’s geo, note, text, arrow, line, draw, highlight or stamp.`,
    );
  boxes.set(m.id, d);
  return d;
}

/** Writes drawing `board` on `canvas` as `user`: `rows` (marksFrom's,
    `made` the new ones) and the marks in `remove` taken off the drawing.
    A removed mark keeps its row, as the studio's do, so the change
    reaches everyone live and Undo there can bring it back. `live` is how
    many marks the drawing has now; returns how many it has after. */
export async function writeMarks(
  admin,
  canvas,
  board,
  user,
  { rows = [], made = new Set(), remove = [], live = 0 },
) {
  const after = live + made.size - remove.length;
  if (after > MAX_MARKS)
    throw new ToolError(
      `A drawing holds at most ${MAX_MARKS.toLocaleString('en-US')} marks. Start another drawing for more.`,
    );
  const now = new Date().toISOString();
  if (remove.length)
    take(
      await admin
        .from('canvas_marks')
        .update({ deleted_at: now, updated_at: now, edited_by: user.id })
        .in('id', remove)
        .eq('canvas_id', canvas.id)
        .eq('board', board)
        .is('deleted_at', null),
    );
  const base = {
    canvas_id: canvas.id,
    workspace_id: canvas.workspace_id,
    board,
  };
  // The marks changed are this drawing's own (marksFrom found each on it),
  // so writing them by id changes nothing else.
  const edits = rows.filter((r) => !made.has(r.id));
  if (edits.length)
    take(
      await admin.from('canvas_marks').upsert(
        edits.map((r) => ({
          id: r.id,
          ...base,
          z: r.z,
          data: r.data,
          edited_by: user.id,
          updated_at: now,
          deleted_at: null,
        })),
        { onConflict: 'id' },
      ),
    );
  const adds = rows.filter((r) => made.has(r.id));
  if (adds.length)
    take(
      await admin.from('canvas_marks').insert(
        adds.map((r) => ({
          id: r.id,
          ...base,
          z: r.z,
          data: r.data,
          author_id: user.id,
          edited_by: user.id,
        })),
      ),
    );
  return after;
}

/** A new Drawing node's frame for a board `width` × `height` (the studio's
    800 × 520 when not given): { w, h } as its content keeps them. */
export const frameFor = (width, height) => ({
  w: Math.round(width ?? BOARD_W) + BOARD_INSET * 2,
  h: Math.round(height ?? BOARD_H),
});

const KIND = {
  draw: 'stroke',
  highlight: 'highlight',
  arrow: 'arrow',
  line: 'line',
  text: 'text',
  note: 'sticky note',
  stamp: 'stamp',
};
/** Mark `m` ({ id, z, d }) as get_drawing lists it: what it is, its box
    on the board (`all`: every mark's data by id, for arrows' ends), and
    its fields as draw takes them, a stroke's points counted, not listed. */
export function markOut(m, all) {
  const d = m.d;
  const b = boundsOf(d, all);
  const { pts, pr, ...rest } = d;
  return {
    id: m.id,
    kind: d.t === 'geo' ? GEO_NAME[d.geo].toLowerCase() : KIND[d.t],
    box: { x: R(b.x), y: R(b.y), w: R(b.w), h: R(b.h) },
    fields:
      d.t === 'draw' || d.t === 'highlight'
        ? { ...rest, points: pts.length / 2 }
        : d,
  };
}
