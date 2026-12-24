import { modulesOf } from './reactApp.js';

/* What a Design-tab agent edit says besides its edits, and what it changed
   (DesignAgent.jsx; server/code.js asks for it and reads it). Its reply has
   a "Summary:" line, what it changes and why, and a "Note:" line before
   each edit block: the part it changes (a module's path, or a part of the
   page), a dash, and what that edit does. While it writes, the run's live
   draft ends with how far it has got (progressTrailer), which the panel
   shows as steps (agentSteps); once it's done, the summary and notes are
   kept with the run (replyAccount). The edits never depend on these lines:
   a reply without them, or with odd ones, applies as it always has. No DOM,
   so the server uses it too. */

export const FIND = '<<<<<<< FIND',
  SPLIT = '=======',
  REPLACE = '>>>>>>> REPLACE';
// A site's page's reply can change what its pages share too, in a block
// of its own: the site's data (DATA) or its design system (SYSTEM), as
// JSON (siteChanges).
export const SITE_BLOCK = {
  data: ['<<<<<<< DATA', '>>>>>>> DATA'],
  system: ['<<<<<<< SYSTEM', '>>>>>>> SYSTEM'],
};
const SITE_OPEN = /^<{7} (DATA|SYSTEM)$/;
const siteClose = (kind) => SITE_BLOCK[kind][1];
// The account kept beside a run's file (<workspace>/<job>/notes.json).
export const ACCOUNT_FILE = 'notes.json';

// "Summary: …" or "Note: …", however a model dresses it: in bold, as a
// list item or a quote.
const SAID =
  /^\s*(?:[-*>]\s+)?(?:\*\*|__)?(summary|note)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*?)\s*$/i;
const MAX_SUMMARY = 600,
  MAX_SAYS = 240,
  MAX_PART = 120;
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** A note's part and what it says: "src/App.jsx — shows it after the
    hero" → { part: 'src/App.jsx', says: 'shows it after the hero' }. A
    note that names no part is all `says`. */
export function splitNote(text) {
  const t = String(text || '').trim();
  const m =
    /^`([^`]{1,120})`\s*(?:[—–:-]{1,2}\s*)?(.+)$/.exec(t) ||
    /^(.{1,120}?)\s+[—–-]{1,2}\s+(.+)$/.exec(t) ||
    /^([\w./-]{1,120}\.[a-z]{1,5}):\s+(.+)$/i.exec(t);
  const part = m ? m[1].trim().replace(/:$/, '') : '';
  return {
    part: clip(part, MAX_PART),
    says: clip(m ? m[2].trim() : t, MAX_SAYS),
  };
}
// Notes before one block, as one.
const oneNote = (list) => {
  if (!list.length) return null;
  const notes = list.map(splitNote);
  return {
    part: notes.find((n) => n.part)?.part || '',
    says: clip(notes.map((n) => n.says).join('; '), MAX_SAYS),
  };
};

/** A reply read line by line: its edit blocks in order, each `done` once
    its REPLACE line is there and with the note written before it; the
    block being written (its `stage`, find or replace); the summary; and
    notes after the last block (`loose`, and as one: `next`, the note of the
    block about to be written). A second FIND before a block is finished
    starts it again, as the edits are read. Its DATA and SYSTEM blocks are
    `site`, each { kind: 'data' | 'system', body, done, note }. With
    `partial` the last line, still arriving, isn't read. */
export function replyParts(text = '', { partial = false } = {}) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  if (partial) lines.pop();
  const blocks = [],
    site = [],
    summary = [];
  let block = null,
    held = null,
    part = null,
    notes = [],
    lead = false;
  for (const line of lines) {
    const mark = line.trim();
    if (held) {
      // A site block's JSON, until its own closing line.
      if (mark === siteClose(held.kind)) {
        held.done = true;
        held = null;
        part = null;
      } else part.push(line);
      continue;
    }
    const opens = !part && SITE_OPEN.exec(mark);
    if (opens) {
      held = { kind: opens[1].toLowerCase(), body: [], notes, done: false };
      site.push(held);
      notes = [];
      part = held.body;
      lead = false;
    } else if (mark === FIND) {
      if (block && !block.done) blocks.pop();
      block = { find: [], replace: [], notes, done: false };
      blocks.push(block);
      notes = [];
      part = block.find;
      lead = false;
    } else if (block && part === block.find && mark === SPLIT)
      part = block.replace;
    else if (block && part === block.replace && mark === REPLACE) {
      block.done = true;
      part = null;
    } else if (part) part.push(line);
    else {
      const said = SAID.exec(line);
      if (said?.[2]) {
        lead = /^s/i.test(said[1]);
        (lead ? summary : notes).push(said[2]);
      } else if (lead && mark && !/^(<|```|\[)/.test(mark)) summary.push(mark);
      else lead = false;
    }
  }
  return {
    summary: clip(summary.join(' ').replace(/\s+/g, ' ').trim(), MAX_SUMMARY),
    blocks: blocks.map((b) => ({
      find: b.find.join('\n'),
      replace: b.replace.join('\n'),
      done: b.done,
      note: oneNote(b.notes),
      ...(b.done ? {} : { stage: part === b.replace ? 'replace' : 'find' }),
    })),
    site: site.map((b) => ({
      kind: b.kind,
      body: b.body.join('\n'),
      done: b.done,
      note: oneNote(b.notes),
    })),
    loose: notes.map(splitNote),
    next: oneNote(notes),
  };
}

