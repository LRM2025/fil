import { UNSHAPED, claude, unshaped } from './anthropic.js';
import sharp from 'sharp';
import { costCents, settleCredits, take, updateJob, uuid } from './jobs.js';
import { endFailed } from './failedRuns.js';
import { tokenUsage } from './code.js';
import { FILL_CREDITS, FILL_MODEL, FILL_OUTPUT } from './fillPrice.js';
import { readCanvas } from './canvasRead.js';
import * as G from './canvasGraph.js';
import { rasterPath, tokenUsd } from './models.js';
import { FIT_SIDE, MAX_BYTES, claudeImage } from './claudeImages.js';
import { docTextFields } from './docFiles.js';
import {
  MAX_COLS,
  MAX_ROWS,
  fitCols,
  isTableDoc,
  layoutFields,
  layoutOf,
  readTable,
  writeTable,
} from '../src/backend/table.js';
import { isCalcDoc } from '../src/backend/calc.js';
import { docFileKind } from '../src/backend/longDocs.js';

/* A node made from the nodes connected to it (WorkspaceCanvas makeFrom, studio action fillFrom): a
   connection dragged out of a picture, a document, a page or a prompt and
   Table, Calculator, Markdown or Plain text picked. The canvas adds
   the node at once, marked `filling`, and this reads what's connected (a
   picture as Claude sees it, a tall screenshot in parts it reads whole,
   documents' and prompts' words, a page's HTML) and has Claude Opus 5.6
   write the node: a table's rows and columns, a calculator's lines, or a
   document. Written into the node, `filling` goes; one that fails says why
   in `fillError`. A run of its own (`job`), as a page is: Generate shows
   the most it can cost (fillPrice.js), and it's counted at the tokens
   Claude used once it's written. What it reads and may write comes to no
   more than that (fitWords, answerMax). Claude can take longer than a
   request may, so it goes on after the request has answered. */

export const MAKE_KINDS = ['table', 'calc', 'md', 'txt'];
// The most nodes it reads, and of their words and pictures.
export const FROM_MAX = 12;
const WORDS_MAX = 150_000;
const PAGE_MAX = 80_000;
const PICTURES_MAX = 6;
// A picture's parts at most, a tall screenshot cut so each is read whole,
// and all of them: past 20 pictures Claude takes none longer than 2000 px.
const PARTS_MAX = 6;
const BLOCKS_MAX = 20;
const ASK_MAX = 2000;
// What that comes to in tokens, at the most: a picture's part as large as
// Claude takes one, and its instructions, the request and the answer's
// shape. Its words get what the price leaves, with WRITE_LEAST to write in.
const PICTURE_TOKENS = 4800;
const ASK_TOKENS = 10_000;
const WRITE_LEAST = 8000;
/** About the most tokens `text` is: three letters each in English and in a
    page's HTML, about one a letter in most other scripts. */
const tokensIn = (text) => {
  const other = (text.match(/[^\x00-\x7f]/g) || []).length;
  return Math.ceil((text.length - other) / 3 + other * 1.2);
};
const [READ_USD, WRITE_USD] = [{ input: 1 }, { output: 1 }].map((u) =>
  tokenUsd(FILL_MODEL, u),
);
/** How many tokens Claude may write after reading `read` of them, within
    the most the run was priced at. */
export const answerMax = (read) =>
  Math.min(
    FILL_OUTPUT,
    Math.floor((FILL_CREDITS / 100 - read * READ_USD) / WRITE_USD),
  );
const READ_MAX = Math.floor(
  (FILL_CREDITS / 100 - WRITE_LEAST * WRITE_USD) / READ_USD,
);
/** `words` (readSources') as far as `room` tokens go, in order. */
export function fitWords(words, room) {
  const out = [];
  for (const w of words) {
    let text = w.text;
    for (let n = tokensIn(text); text && n > room; n = tokensIn(text))
      text = text.slice(
        0,
        Math.floor(text.length * Math.min(0.98, Math.max(0, room) / n)),
      );
    if (text.trim()) out.push({ ...w, text });
    room -= tokensIn(text);
  }
  return out;
}

