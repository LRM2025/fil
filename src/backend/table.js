/* Tables: rows and columns of words on the canvas, as FigJam's are. A
   table node is a document node (`table: true` on its content) whose text
   is a Markdown table as GitHub writes them, its header row first, so it
   feeds prompts and agents as the words they read best. A cell's lines
   are written with <br> between them and its | as \|; a column's
   alignment is its divider's (:--, :-:, --:).

   How it's laid out lives on the node beside the text (`layoutOf`):
   `cols`, each column's width in px (the node as wide as them all),
   `rowH`, a row's least height (0 for as tall as its words), `fills`, a
   cell's colour by "row:column", `head: false` for a first row like the
   rest, and `h`, the least height of the whole table, which its rows share.

   Plain functions, for the browser and the server alike. */

/** Whether document node content `c` is a table. */
export const isTableDoc = (c) => c?.table === true;
export const TABLE_NAME = 'Table';
// A new table: a header row and three more, three columns wide.
export const NEW_COLS = 3,
  NEW_ROWS = 4;
// A column as it starts, and the narrowest one or the lowest row there is.
export const COL_W = 180,
  MIN_COL = 48,
  MIN_ROW = 34;
// As many as a table holds.
export const MAX_COLS = 60,
  MAX_ROWS = 1000;
// The colours a cell can be, as table.css draws them.
export const TABLE_COLORS = [
  'gray',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
];
const ALIGNS = ['', 'left', 'center', 'right'];

/* ---------- reading and writing ---------- */

const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A Markdown table row's cells, its \| kept as | and <br> as lines. */
function cellsOf(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      out.push(cur);
      cur = '';
    } else cur += s[i];
  }
  out.push(cur);
  return out.map((x) => x.trim().replace(/<br\s*\/?>/gi, '\n'));
}
const alignOf = (d) => {
  const s = d.trim();
  return s.startsWith(':') && s.endsWith(':')
    ? 'center'
    : s.endsWith(':')
      ? 'right'
      : s.startsWith(':')
        ? 'left'
        : '';
};
/** Table `t` with every row as long as its longest, `align` too. */
function square(t) {
  const n = Math.min(MAX_COLS, Math.max(1, ...t.cells.map((r) => r.length)));
  const cells = t.cells
    .slice(0, MAX_ROWS)
    .map((r) => Array.from({ length: n }, (_, i) => String(r[i] ?? '')));
  const align = Array.from({ length: n }, (_, i) =>
    ALIGNS.includes(t.align?.[i]) ? t.align[i] : '',
  );
  return { cells, align };
}
/** An empty table `cols` wide and `rows` tall. */
export const blankTable = (cols = NEW_COLS, rows = NEW_ROWS) => ({
  cells: Array.from({ length: rows }, () => Array(cols).fill('')),
  align: Array(cols).fill(''),
});

/** The table in `text` ({ cells, align }, its header row first): its
    first Markdown table, else its lines with tabs between cells, else an
    empty one. */
export function readTable(text = '') {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  for (let i = 0; i + 1 < lines.length; i++) {
    if (
      !lines[i].includes('|') ||
      !DIVIDER.test(lines[i + 1]) ||
      !/-/.test(lines[i + 1])
    )
      continue;
    const cells = [cellsOf(lines[i])];
    const align = cellsOf(lines[i + 1]).map(alignOf);
    let j = i + 2;
    while (j < lines.length && lines[j].trim() && lines[j].includes('|'))
      cells.push(cellsOf(lines[j++]));
    return square({ cells, align });
  }
  const filled = lines.filter((l) => l.trim());
  if (!filled.length) return blankTable();
  return square({
    cells: filled.map((l) => l.split('\t').map((x) => x.trim())),
    align: [],
  });
}

const escape = (s) =>
  String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, '<br>');
const divider = (a) =>
  a === 'center'
    ? ':---:'
    : a === 'right'
      ? '---:'
      : a === 'left'
        ? ':---'
        : '---';

/** Table `t` as Markdown: a header row, its divider, then the rest. */
export function writeTable(t) {
  const { cells, align } = square(t);
  const row = (r) => `| ${r.map(escape).join(' | ')} |`;
  return [
    row(cells[0]),
    `| ${align.map(divider).join(' | ')} |`,
    ...cells.slice(1).map(row),
  ].join('\n');
}