/** The edit a reply is on: the block being written (a site block too), or
    the one its last note announces (`stage` note) before its FIND arrives.
    Null between. */
export const editInHand = (parts) => {
  const held = parts.site?.find((b) => !b.done);
  if (held)
    return {
      find: '',
      replace: '',
      done: false,
      note: held.note,
      stage: 'site',
      site: held.kind,
    };
  return (
    parts.blocks.find((b) => !b.done) ||
    (parts.next
      ? { find: '', replace: '', done: false, note: parts.next, stage: 'note' }
      : null)
  );
};

/** `text` with its summary and note lines blanked, keeping every offset, so
    a document they mention isn't taken for the reply's own. */
export const blankSaid = (text) =>
  String(text).replace(/^.*$/gm, (line) =>
    SAID.test(line) ? ' '.repeat(line.length) : line,
  );

// A React app's modules (reactApp.js), and the blocks a page keeps its
// tokens and data in.
const MODULE_RE =
  /<(script|style)\b[^>]*?\bdata-fil-module\s*=\s*"([^"]+)"[^>]*>[\s\S]*?<\/\1\s*>/gi;
const REGION_RE =
  /<(style|script)\b[^>]*?\bdata-fil-(tokens|data)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
/** What's at offset `at` of `page`: a module's path, "tokens", "data", or
    null for the rest of it. */
function regionAt(page, at) {
  for (const re of [MODULE_RE, REGION_RE])
    for (const m of page.matchAll(re))
      if (at >= m.index && at < m.index + m[0].length) return m[2];
  return null;
}
/** Where a FIND is in `page`: exactly, or by its first line of substance
    (a FIND still being written has only its first lines). -1 when not. */
function findAt(page, find) {
  const at = find.trim() ? page.indexOf(find) : -1;
  if (at >= 0) return at;
  const line = find
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 2);
  return line ? page.indexOf(line) : -1;
}
const modulesIn = (text) =>
  [...String(text).matchAll(/\bdata-fil-module\s*=\s*"([^"]+)"/g)].map(
    (m) => m[1],
  );
const importsIn = (text) =>
  String(text)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^import\b/.test(l));
/** What an import of one of the app's own files brings in: its default
    name, else the file's name. Nothing for a package (react). */