const unsafe = (message) => Object.assign(new Error(message), { safe: true });
const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whether a request's body is one this module takes: the kind to make,
    the node made for it and the connected nodes' ids. */
export function validMakeFrom(body) {
  return (
    MAKE_KINDS.includes(body?.kind) &&
    uuid(body.nodeId) &&
    Array.isArray(body.from) &&
    body.from.length > 0 &&
    body.from.length <= FROM_MAX &&
    body.from.every((id) => uuid(id)) &&
    (body.ask == null ||
      (typeof body.ask === 'string' && body.ask.length <= ASK_MAX))
  );
}

/* ---------- what's connected ---------- */

/** The connected nodes' words and pictures, in the order given: { words:
    [{ name, kind, text }], pictures: [{ name, asset }], skipped }. A
    prompt's words, a document's text (a calculator's lines with their
    answers), a page's HTML; a picture's file, a drawing's kept picture. */
export async function readSources(admin, g, lib, ids) {
  const words = [],
    pictures = [],
    skipped = [];
  let room = WORDS_MAX;
  const keep = (name, kind, text) => {
    const t = String(text || '').slice(0, Math.max(0, room));
    if (!t.trim()) return;
    room -= t.length;
    words.push({ name, kind, text: t });
  };
  for (const id of ids) {
    const n = g.byId.get(id);
    if (!n) continue;
    if (n.kind === 'text') {
      keep(n.name, 'prompt', n.c.text);
      continue;
    }
    if (n.kind === 'doc') {
      keep(
        n.name,
        isTableDoc(n.c) ? 'table' : isCalcDoc(n.c) ? 'calculator' : 'document',
        n.c.text,
      );
      // A PDF's or web page's words are its text; its picture, if any, too.
      if (!n.c.pageId) continue;
    }
    const file = G.infoOf(n, lib).file;
    if (!file || file.archived || file.standIn) {
      if (n.kind !== 'doc') skipped.push(n.name);
      continue;
    }
    if (file.kind === 'image') {
      if (pictures.length < PICTURES_MAX)
        pictures.push({ name: n.name, asset: file });
      else skipped.push(n.name);
    } else if (file.kind === 'code' && file.storage_path) {
      // A page or a document made by a run: its file's words.
      try {
        const blob = take(
          await admin.storage.from('library').download(file.storage_path),
        );
        keep(
          n.name,
          /html/i.test(file.mime_type || '') ? 'page' : 'document',
          (await blob.text()).slice(0, PAGE_MAX),
        );
      } catch {
        skipped.push(n.name);
      }
    } else skipped.push(n.name);
  }
  return { words, pictures, skipped };
}

/** Picture `url`'s image blocks for Claude: the picture as it is when it's
    read whole (at most FIT_SIDE px on its longer side), else, when it's
    much longer one way than the other (a full-page screenshot), cut along
    that way into overlapping parts each read whole, in order; else a copy
    that fits (claudeImage). */
export async function pictureParts(url) {
  let body;
  try {
    const r = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(String(r.status));
    body = Buffer.from(await r.arrayBuffer());
  } catch {
    return [await claudeImage(url)];
  }
  return cutPicture(body, () => claudeImage(url));
}

/** Image `body` as parts (see pictureParts); `whole()` the block when it
    needs no cutting. */
export async function cutPicture(body, whole) {
  const { width, height } = await sharp(body, {
    limitInputPixels: false,
  }).metadata();
  const along = Math.max(width, height),
    across = Math.min(width, height);
  if (along <= FIT_SIDE && body.length <= MAX_BYTES) return [await whole()];
  // Not much longer one way: one copy that fits reads as well.
  if (along < across * 1.8) return [await whole()];
  const tall = height >= width;
  // Each part as long as it's wide (as read), at most FIT_SIDE, overlapping
  // a little so a row cut at an edge shows whole in one.
  const scale = Math.min(1, FIT_SIDE / across);
  let part = Math.round(Math.min(FIT_SIDE, across * scale * 1.1) / scale);
  let overlap = Math.round(part * 0.08);
  let count = Math.ceil((along - overlap) / (part - overlap));
  if (count > PARTS_MAX) {
    count = PARTS_MAX;
    overlap = Math.round(along * 0.02);
    part = Math.ceil((along + overlap * (count - 1)) / count);
  }
  const step = count > 1 ? (along - part) / (count - 1) : 0;
  const out = [];
  for (let i = 0; i < count; i++) {
    const at = Math.round(i * step);
    const box = tall
      ? { left: 0, top: at, width, height: Math.min(part, height - at) }
      : { left: at, top: 0, width: Math.min(part, width - at), height };
    const data = await sharp(body, { limitInputPixels: false })
      .extract(box)
      .resize({
        width: FIT_SIDE,
        height: FIT_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 90 })
      .toBuffer();
    out.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: data.toString('base64'),
      },
    });
  }
  return out;
}

