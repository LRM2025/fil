/* Long documents. A document's text up to TEXT_BYTES sits in its canvas
   item, as it always has. A longer one is a file of its own, the kind a
   Code node writes (Markdown or plain text), and its item keeps the opening
   of it (`text`, about PREVIEW_BYTES), the file's id (`textId`), its size
   and its words, so every canvas load and live update stays light. A file
   added (dropped, pasted from another workspace) is uploaded whole, as large as
   a file may be (src/data/fileSizes.js); Fil edits a document, and agents write
   one, up to DOC_BYTES, each save a free new version of its file
   (server/docFiles.js), so undo, copies and the Trash keep whichever version
   their node names. A longer one reads in full but isn't edited here. The tile
   shows the opening; the full view reads the whole file, and runs, reviews and
   agents read up to READ_BYTES of it (the studio's docTexts.js, the server's
   readCanvas), each within its prompt's limit. The Library lists the file once,
   as its newest version, and edits it there as any file; the node follows
   (newestVersion): the canvas saves that version on it. Undo going back from a
   newer version marks it `declined`, so the node stays where undo put it. */

import { DOC_BYTES, TEXT_BYTES, isSkillDoc } from './docs.js';

export { DOC_BYTES, TEXT_BYTES };
// The most of a longer document runs, reviews and agents read.
export const READ_BYTES = DOC_BYTES;
// How much of a long document its node keeps to show.
export const PREVIEW_BYTES = 4000;
// The most a preview holds when a skill's front matter is long.
const PREVIEW_MAX = 8000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** How many bytes `text` takes as UTF-8. */
export const bytesOf = (text) => encoder.encode(String(text ?? '')).length;
/** How many words `text` has. */
export const wordsOf = (text) =>
  (
    String(text ?? '')
      .trim()
      .match(/\S+/g) || []
  ).length;

/** Whether document content `c` keeps its text in a file of its own. */
export const isLongDoc = (c) =>
  typeof c?.textId === 'string' && c.textId.length > 0;
/** Whether document content `c` is edited in Fil: one in its item, or a
    file up to DOC_BYTES. */
export const isEditableDoc = (c) => !isLongDoc(c) || (c.size || 0) <= DOC_BYTES;
/** Whether `text` is too long to sit in a document's item. */
export const isLongText = (text) => bytesOf(text) > TEXT_BYTES;

/** The opening of `text` a long document's node keeps: about
    PREVIEW_BYTES, a skill's front matter whole, ending at a line's end. */
export function docPreview(text) {
  const t = String(text ?? '');
  const front =
    /^﻿?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(t)?.[0] || '';
  const room = Math.min(
    PREVIEW_MAX,
    Math.max(PREVIEW_BYTES, bytesOf(front) + 1000),
  );
  const bytes = encoder.encode(t);
  if (bytes.length <= room) return t;
  let cut = decoder.decode(bytes.slice(0, room)).replace(/�$/, '');
  const line = cut.lastIndexOf('\n');
  if (line > cut.length / 2) cut = cut.slice(0, line);
  return cut.replace(/\s+$/, '');
}

/** A document item's fields for `text`: the text itself while it fits,
    else its opening and `textId`, the file holding all of it. The fields a
    long document had (content `was`) are cleared when it's short again,
    and the version undo took it back from once it has another. */
export function docFields(text, textId = null, was = null) {
  const t = String(text ?? '');
  const undone = was?.declined ? { declined: null } : {};
  if (!textId)
    return {
      text: t,
      size: bytesOf(t),
      ...(isLongDoc(was) ? { textId: null, words: null } : {}),
      ...undone,
    };
  return {
    text: docPreview(t),
    size: bytesOf(t),
    textId,
    words: wordsOf(t),
    ...undone,
  };
}

/** The versions of files by the file each was made from, as the studio
    knows them: id → [{ id, at, size, gone }] (`at` when it was saved,
    `gone` in the Trash), from `lineage` (runs with the file they were made
    from, generation_jobs.source_asset) and the library's `assets`. A new
    file made from another (a 'create' run) isn't a version of it. */
export function fileVersions(assets, lineage = []) {
  const byRun = new Map();
  for (const a of assets)
    if (a.kind === 'code' && /\/output-0$/.test(a.storage_path || ''))
      byRun.set(a.storage_path.split('/')[1], a);
  const out = new Map();
  for (const r of lineage) {
    const a =
      r.source_asset &&
      !/^create:/.test(r.provider_request_id || '') &&
      byRun.get(r.id);
    if (!a || a.id === r.source_asset) continue;
    if (!out.has(r.source_asset)) out.set(r.source_asset, []);
    out.get(r.source_asset).push({
      id: a.id,
      at: a.created_at,
      size: a.size_bytes,
      ...(a.archived ? { gone: true } : {}),
    });
  }
  return out;
}

/** The version of long document content `c`'s file its node follows, as
    the Library lists it: of the versions made from its file, from those,
    and so on (`madeFrom(id)`: those made from file `id`, as fileVersions
    has them), the one saved last, leaving out any in the Trash. Once undo
    took it back from a newer version (`declined`), only one saved after
    that. Null when there's none. */
export function newestVersion(c, madeFrom) {
  if (!isLongDoc(c) || !madeFrom) return null;
  const found = [];
  const depth = new Map([[c.textId, 0]]);
  for (let i = 0, ids = [c.textId]; i < ids.length && found.length < 1000; i++)
    for (const v of madeFrom(ids[i]) || []) {
      if (!v?.id || depth.has(v.id)) continue;
      depth.set(v.id, depth.get(ids[i]) + 1);
      found.push(v);
      ids.push(v.id);
    }
  // Saved later; at the same moment, the one made from the other.
  const later = (a, b) =>
    (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) ||
    depth.get(a.id) - depth.get(b.id);
  const undone = c.declined && found.find((v) => v.id === c.declined);
  let best = null;
  for (const v of found)
    if (
      !v.gone &&
      (!undone || later(v, undone) > 0) &&
      (!best || later(v, best) > 0)
    )
      best = v;
  return best;
}

/** The kind of file a long document is kept as: a skill's SKILL.md, other
    Markdown, or plain text. */
export function docFileKind(c) {
  if (isSkillDoc(c)) return 'skill';
  return c?.mime === 'text/markdown' ||
    /\.(md|markdown|mdx)$/i.test(c?.name || '')
    ? 'md'
    : 'text';
}
/** What each kind of long document's file is stored as (server/models.js:
    a skill's Markdown, an article, plain text). An upload of one is
    stored as plain text and named by its row's type. */
export const DOC_FILE_MIMES = {
  skill: 'text/markdown',
  md: 'text/markdown; variant=article',
  text: 'text/plain',
};

/** `n` bytes in words: "9,000 bytes", "96 KB", "1.4 MB", "2 MB". */
export function sizeWords(n) {
  if (n < 10000) return `${n.toLocaleString('en-US')} bytes`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  const mb = n / 1048576;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