/** How node content `c` lays out table `t`: { cols, rowH, fills, head, h },
    a width for every column (new ones as wide as the rest on average)
    and a least height for every row. */
export function layoutOf(c, t) {
  const n = t.cells[0].length,
    m = t.cells.length;
  const was = Array.isArray(c?.cols) ? c.cols : [];
  const known = was.filter((x) => x > 0);
  const avg = known.length
    ? known.reduce((a, b) => a + b, 0) / known.length
    : COL_W;
  return {
    cols: Array.from({ length: n }, (_, i) =>
      Math.max(MIN_COL, Math.round(was[i] > 0 ? was[i] : avg)),
    ),
    rowH: Array.from({ length: m }, (_, i) =>
      Math.max(0, Math.round(+c?.rowH?.[i] || 0)),
    ),
    fills:
      c?.fills && typeof c.fills === 'object' && !Array.isArray(c.fills)
        ? c.fills
        : {},
    head: c?.head !== false,
    h: Math.max(0, Math.round(+c?.h || 0)),
  };
}

/** Table node content `c` written anew as `text` (by the chat or an
    agent): { text, fields }, the text as its Markdown table alone, its
    widths kept while its columns are as many (else each as wide as its
    words), its colours and row heights kept only while its rows and
    columns are both as many, and the node as wide as its columns. */
export function rewrittenTable(c, text) {
  const t = readTable(text);
  const cols = t.cells[0].length,
    rows = t.cells.length;
  const sameCols = colCount(c) === cols;
  const before = c?.textId ? null : readTable(c?.text || '');
  const same = sameCols && before?.cells.length === rows;
  const L = layoutOf(
    {
      ...c,
      cols: sameCols ? c?.cols : fitCols(t),
      ...(same ? {} : { fills: {}, rowH: null }),
    },
    t,
  );
  return {
    text: writeTable(t),
    fields: { ...layoutFields(L), w: L.cols.reduce((a, b) => a + b, 0) },
  };
}

/** How many columns table node content `c` has: as many as it has
    widths for, else as its header row has. */
export function colCount(c) {
  if (Array.isArray(c?.cols) && c.cols.length)
    return Math.min(MAX_COLS, c.cols.length);
  const line = String(c?.text || '')
    .split('\n')
    .find((l) => l.includes('|'));
  return line ? Math.min(MAX_COLS, cellsOf(line).length) : NEW_COLS;
}
// A table node is as wide as its columns, from wide enough for its header
// to as wide as a canvas wants.
export const TABLE_MIN_W = 160,
  TABLE_MAX_W = 16000;
/** The width table node content `c` is drawn at: its own, else its
    columns' together. */
export const tableWidth = (c) =>
  c?.w > 0
    ? c.w
    : Array.isArray(c?.cols) && c.cols.length
      ? c.cols.reduce((a, b) => a + (+b || 0), 0)
      : colCount(c) * COL_W;
/** The narrowest table node content `c` can be: each column at its least. */
export const tableMinWidth = (c) =>
  Math.max(TABLE_MIN_W, colCount(c) * MIN_COL);
/** Column widths `cols` scaled to add up to `w` (the table's corner
    dragged), each keeping its share, none narrower than MIN_COL: the
    narrow ones held there, the rest sharing what's left. */
export function scaleCols(cols, w) {
  const low = new Set();
  let out = cols;
  for (let i = 0; i <= cols.length; i++) {
    const rest = cols.reduce((a, x, j) => a + (low.has(j) ? 0 : x), 0) || 1;
    const room = Math.max(0, w - low.size * MIN_COL);
    out = cols.map((x, j) => (low.has(j) ? MIN_COL : (x / rest) * room));
    const under = out.map((x, j) => !low.has(j) && x < MIN_COL);
    if (!under.some(Boolean)) break;
    under.forEach((u, j) => u && low.add(j));
  }
  return out.map((x) => Math.max(MIN_COL, Math.round(x)));
}

/** Widths for table `t`'s columns from their words, for a table made
    whole (pasted, or by the chat or an agent): each as wide as its longest
    line, about 7 px a letter, from 64 to 360 px (longer lines wrap). */