/* ---------- what Claude is asked ---------- */

const NODE_RULES = `What's connected comes below, in order: pictures (screenshots, photos of documents and whiteboards, slides), documents and pages (as HTML), then what they asked for, from the prompts wired in and the node's own direction. A picture cut into parts comes top to bottom (or left to right); the parts overlap a little, so a row or line cut at an edge shows in both: write it once.

Keep their words exactly as they're written, in their language: don't fix, translate, shorten or add to them unless their request asks you to. Leave out what's only there to look at (a page's menus and buttons, a screenshot's browser bar).`;

const SYSTEMS = {
  table: `You make tables in Fil, a canvas where people plan and make their work: a table is a node of rows and columns they type in, colour and size, as in FigJam. Someone connected pictures, documents or pages to a new table: write the table they hold.

${NODE_RULES}

- A table in a picture, a document or a page: that table, every row and every column in order, its header row as header. Several tables with the same columns: one table, in order. Several different tables: the main one.
- No table in it: the most useful table of what it holds, one row a thing (a task, a product, a person, a date) and a column for each thing they share, a header row naming them.
- A cell's words as written. A cell of several lines has them with a new line (\\n) between. **Bold** and *italic* where the original shows them; no other Markdown (no links, headings or list marks: a bullet's words alone, on a line each). An empty cell is "".
- At most ${MAX_COLS} columns and ${MAX_ROWS} rows. Every row has as many cells as the header.
- name: the table's name, one to four words: its title if it has one, else what it lists, such as "Workshop run sheet".`,
  calc: `You write calculators in Fil, a canvas where people plan their work. A calculator is a node of plain lines, one sum each, written the way you'd say them; Fil works each out beside it as it's typed, as Soulver does. Someone connected pictures, documents or pages to a new calculator: write the sums they hold.

${NODE_RULES}

How a line reads: words around numbers are passed over ("Flights to Tokyo $1,240"); + − × ÷ and words for them, "at" or "@" between amounts ("Hotel 4 nights at $180", "2 coffees @ $4.50"); percentages ("20% off $80", "$80 + 9%", "30 as a % of 120"); units and money in their symbols or codes ("5 km in miles", "¥38,000 in $"); "rent = $1,500" names a value later lines use ("rent × 12"); "sum" (or "subtotal") adds the lines above it, up to a blank line or a heading; "# A heading" starts a part; "// a note" after a line is passed over.

- One line for each amount the sources give (a receipt's items, a quote's hours and rate, a budget's lines), with its label, in their order; then sum, and the sums they'd want (tax, a share each, a deposit) where the sources say so.
- Group parts under "# headings" when there are several. No sums for numbers that aren't amounts (dates, phone numbers, ids).
- lines: the sheet's lines in order, "" for a blank one. name: the calculator's name, one to four words, such as "Kyoto trip".`,
  md: `You write documents in Fil, a canvas where people plan and make their work. Someone connected pictures, documents or pages to a new Markdown document: write what they hold as one document.

${NODE_RULES}

- A picture's words transcribed in their order and structure: its headings as Markdown headings, lists as lists, tables as Markdown tables, bold where it's bold.
- A page's content as Markdown, its headings, text, lists, tables and links, without its markup.
- Several: one after another, each under a heading with its name, unless they're parts of one thing.
- Their request, when they give one, comes first: a summary, an outline or notes from it, as they ask.
- text: the document in Markdown. name: its name, one to five words, from its title.`,
  txt: `You write documents in Fil, a canvas where people plan and make their work. Someone connected pictures, documents or pages to a new plain text document: write what they hold as plain text.

${NODE_RULES}

- A picture's words transcribed in their order, a line for each line, a blank line between parts; no Markdown marks.
- A page's text without its markup; several sources one after another, each after a line with its name.
- Their request, when they give one, comes first: a summary or notes from it, as they ask.
- text: the document. name: its name, one to five words, from its title.`,
};