const importName = (line) => {
  const spec = /['"]([^'"]+)['"]/.exec(line)?.[1] || '';
  if (!/^\.{1,2}\//.test(spec)) return '';
  return (
    /^import\s+([A-Za-z_$][\w$]*)\s*(?:,|\s+from\b)/.exec(line)?.[1] ||
    spec
      .split('/')
      .pop()
      .replace(/\.(jsx|tsx|js|ts)$/, '')
  );
};

/** One edit as the panel tells it, on `page` (the file with the edits
    before it applied): the part its note names and what it says, where it
    is (a module, the tokens, the data), and the modules it adds or removes
    and the imports it adds. */
export function editStep(block, page) {
  // A change to the site's data or design system (a DATA or SYSTEM block).
  if (block.site || block.kind)
    return {
      where: (block.site || block.kind) === 'data' ? 'site-data' : 'system',
      ...(block.note?.part ? { part: block.note.part } : {}),
      ...(block.note?.says ? { says: block.note.says } : {}),
    };
  const at = findAt(page, block.find);
  const had = modulesIn(block.find);
  const keeps = modulesIn(block.replace);
  const adds = keeps.filter(
    (p) => !had.includes(p) && !page.includes(`data-fil-module="${p}"`),
  );
  // An edit still being written that its note says makes a module the app
  // hasn't got is adding it, before its lines say so.
  const named = !block.done && !adds.length ? block.note?.part || '' : '';
  if (
    /^[\w./-]+\.(jsx|tsx|js|ts|css)$/.test(named) &&
    /data-fil-module=/.test(page)
  ) {
    const name = named.split('/').pop();
    if (
      !modulesIn(page).some((p) => p === named || p.split('/').pop() === name)
    )
      adds.push(named.startsWith('src/') ? named : `src/${named}`);
  }
  const drops = block.done ? had.filter((p) => !keeps.includes(p)) : [];
  const before = new Set(importsIn(block.find));
  const wires = [
    ...new Set(
      importsIn(block.replace)
        .filter((l) => !before.has(l))
        .map(importName)
        .filter(Boolean),
    ),
  ];
  const where = at >= 0 ? regionAt(page, at) : null;
  return {
    ...(block.note?.part ? { part: block.note.part } : {}),
    ...(block.note?.says ? { says: block.note.says } : {}),
    ...(where ? { where } : {}),
    ...(adds.length ? { adds } : {}),
    ...(drops.length ? { drops } : {}),
    ...(wires.length ? { wires } : {}),
  };
}

/** What a finished reply says it did, to keep with its run: the summary
    and each edit (`steps`, from editStep as they were applied), with any
    notes written after the last edit; `whole` when it wrote the whole file
    instead; and `site`, what it changes in the site's data and design
    system (siteChanges), which the canvas makes once the run is done
    (WorkspaceCanvas.jsx finishSite). Null when it says nothing, as before
    these lines were asked for. */
export function replyAccount(
  text,
  steps = [],
  { whole = false, site = null } = {},
) {
  const { summary, loose } = replyParts(text);
  const edits = steps.slice(0, 40);
  const extra = loose.filter((n) => n.says).slice(0, 12);
  if (!summary && !edits.some((e) => e.says) && !extra.length && !site)
    return null;
  return {
    v: 1,
    ...(summary ? { summary } : {}),
    edits,
    ...(extra.length ? { notes: extra } : {}),
    ...(whole ? { whole: true } : {}),
    ...(site ? { site } : {}),
  };
}

/* ---------- the site's data and design system ---------- */

const MAX_SET = 200,
  MAX_ADDED = 100,
  MAX_COMPONENTS = 20,
  MAX_MARKUP = 100000,
  MAX_PATH = 200;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
/** A site block's JSON, a fence around it allowed. */
const blockJson = (body) =>
  JSON.parse(
    String(body)
      .trim()
      .replace(/^```[\w-]*\s*\n?([\s\S]*?)\n?```$/, '$1'),
  );
/** What a reply changes in its site's data and design system, from its
    finished DATA and SYSTEM blocks (each JSON): { data: { set, add, remove
    }, system: { variables, components }, notes: [{ kind, says }] }, each
    part only when it changes something; null when none. A block that
    isn't JSON, or isn't one of these, throws, saying which (`edits` set,
    so the reply is asked for again). `data` and `system` say which the
    site has: a block for one it hasn't got does nothing. */
export function siteChanges(
  text,
  { data: hasData = true, system: hasSystem = true } = {},
) {
  const blocks = replyParts(text).site.filter((b) => b.done);
  if (!blocks.length) return null;
  const set = [],
    add = [],
    remove = [],
    components = [],
    notes = [];
  const variables = {};
  const fail = (kind, why) => {
    throw Object.assign(new Error(`Its ${kind.toUpperCase()} block ${why}`), {
      edits: true,
    });
  };
  for (const b of blocks) {
    if (b.kind === 'data' ? !hasData : !hasSystem) continue;
    let j;
    try {
      j = blockJson(b.body);
    } catch (e) {
      fail(b.kind, `isn’t JSON (${String(e?.message || '').slice(0, 120)}).`);
    }
    if (!isObject(j)) fail(b.kind, 'isn’t a JSON object.');
    const before =
      set.length +
      add.length +
      remove.length +
      components.length +
      Object.keys(variables).length;
    if (b.kind === 'data') {
      for (const x of list(j.set, MAX_SET))
        if (
          isObject(x) &&
          typeof x.path === 'string' &&
          x.path.length <= MAX_PATH &&
          'value' in x
        )
          set.push({ path: x.path, value: x.value });
      for (const x of list(j.add, MAX_ADDED))
        if (
          isObject(x) &&
          typeof x.collection === 'string' &&
          isObject(x.entry)
        )
          add.push({
            collection: x.collection.slice(0, 80),
            entry: x.entry,
            ...(Number.isInteger(x.at) ? { at: x.at } : {}),
          });
      for (const x of list(j.remove, MAX_ADDED))
        if (
          isObject(x) &&
          typeof x.collection === 'string' &&
          ['string', 'number'].includes(typeof x.entry)
        )
          remove.push({
            collection: x.collection.slice(0, 80),
            entry: x.entry,
          });
    } else {
      if (isObject(j.variables))
        for (const [k, v] of Object.entries(j.variables).slice(0, MAX_SET))
          if (typeof v === 'string' || typeof v === 'number')
            variables[k] = String(v);
      for (const c of list(j.components, MAX_COMPONENTS)) {
        if (!isObject(c) || typeof c.key !== 'string') continue;
        const str = (v) =>
          typeof v === 'string' ? v.slice(0, MAX_MARKUP) : undefined;
        const variants = Array.isArray(c.variants)
          ? c.variants.filter(isObject).map((v) => ({
              name: String(v.name ?? ''),
              markup: str(v.markup) ?? '',
            }))
          : undefined;
        components.push({
          key: c.key.slice(0, 41),
          ...(typeof c.name === 'string' ? { name: c.name.slice(0, 60) } : {}),
          ...(str(c.markup) != null ? { markup: str(c.markup) } : {}),
          ...(str(c.css) != null ? { css: str(c.css) } : {}),
          ...(variants ? { variants } : {}),
        });
      }
    }
    const after =
      set.length +
      add.length +
      remove.length +
      components.length +
      Object.keys(variables).length;
    if (after === before)
      fail(
        b.kind,
        b.kind === 'data'
          ? 'changes nothing: give set, add or remove.'
          : 'changes nothing: give variables or components.',
      );
    if (b.note?.says) notes.push({ kind: b.kind, says: b.note.says });
  }
  const out = {
    ...(set.length || add.length || remove.length
      ? {
          data: {
            ...(set.length ? { set } : {}),
            ...(add.length ? { add } : {}),
            ...(remove.length ? { remove } : {}),
          },
        }
      : {}),
    ...(components.length || Object.keys(variables).length
      ? {
          system: {
            ...(Object.keys(variables).length ? { variables } : {}),
            ...(components.length ? { components } : {}),
          },
        }
      : {}),
  };
  if (!out.data && !out.system) return null;
  return { ...out, ...(notes.length ? { notes: notes.slice(0, 12) } : {}) };
}

/** What an account says it changed in the site's data and design system,
    as the agent's thread lists them beside the page: [{ kind, says,
    count }], data first. */
export function siteRows(account) {
  const s = account?.site;
  if (!s) return [];
  const said = (kind) =>
    (s.notes || [])
      .filter((n) => n.kind === kind)
      .map((n) => n.says)
      .join('; ');
  const out = [];
  if (s.data)
    out.push({
      kind: 'data',
      says: said('data'),
      count:
        (s.data.set?.length || 0) +
        (s.data.add?.length || 0) +
        (s.data.remove?.length || 0),
    });
  if (s.system)
    out.push({
      kind: 'system',
      says: said('system'),
      count:
        Object.keys(s.system.variables || {}).length +
        (s.system.components?.length || 0),
    });
  return out;
}
/** An account as read back: null unless it's one. */
export function readAccount(json) {
  try {
    const a = typeof json === 'string' ? JSON.parse(json) : json;
    return a?.v === 1 && Array.isArray(a.edits) ? a : null;
  } catch {
    return null;
  }
}

const TRAILER = '<!--fil-agent ';
/** How far an edit has got, after the page in its live draft (draftPage
    stops at </html>, so previews never show it). It can't end its comment
    early or look like the page's end: < and > are escaped. */
export const progressTrailer = (progress) =>
  '\n' +
  TRAILER +
  JSON.stringify(progress).replace(/[<>]/g, (c) =>
    c === '<' ? '\\u003c' : '\\u003e',
  ) +
  '-->';
/** The progress at the end of a draft (or the tail of one), or null. */
export function readTrailer(text) {
  const s = String(text || '');
  const at = s.lastIndexOf(TRAILER);
  if (at < 0 || !s.endsWith('-->')) return null;
  try {
    const p = JSON.parse(s.slice(at + TRAILER.length, -3));
    return p?.v === 1 ? p : null;
  } catch {
    return null;
  }
}
/** A draft without its progress. */
export const withoutTrailer = (text) => {
  const s = String(text || '');
  const at = s.lastIndexOf('\n' + TRAILER);
  return at >= 0 && s.endsWith('-->') ? s.slice(0, at) : s;
};

const fileName = (p) => String(p).split('/').pop();
/** A part a note names, to follow "Editing": "Hero heading" → "hero
    heading", while paths and names in capitals stay as written. */
const partName = (s) =>
  /^[A-Z][a-z]+\b/.test(s) && !/^[^\s]*[./]/.test(s)
    ? s[0].toLowerCase() + s.slice(1)
    : s;
/** One edit as a step's line, from what editStep found. `i` counts it. */
export function stepLabel(s, i = 0) {
  if (s.adds?.length)
    return `Adding ${fileName(s.adds[0])}${s.adds.length > 1 ? ` and ${s.adds.length - 1} more` : ''}`;
  if (s.drops?.length) return `Removing ${fileName(s.drops[0])}`;
  if (s.where === 'site-data') return 'Changing the site’s data';
  if (s.where === 'system') return 'Changing the design system';
  if (s.where === 'tokens') return 'Editing the design tokens';
  if (s.where === 'data') return 'Editing the content';
  if (s.wires?.length && s.where)
    return `Wiring ${s.wires[0]} into ${fileName(s.where)}`;
  if (s.where) return `Editing ${s.where}`;
  if (s.part) return `Editing ${partName(s.part)}`;
  return `Writing edit ${i + 1}`;
}

/** The agent's work as steps, for the panel while it runs: [{ label, sub,
    state: 'done' | 'active', count }]. From the run's `status`, the
    progress its draft ends with, and, when there is none, what's surely
    happening: reading, then writing edits (once a draft or a few seconds
    say so), then saving. `whole` is a reply writing the whole file. */
export function agentSteps({
  status,
  progress: p,
  whole = false,
  drafted = false,
  elapsed = 0,
  noun = 'page',
  focus = '',
  read = [],
}) {
  const out = [];
  const add = (label, state, sub) =>
    out.push({ label, state, ...(sub ? { sub } : {}) });
  // The skills and links it read for the request first (readSaid).
  if (read.length) add(readSaid(read), 'done');
  if (!status || status === 'submitting') {
    add('Starting', 'active');
    return out;
  }
  const finishing =
    ['completed', 'saving'].includes(status) || p?.phase === 'done';
  const reading = focus ? `Reading ${focus}` : `Reading the ${noun}`;
  if (!p) {
    const writing = drafted || elapsed >= 6 || whole;
    add(reading, writing || finishing ? 'done' : 'active');
    if (whole)
      add(`Rewriting the whole ${noun}`, finishing ? 'done' : 'active');
    else if (writing || finishing)
      add('Writing edits', finishing ? 'done' : 'active');
    if (finishing) add('Saving', 'active');
    return out;
  }
  add(reading, 'done');
  // The app built on Fil's checker found errors, and this is the fix
  // (server/code.js builtPage).
  const fixing = p.build === 'fixing';
  if (fixing) add('Checking it builds', 'done', 'It found errors to fix');
  const steps = [...(p.steps || []), ...(p.now ? [p.now] : [])];
  add(
    fixing ? 'Fixing what the build found' : 'Planning the change',
    steps.length || finishing || whole ? 'done' : 'active',
    p.summary,
  );
  // Edits the draft no longer lists (it keeps the last few).
  const before = Math.max(0, (p.n || 0) - (p.steps || []).length);
  if (before) add(before === 1 ? 'One edit' : `${before} edits`, 'done');
  steps.forEach((s, i) => {
    const label = stepLabel(s, before + i);
    const state = s === p.now && !finishing && !whole ? 'active' : 'done';
    const last = out.at(-1),
      prev = steps[i - 1];
    // One edit after another to the same thing reads as one step, as does
    // one the note before it covers (same place, no note of its own).
    const goesOn =
      prev &&
      s.where &&
      s.where === prev.where &&
      !s.says &&
      !s.part &&
      !s.adds &&
      !s.drops &&
      !s.wires;
    if (last && i > 0 && (last.label === label || goesOn)) {
      last.count = (last.count || 1) + 1;
      last.state = state;
      if (s.says) last.sub = s.says;
    } else add(label, state, s.says);
  });
  if (whole) add(`Rewriting the whole ${noun}`, finishing ? 'done' : 'active');
  // Built on Fil's checker before it's saved.
  if (p.build === 'checking' && status !== 'completed')
    add('Checking it builds', 'active', 'Installing, building and testing it');
  else if (finishing) add('Checking the result', 'active');
  return out;
}

/** What an agent read for a request (server/agentMedia.js reads), as the
    thread keeps it: without the text. */
export const readList = (reads = []) =>
  reads.map(({ kind, name, file }) => ({
    kind,
    name,
    ...(file ? { file } : {}),
  }));
/** …and as its steps and answers say it: "Read the brand-voice skill and
    fox.example/about", a skill once however many of its files it read. */
export function readSaid(read = []) {
  const names = [];
  for (const r of read) {
    const n =
      r.kind === 'skill'
        ? `the ${r.name} skill`
        : String(r.name)
            .replace(/^https?:\/\/(www\.)?/, '')
            .replace(/[?#].*$/, '')
            .replace(/\/+$/, '')
            .slice(0, 60);
    if (n && !names.includes(n)) names.push(n);
  }
  return names.length
    ? `Read ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}`
    : '';
}

/** Lines added and removed from `a` to `b`: the lines outside their
    longest common run of lines, after their common start and end. Very
    long changes count the lines one has that the other doesn't instead. */
export function lineDiff(a, b) {
  const x = a ? String(a).split('\n') : [],
    y = b ? String(b).split('\n') : [];
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) s++;
  let e = 0;
  while (
    e < x.length - s &&
    e < y.length - s &&
    x[x.length - 1 - e] === y[y.length - 1 - e]
  )
    e++;
  const p = x.slice(s, x.length - e),
    q = y.slice(s, y.length - e);
  if (!p.length || !q.length) return { add: q.length, del: p.length };
  let same = 0;
  if (p.length * q.length > 4e6) {
    const left = new Map();
    for (const l of p) left.set(l, (left.get(l) || 0) + 1);
    for (const l of q)
      if (left.get(l) > 0) {
        left.set(l, left.get(l) - 1);
        same++;
      }
  } else {
    let prev = new Uint32Array(q.length + 1),
      cur = new Uint32Array(q.length + 1);
    for (let i = 1; i <= p.length; i++) {
      for (let j = 1; j <= q.length; j++)
        cur[j] =
          p[i - 1] === q[j - 1]
            ? prev[j - 1] + 1
            : Math.max(prev[j], cur[j - 1]);
      [prev, cur] = [cur, prev];
    }
    same = prev[q.length];
  }
  return { add: q.length - same, del: p.length - same };
}

const DATA_RE = /<script\b[^>]*\bdata-fil-data\b[^>]*>([\s\S]*?)<\/script\s*>/i;
const TOKENS_RE =
  /<style\b[^>]*\bdata-fil-tokens\b[^>]*>([\s\S]*?)<\/style\s*>/i;
/** What an edit changed, file by file, from the file before and after: an
    app's modules that are new, changed or gone (in that order, then its
    data and tokens, as its download names them), or a page as one file
    (path null). Each with the lines it added and removed. */
export function changesOf(before, after, { app = false } = {}) {
  if (!app) {
    const d = lineDiff(before, after);
    return d.add || d.del ? [{ path: null, ...d }] : [];
  }
  const was = new Map(modulesOf(before).map((m) => [m.path, m.code]));
  const now = modulesOf(after);
  const out = [];
  for (const m of now) {
    const old = was.get(m.path);
    if (old === m.code) continue;
    out.push({
      path: m.path,
      ...(old == null ? { added: true } : {}),
      ...lineDiff(old ?? '', m.code),
    });
  }
  for (const [path, code] of was)
    if (!now.some((m) => m.path === path))
      out.push({ path, removed: true, ...lineDiff(code, '') });
  for (const [path, re] of [
    ['src/data.json', DATA_RE],
    ['src/tokens.css', TOKENS_RE],
  ]) {
    const a = re.exec(String(before))?.[1] ?? '',
      b = re.exec(String(after))?.[1] ?? '';
    if (a !== b)
      out.push({ path, part: true, ...lineDiff(a.trim(), b.trim()) });
  }
  const rank = (c) => (c.added ? 0 : c.removed ? 2 : c.part ? 3 : 1);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** The account's notes beside the files they're about: each change with
    what the agent said of it (`says`), and the notes that name none of
    them (`other`). An edit belongs to a file by where it was, the module
    it added, or the part its note names. */
export function notesByFile(changes, account) {
  const edits = [...(account?.edits || []), ...(account?.notes || [])];
  const used = new Set();
  const about = (c, e) =>
    c.path &&
    (e.where === c.path ||
      e.adds?.includes(c.path) ||
      e.drops?.includes(c.path) ||
      (e.part &&
        (e.part === c.path || fileName(e.part) === fileName(c.path))) ||
      (c.path === 'src/data.json' && e.where === 'data') ||
      (c.path === 'src/tokens.css' && e.where === 'tokens'));
  const files = changes.map((c) => {
    const said = edits.filter(
      (e, i) => e.says && about(c, e) && !used.has(i) && used.add(i),
    );
    return { ...c, says: [...new Set(said.map((e) => e.says))].join('; ') };
  });
  const other = edits
    .filter((e, i) => e.says && !used.has(i))
    .map((e) => ({ part: e.part || '', says: e.says }));
  return { files, other };
}