export function fitCols(t) {
  return t.cells[0].map((_, c) => {
    const longest = Math.max(
      ...t.cells.map((r) =>
        Math.max(
          ...String(r[c] ?? '')
            .replace(/\*\*|__|[*`~]/g, '')
            .split('\n')
            .map((l) => l.length),
        ),
      ),
    );
    return Math.round(Math.min(360, Math.max(64, longest * 7.2 + 24)));
  });
}

/** Layout `L` as the fields a node keeps: rows of no set height and
    colours that aren't TABLE_COLORS left out. */
export function layoutFields(L) {
  const fills = {};
  for (const [k, v] of Object.entries(L.fills || {}))
    if (TABLE_COLORS.includes(v) && /^\d+:\d+$/.test(k)) fills[k] = v;
  const rowH = L.rowH.some((x) => x > 0)
    ? L.rowH.map((x) => Math.round(x))
    : null;
  return {
    cols: L.cols.map((x) => Math.round(x)),
    rowH,
    fills,
    head: L.head !== false,
    h: Math.round(L.h || 0) || null,
  };
}

/* ---------- changes ---------- */

const seq = (from, to) =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** Table `t` and layout `L` rebuilt from `rows` and `cols`, the old index
    each new row or column comes from, or -1 for a new one (as wide as
    `w`). A new row takes the colours of row `likeRow`, a new column those
    of `likeCol`. */
function rebuild(
  t,
  L,
  rows,
  cols,
  { w = COL_W, likeRow = -1, likeCol = -1 } = {},
) {
  const cells = rows.map((r) =>
    cols.map((c) => (r >= 0 && c >= 0 ? t.cells[r][c] : '')),
  );
  const fills = {};
  rows.forEach((r, i) =>
    cols.forEach((c, j) => {
      const from = [r >= 0 ? r : likeRow, c >= 0 ? c : likeCol];
      const f =
        from[0] >= 0 && from[1] >= 0 && L.fills[`${from[0]}:${from[1]}`];
      if (f) fills[`${i}:${j}`] = f;
    }),
  );
  return {
    t: { cells, align: cols.map((c) => (c >= 0 ? t.align[c] || '' : '')) },
    L: {
      ...L,
      cols: cols.map((c) => (c >= 0 ? L.cols[c] : w)),
      rowH: rows.map((r) => (r >= 0 ? L.rowH[r] || 0 : 0)),
      fills,
    },
  };
}
const rowsOf = (t) => seq(0, t.cells.length);
const colsOf = (t) => seq(0, t.cells[0].length);

/** A new row at `at`, coloured as the body row beside it. */
export function insertRow(t, L, at) {
  if (t.cells.length >= MAX_ROWS) return { t, L };
  const m = t.cells.length;
  at = Math.max(0, Math.min(m, at));
  const first = L.head ? 1 : 0;
  const like = at - 1 >= first ? at - 1 : at < m && at >= first ? at : -1;
  return rebuild(t, L, [...seq(0, at), -1, ...seq(at, m)], colsOf(t), {
    likeRow: like,
  });
}
/** A new column at `at`, `w` wide, coloured as the one beside it. */
export function insertCol(t, L, at, w = null) {
  const n = t.cells[0].length;
  if (n >= MAX_COLS) return { t, L };
  at = Math.max(0, Math.min(n, at));
  const like = at > 0 ? at - 1 : n ? 0 : -1;
  return rebuild(t, L, rowsOf(t), [...seq(0, at), -1, ...seq(at, n)], {
    w: w ?? (like >= 0 ? L.cols[like] : COL_W),
    likeCol: like,
  });
}
/** Without row `at` (a table keeps one). */
export function removeRow(t, L, at) {
  if (t.cells.length <= 1) return { t, L };
  return rebuild(
    t,
    L,
    rowsOf(t).filter((r) => r !== at),
    colsOf(t),
  );
}
/** Without column `at` (a table keeps one). */
export function removeCol(t, L, at) {
  if (t.cells[0].length <= 1) return { t, L };
  return rebuild(
    t,
    L,
    rowsOf(t),
    colsOf(t).filter((c) => c !== at),
  );
}
const moved = (list, from, to) => {
  const out = list.filter((x) => x !== from);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, from);
  return out;
};
/** Row `from` moved to be row `to`. */
export const moveRow = (t, L, from, to) =>
  rebuild(t, L, moved(rowsOf(t), from, to), colsOf(t));
/** Column `from` moved to be column `to`. */
export const moveCol = (t, L, from, to) =>
  rebuild(t, L, rowsOf(t), moved(colsOf(t), from, to));
/** A copy of row `at` under it. */
export const duplicateRow = (t, L, at) =>
  rebuild(
    t,
    L,
    [...seq(0, at + 1), at, ...seq(at + 1, t.cells.length)],
    colsOf(t),
  );
/** A copy of column `at` beside it. */
export const duplicateCol = (t, L, at) =>
  rebuild(t, L, rowsOf(t), [
    ...seq(0, at + 1),
    at,
    ...seq(at + 1, t.cells[0].length),
  ]);

/** The body rows (not the header row) in order of column `col`: numbers
    as numbers, A to Z (or Z to A, `desc`), empty cells last. */
export function sortRows(t, L, col, desc = false) {
  const first = L.head ? 1 : 0;
  const num = (s) => {
    const m = String(s).replace(/[,\s$€£¥%]/g, '');
    return /^-?\d+(\.\d+)?$/.test(m) ? Number(m) : null;
  };
  const body = seq(first, t.cells.length).sort((a, b) => {
    const x = t.cells[a][col].trim(),
      y = t.cells[b][col].trim();
    if (!x || !y) return !x && !y ? a - b : x ? -1 : 1;
    const nx = num(x),
      ny = num(y);
    const d =
      nx != null && ny != null
        ? nx - ny
        : x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' });
    return (desc ? -d : d) || a - b;
  });
  return rebuild(t, L, [...seq(0, first), ...body], colsOf(t));
}

/** Cell `r`, `c` of table `t` holding `text`. */
export function setCell(t, r, c, text) {
  if (!t.cells[r] || c >= t.cells[r].length) return t;
  return {
    ...t,
    cells: t.cells.map((row, i) =>
      i === r ? row.map((x, j) => (j === c ? String(text ?? '') : x)) : row,
    ),
  };
}
/** Where cell `r`, `c` of table `was` is in table `now`, the table changed
    around it meanwhile (in another tab, or by an agent): its row found again by
    its other cells (rows added, moved, sorted or taken away), its column by its
    header (columns added or taken away), the nearest where several match. null
    when it's gone, or rows and columns both changed. */
export function followCell(was, now, r, c) {
  const W = was.cells,
    N = now.cells;
  if (!N.length) return null;
  // A cell that's only just there (Tab into a new last row): as it is.
  if (!W[r] || c >= W[0].length)
    return N[r] && c < N[0].length ? { r, c } : null;
  const nearest = (list, i) =>
    [...list].sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0] ?? null;
  const cols = W[0].length === N[0].length;
  let c2 = c;
  if (!cols) {
    if (W.length !== N.length && r === 0) return null;
    // By its header, or, the header being typed in, by the column below it.
    const key = (t, j) =>
      r === 0
        ? t
            .slice(1)
            .map((row) => row[j] ?? '')
            .join('\u0001')
        : (t[0][j] ?? '');
    c2 = nearest(
      N[0].map((_, j) => j).filter((j) => key(N, j) === key(W, c)),
      c,
    );
    if (c2 == null) return null;
    if (W.length === N.length) return { r, c: c2 };
    return null;
  }
  const key = (t, i) => t[i].map((x, j) => (j === c ? '' : x)).join('\u0001');
  if (N[r] && key(N, r) === key(W, r)) return { r, c };
  const r2 = nearest(
    N.map((_, i) => i).filter((i) => key(N, i) === key(W, r)),
    r,
  );
  if (r2 != null) return { r: r2, c };
  // Its row's other cells typed in since, the rows as they were: still it.
  return W.length === N.length ? { r, c } : null;
}

/** Undoing or redoing a step that took table text `had` to `want` when
    the table is `now`: the cells the step changed set as `want` has them,
    every other cell as `now` has it, so what was typed elsewhere since stays.
    The text, or null when it can't be done cell by cell (rows or columns added,
    moved or taken away, or a cell the step changed that has changed again
    since). */
export function undoCells(had, want, now) {
  const [a, b, n] = [had, want, now].map((x) => readTable(x));
  const shape = (t) => `${t.cells.length}x${t.cells[0]?.length || 0}`;
  if (shape(a) !== shape(b) || shape(a) !== shape(n)) return null;
  const cells = n.cells.map((row) => [...row]);
  for (const [r, row] of b.cells.entries())
    for (const [c, x] of row.entries()) {
      if (x === a.cells[r][c]) continue;
      if (n.cells[r][c] !== a.cells[r][c]) return null;
      cells[r][c] = x;
    }
  const align = b.align.map((x, i) => (x === a.align[i] ? n.align[i] : x));
  return writeTable({ cells, align });
}

/** Column `c` aligned to `align` ('', 'left', 'center' or 'right'). */
export const setAlign = (t, c, align) => ({
  ...t,
  align: t.align.map((a, i) =>
    i === c ? (ALIGNS.includes(align) ? align : '') : a,
  ),
});

/** Cells `at` ([row, column] pairs) coloured `color`, or plain for null. */
export function setFill(L, at, color) {
  const fills = { ...L.fills };
  for (const [r, c] of at) {
    if (color && TABLE_COLORS.includes(color)) fills[`${r}:${c}`] = color;
    else delete fills[`${r}:${c}`];
  }
  return { ...L, fills };
}
/** The cells of row `r`, of column `c`, or every one, as [row, column]. */
export const rowCells = (t, r) => colsOf(t).map((c) => [r, c]);
export const colCells = (t, c) => rowsOf(t).map((r) => [r, c]);

/** `grid` (rows of cells) pasted with its top left at `r`, `c`: the table
    grows to hold it, new columns `w` wide. */
export function pasteGrid(t, L, r, c, grid, w = null) {
  let out = { t, L };
  const rows = Math.min(MAX_ROWS, r + grid.length),
    cols = Math.min(MAX_COLS, c + Math.max(0, ...grid.map((x) => x.length)));
  while (out.t.cells.length < rows)
    out = insertRow(out.t, out.L, out.t.cells.length);
  while (out.t.cells[0].length < cols)
    out = insertCol(out.t, out.L, out.t.cells[0].length, w);
  let cur = out.t;
  grid.forEach((line, i) =>
    line.forEach((x, j) => (cur = setCell(cur, r + i, c + j, x))),
  );
  return { t: cur, L: out.L };
}

/* ---------- copying in and out ---------- */

/** Text copied from a spreadsheet as rows of cells: tab-separated lines,
    a "quoted" cell holding lines or tabs of its own. A Markdown table
    reads as its cells. Null for words with no tab and no table in them. */
export function readGrid(text) {
  const s = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '');
  if (!s) return null;
  const md = s.split('\n');
  if (
    md.length > 1 &&
    md[0].includes('|') &&
    DIVIDER.test(md[1]) &&
    /-/.test(md[1])
  )
    return readTable(s).cells;
  if (!s.includes('\t')) return null;
  const rows = [[]];
  let cell = '',
    i = 0;
  while (i < s.length) {
    if (cell === '' && s[i] === '"') {
      // A quoted cell: up to the quote that isn't doubled.
      let j = i + 1,
        out = '';
      for (; j < s.length; j++) {
        if (s[j] === '"' && s[j + 1] === '"') {
          out += '"';
          j++;
        } else if (s[j] === '"') break;
        else out += s[j];
      }
      if (
        j < s.length &&
        (j + 1 === s.length || s[j + 1] === '\t' || s[j + 1] === '\n')
      ) {
        cell = out;
        i = j + 1;
        continue;
      }
    }
    if (s[i] === '\t') {
      rows.at(-1).push(cell);
      cell = '';
    } else if (s[i] === '\n') {
      rows.at(-1).push(cell);
      rows.push([]);
      cell = '';
    } else cell += s[i];
    i++;
  }
  rows.at(-1).push(cell);
  return rows.map((r) => r.map((x) => x.trim()));
}

/** Words pasted on the canvas as a table's cells: a spreadsheet's (tab-
    separated, every row as long, two rows and two columns at least) or a
    Markdown table with nothing else around it; else null. */
export function pastedGrid(text) {
  const s = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!s) return null;
  const lines = s.split('\n');
  if (
    lines.length > 2 &&
    lines.every((l) => l.includes('|')) &&
    DIVIDER.test(lines[1]) &&
    /-/.test(lines[1])
  )
    return readTable(s).cells;
  if (!s.includes('\t')) return null;
  const g = readGrid(s);
  const n = g?.[0]?.length;
  return g &&
    g.length >= 2 &&
    n >= 2 &&
    g.every((r) => r.length === n) &&
    g.some((r) => r[0])
    ? g
    : null;
}

/** The first <table> in `html` (as Google Sheets, Docs, Notion or a web
    page copy one) as rows of cells, read by `parse` (a DOMParser's); null
    without one. */
export function readHtmlGrid(html, parse) {
  if (!html || !/<table/i.test(html)) return null;
  const table = parse(html).querySelector('table');
  if (!table) return null;
  const rows = [...table.querySelectorAll('tr')].map((tr) =>
    [...tr.children]
      .filter((x) => /^T[DH]$/i.test(x.tagName))
      .flatMap((td) => {
        // A line break or a paragraph in a cell is a line of it.
        td.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        td.querySelectorAll('p, div, li').forEach((p) => p.append('\n'));
        const text = (td.textContent || '')
          .replace(/ /g, ' ')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{2,}/g, '\n')
          .trim();
        const span = Math.min(
          MAX_COLS,
          Math.max(1, Number(td.getAttribute('colspan')) || 1),
        );
        return [text, ...Array(span - 1).fill('')];
      }),
  );
  const kept = rows.filter((r) => r.length);
  return kept.length ? kept : null;
}

/** Table `t` as CSV, each cell quoted where it has to be. */
export function tableCsv(t) {
  const q = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return t.cells.map((r) => r.map(q).join(',')).join('\n') + '\n';
}
/** Table `t` as tab-separated lines, as a spreadsheet pastes them. */
export function tableTsv(t) {
  const q = (s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return t.cells.map((r) => r.map(q).join('\t')).join('\n');
}

/** "4 rows · 3 columns" of table `t` (its header row not a row of it). */
export function tableSize(t, head = true) {
  const rows = t.cells.length - (head ? 1 : 0),
    cols = t.cells[0].length;
  return `${rows.toLocaleString()} ${rows === 1 ? 'row' : 'rows'} · ${cols} ${cols === 1 ? 'column' : 'columns'}`;
}

/** Inline Markdown in a cell (**bold**, *italic*, `code`, ~~struck~~) as
    runs: { text, b, i, code, s }. Each run's `from` and `to` are where
    its words are in the cell's own text, markers left out. */
export function cellRuns(text) {
  const s = String(text ?? '');
  const out = [];
  const re =
    /(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1|(\*|_)(?=\S)([\s\S]+?)(?<=\S)\3|`([^`]+)`|~~(?=\S)([\s\S]+?)(?<=\S)~~/g;
  let last = 0,
    m;
  while ((m = re.exec(s))) {
    // An underscore inside a word is just a letter.
    if ((m[1] === '__' || m[3] === '_') && /\w/.test(s[m.index - 1] || ''))
      continue;
    if (m.index > last)
      out.push({ text: s.slice(last, m.index), from: last, to: m.index });
    const inner = m[2] ?? m[4] ?? m[5] ?? m[6];
    const lead = (m[1] || m[3] || (m[5] != null ? '`' : '~~')).length;
    out.push({
      text: inner,
      from: m.index + lead,
      to: m.index + lead + inner.length,
      ...(m[2] != null
        ? { b: true }
        : m[4] != null
          ? { i: true }
          : m[5] != null
            ? { code: true }
            : { s: true }),
    });
    last = m.index + m[0].length;
  }
  if (last < s.length)
    out.push({ text: s.slice(last), from: last, to: s.length });
  return out;
}
/** Where `n` letters into a cell's shown words are in its own text. */
export function rawOffset(text, n) {
  let seen = 0;
  for (const r of cellRuns(text)) {
    if (n <= seen + r.text.length) return r.from + (n - seen);
    seen += r.text.length;
  }
  return String(text ?? '').length;
}