const TABLE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    header: { type: 'array', items: { type: 'string' } },
    rows: {
      type: 'array',
      items: { type: 'array', items: { type: 'string' } },
    },
  },
  required: ['name', 'header', 'rows'],
  additionalProperties: false,
};
const CALC_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    lines: { type: 'array', items: { type: 'string' } },
  },
  required: ['name', 'lines'],
  additionalProperties: false,
};
const DOC_SCHEMA = {
  type: 'object',
  properties: { name: { type: 'string' }, text: { type: 'string' } },
  required: ['name', 'text'],
  additionalProperties: false,
};
export const SCHEMAS = {
  table: TABLE_SCHEMA,
  calc: CALC_SCHEMA,
  md: DOC_SCHEMA,
  txt: DOC_SCHEMA,
};

const attr = (s) =>
  String(s || '')
    .replace(/["<>]/g, "'")
    .slice(0, 120);

/** The system prompt and the message's content for making `kind` from
    `words` and `pictures` ({ name, blocks }, each picture's image blocks)
    as `ask` (their words on the new node, or '') says. */
export function makePrompt({ kind, words = [], pictures = [], ask = '' }) {
  const content = [];
  for (const p of pictures) {
    content.push({
      type: 'text',
      text: `<picture name="${attr(p.name)}"${p.blocks.length > 1 ? ` parts="${p.blocks.length}"` : ''}>`,
    });
    content.push(...p.blocks);
    content.push({ type: 'text', text: '</picture>' });
  }
  // A prompt wired in says what to make, as it does to an image or a page;
  // the rest is what it's made from.
  for (const w of words)
    if (w.kind !== 'prompt')
      content.push({
        type: 'text',
        text: `<${w.kind} name="${attr(w.name)}">\n${w.text}\n</${w.kind}>`,
      });
  const want = [
    ...words.filter((w) => w.kind === 'prompt').map((w) => w.text.trim()),
    clean(ask, ASK_MAX),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, ASK_MAX * 3);
  content.push({
    type: 'text',
    text: want
      ? `Their request: ${want}`
      : 'Make it from what’s connected above.',
  });
  return { system: SYSTEMS[kind], content };
}

/* ---------- Claude's answer as the node keeps it ---------- */

/** Claude's answer `raw` for `kind` as the node's words: { name, text }
    (a table's as a Markdown table, a calculator's lines). Throws when
    there's nothing in it. */
export function resolveMake(kind, raw) {
  const name = clean(raw?.name, 60).replace(/\.(md|txt)$/i, '');
  if (kind === 'table') {
    const header = (Array.isArray(raw?.header) ? raw.header : [])
      .slice(0, MAX_COLS)
      .map((x) => String(x ?? ''));
    const rows = (Array.isArray(raw?.rows) ? raw.rows : [])
      .slice(0, MAX_ROWS - 1)
      .map((r) => (Array.isArray(r) ? r : [r]).map((x) => String(x ?? '')));
    if (
      !header.some((x) => x.trim()) &&
      !rows.some((r) => r.some((x) => x.trim()))
    )
      throw unsafe('There was no table to read in what’s connected.');
    const t = readTable(
      writeTable({
        cells: [header.length ? header : rows.shift() || [''], ...rows],
        align: [],
      }),
    );
    return { name, text: writeTable(t), table: t };
  }
  if (kind === 'calc') {
    const text = (Array.isArray(raw?.lines) ? raw.lines : [])
      .map((l) => String(l ?? '').replace(/\n/g, ' '))
      .join('\n')
      .trim();
    if (!text)
      throw unsafe('There were no sums to write from what’s connected.');
    return { name, text: text + '\n' };
  }
  const text = String(raw?.text ?? '').trim();
  if (!text)
    throw unsafe('There were no words to write from what’s connected.');
  return { name, text: text + '\n' };
}

/** Claude's answer to `content` under `system`, in `schema`'s shape and at
    most `max` tokens, as { json, usage } (tokenUsage). An answer declined,
    cut off or unreadable was paid for too: its error has the `usage`. */
export async function askClaude(system, content, schema, max = FILL_OUTPUT) {
  // Twice at most.
  const client = claude({ timeout: 300000, maxRetries: 1 });
  // Streamed: a long table takes minutes to write.
  const message = await client.beta.messages
    .stream({
      model: FILL_MODEL,
      max_tokens: max,
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema },
      },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content }],
    })
    .finalMessage();
  const u = message.usage || {};
  const usage = tokenUsage(FILL_MODEL, {
    input: u.input_tokens || 0,
    cached: u.cache_read_input_tokens || 0,
    cacheWrite: u.cache_creation_input_tokens || 0,
    output: u.output_tokens || 0,
  });
  try {
    if (message.stop_reason === 'refusal')
      throw unsafe('Claude declined to make this from what’s connected.');
    if (message.stop_reason === UNSHAPED) throw unshaped();
    if (message.stop_reason === 'max_tokens')
      throw unsafe(
        'That’s too much to make in one go. Connect less, or a smaller part.',
      );
    return {
      json: JSON.parse(
        message.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join(''),
      ),
      usage,
    };
  } catch (e) {
    throw Object.assign(e, { usage });
  }
}

/* ---------- the run ---------- */

/** Item `id` of canvas `canvasId` changed on its newest version: `patch`
    is a function of its content. null when it's gone, or not that canvas's. */
export async function patchItem(admin, canvasId, id, patch) {
  for (let i = 0; i < 4; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', id)
        .eq('canvas_id', canvasId)
        .maybeSingle(),
    );
    if (!row || row.deleted) return null;
    const next = patch(row.content);
    if (!next) return null;
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content: next,
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('canvas_id', canvasId)
        .eq('version', row.version)
        .select('id'),
    );
    if (done.length) return done[0];
  }
  return null;
}

/** What node content `c` should be for `kind` made into `made`
    (resolveMake), as its fields. */
async function madeFields(admin, { workspace, user, canvas, c, kind, made }) {
  // Claude names it while it has the name a new one gets ("Table",
  // "Untitled 2.md").
  const named = (fallback) =>
    made.name &&
    (!c.name ||
      new RegExp(`^${fallback}( \\d+)?(\\.(md|txt))?$`, 'i').test(c.name))
      ? made.name
      : c.name || fallback;
  const name =
    kind === 'md'
      ? `${named('Untitled').replace(/\.md$/i, '')}.md`
      : kind === 'txt'
        ? `${named('Untitled').replace(/\.txt$/i, '')}.txt`
        : kind === 'table'
          ? named('Table')
          : named('Calculator');
  const words = await docTextFields(admin, admin, {
    workspaceId: workspace,
    user: { id: user },
    board: canvas,
    c,
    name,
    kind: docFileKind({ ...c, name, text: made.text }),
    text: made.text,
  });
  if (kind !== 'table') return { ...words, name };
  const L = layoutOf({ cols: fitCols(made.table) }, made.table);
  return {
    ...words,
    ...layoutFields(L),
    w: L.cols.reduce((a, b) => a + b, 0),
    name,
  };
}

/** Makes node `node` (a table, calculator or document, `filling`)
    from nodes `from` on canvas `canvas`, as `kind`, for `user`, as run
    `job`: written into it and counted at what it used, or its `fillError`
    saying why not. `ask` is Claude, or a stand-in in tests. */
export async function runMake(
  admin,
  {
    user,
    workspace,
    canvas: canvasId,
    node,
    kind,
    from,
    job,
    ask: request = '',
  },
  ask = askClaude,
) {
  // What Claude used, once it's answered, whatever the answer was.
  let used = null;
  // Its run ended as failed, unless it was written.
  const failed = async (message) => {
    if (job)
      await endFailed(admin, job, {
        why: clean(message, 300),
        usd: used?.usd,
        usage: used,
      });
    return null;
  };
  // Only ever a node of this canvas, in this workspace (patchItem).
  const fail = async (message) => {
    await patchItem(admin, canvasId, node, (c) => ({
      ...c,
      filling: null,
      fillError: { message: clean(message, 300), at: Date.now() },
    })).catch(() => null);
    await failed(message);
    return null;
  };
  let paid = false;
  try {
    const canvas = take(
      await admin
        .from('canvases')
        .select('id,workspace_id,deleted_at')
        .eq('id', canvasId)
        .maybeSingle(),
    );
    if (!canvas || canvas.deleted_at || canvas.workspace_id !== workspace)
      return failed('The canvas isn’t there any more.');
    const target = take(
      await admin
        .from('canvas_items')
        .select('content')
        .eq('id', node)
        .eq('canvas_id', canvasId)
        .eq('deleted', false)
        .maybeSingle(),
    );
    if (!target) return failed('The node isn’t there any more.');
    const { g, lib } = await readCanvas(admin, canvas);
    const { words, pictures, skipped } = await readSources(admin, g, lib, from);
    if (!words.length && !pictures.length)
      return fail(
        skipped.length
          ? `Claude can’t read ${skipped.slice(0, 2).join(' or ')} to make this.`
          : 'There’s nothing connected to make this from.',
      );
    const signed = pictures.length
      ? take(
          await admin.storage.from('library').createSignedUrls(
            pictures.map((p) => rasterPath(p.asset)),
            900,
          ),
        )
      : [];
    const shown = [];
    let room = BLOCKS_MAX;
    for (const [i, p] of pictures.entries()) {
      const url = signed[i]?.signedUrl;
      const blocks =
        url && room > 0 ? (await pictureParts(url)).slice(0, room) : [];
      if (blocks.length) shown.push({ name: p.name, blocks });
      room -= blocks.length;
    }
    // No more than its price pays for: the words cut to it, prompts first
    // in, then the answer.
    const seen =
      shown.reduce((n, p) => n + p.blocks.length, 0) * PICTURE_TOKENS;
    const { system, content } = makePrompt({
      kind,
      words: fitWords(
        [
          ...words.filter((w) => w.kind === 'prompt'),
          ...words.filter((w) => w.kind !== 'prompt'),
        ],
        READ_MAX - seen - ASK_TOKENS,
      ),
      pictures: shown,
      ask: request,
    });
    const read =
      seen +
      2000 +
      content.reduce((n, b) => n + tokensIn(b.text || ''), tokensIn(system));
    const { json, usage } = await ask(
      system,
      content,
      SCHEMAS[kind],
      answerMax(read),
    ).catch((e) => {
      used = e?.usage || null;
      throw e;
    });
    used = usage;
    const made = resolveMake(kind, json);
    // Claude has written it: counted at what it used.
    if (job) {
      await updateJob(admin, job, { status: 'completed', error: null, usage });
      paid = true;
      await settleCredits(admin, job, costCents('anthropic', usage));
    }
    const fields = await madeFields(admin, {
      workspace,
      user,
      canvas: canvasId,
      c: target.content,
      kind,
      made,
    });
    const names = from.map((id) => g.byId.get(id)?.name).filter(Boolean);
    await patchItem(admin, canvasId, node, (c) => ({
      ...c,
      ...fields,
      filling: null,
      fillError: null,
      ...(c.note || !names.length
        ? {}
        : {
            note: `Made from ${names
              .slice(0, 3)
              .map((x) => `“${clean(x, 40)}”`)
              .join(
                ', ',
              )}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`,
          }),
    }));
    return fields;
  } catch (e) {
    console.error('Make from connected nodes failed', e?.message);
    const message = e?.safe
      ? e.message
      : 'Claude couldn’t make this just now. Try again.';
    if (paid)
      await patchItem(admin, canvasId, node, (c) => ({
        ...c,
        filling: null,
        fillError: { message, at: Date.now() },
      })).catch(() => null);
    else await fail(message);
    return null;
  }
}
