/* Copy and paste on the canvas, as in Figma: ⌘C copies what's picked (its
   nodes, a section with what it holds, annotations, and the links between
   them), ⌘X cuts it, and ⌘V pastes it on this canvas or any other, in the
   same tab or another.

   The copy goes on the system clipboard as HTML: the items, as saved, in a
   data attribute (`data-fil-canvas`), around their words, so another app
   pastes the words (a document's text, a prompt) and Fil the items. The
   last copy is kept here too, for the canvas menu's Paste here, which can't
   read the clipboard without asking.

   Pasted items are new: new ids, the links among them following them, and
   where they were copied when that's in view (a step down and right when
   the originals still sit there), else in the middle of the view, clear of
   what's there (pasteOffset). Their files
   (pictures, runs, pages) stay their workspace's; pasted into another
   workspace, a node holding one brings that file alone (carriedContent),
   under the id it was pasted with, so its links and notes follow it there
   once it's in (waitsFor); what has no file of its own comes as it is. */

const ATTR = 'data-fil-canvas';

let last = null;
/** The last copy made in this tab, or null. */
export const lastClip = () => last;

const toB64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (s) =>
  new TextDecoder().decode(Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)));
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch],
  );

/** The words of `clip` for other apps: each node's text (a prompt's, a
    document's: all of a long one's, `words` by item id), else its name; a
    section's name. */
export function clipText(clip, words = null) {
  return clip.items
    .filter((it) => it.content.type !== 'edge')
    .map((it) => {
      const c = it.content;
      if (c.type === 'annotation') return c.text || '';
      if (words?.get(it.id)?.trim()) return words.get(it.id).trim();
      if (typeof c.text === 'string' && c.text.trim()) return c.text.trim();
      if (typeof c.prompt === 'string' && c.prompt.trim())
        return c.prompt.trim();
      return c.name || '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/** Keeps `clip` as the last copy and returns what goes on the clipboard:
    { html, text } (`words`, as clipText takes them). */
export function clipData(clip, words = null) {
  last = clip;
  const text = clipText(clip, words);
  const shown = esc(text).replace(/\n/g, '<br>');
  return {
    html: `<meta charset="utf-8"><div ${ATTR}="${toB64(JSON.stringify(clip))}">${shown}</div>`,
    text,
  };
}

/** The copy in clipboard HTML `html`, or null when it holds none. */
export function readClip(html) {
  const m =
    typeof html === 'string' &&
    html.match(new RegExp(`${ATTR}="([A-Za-z0-9+/=]+)"`));
  if (!m) return null;
  try {
    const clip = JSON.parse(fromB64(m[1]));
    return clip?.fil === 1 && Array.isArray(clip.items) && clip.items.length
      ? clip
      : null;
  } catch {
    return null;
  }
}

/** The copied items' bounds: their nodes', sections' and free
    annotations' rectangles. */
export function clipBox(clip) {
  const rects = clip.items.map((it) => it.rect).filter(Boolean);
  if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...rects.map((r) => r.x)),
    y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + (r.w || 0))) - x,
    h: Math.max(...rects.map((r) => r.y + (r.h || 0))) - y,
  };
}

/** How far pasted items move from where they were copied: [dx, dy], and
    whether they stay where that puts them (`kept`) or may move on to a
    clear spot nearby. `at` is a spot asked for (Paste here), the items'
    top left going there; `view` the canvas in view. Where they were copied
    is kept while any of it is in view: on their own canvas (`own`) with
    the originals still there (`here`) `step` down and right of them,
    `times` steps for the times it's been pasted, as Duplicate does; cut
    from it, back where they were; on another canvas, on the same spot.
    Out of view, they go in the middle of the view. `grid` keeps the move
    on the canvas's grid. */
export function pasteOffset(
  box,
  {
    view,
    at = null,
    own = false,
    here = false,
    times = 1,
    step = 40,
    grid = 1,
  },
) {
  const snap = (v) => Math.round(v / grid) * grid;
  if (at) return { d: [snap(at[0] - box.x), snap(at[1] - box.y)], kept: true };
  const seen =
    !view ||
    (box.x < view.x + view.w &&
      box.x + box.w > view.x &&
      box.y < view.y + view.h &&
      box.y + box.h > view.y);
  if (seen)
    return here
      ? { d: [step * times, step * times], kept: true }
      : { d: [0, 0], kept: own };
  return {
    d: [
      snap(view.x + view.w / 2 - (box.x + box.w / 2)),
      snap(view.y + view.h / 2 - (box.y + box.h / 2)),
    ],
    kept: false,
  };
}

// Content fields naming another item on the canvas, which follow the copy
// of that item when it's pasted with it.
const REFS = ['host', 'pageOf', 'planFrom'];

// The edits a copied video edit's captions file may still be with, the
// latest first.
export const CAP_FROM = 4;
/** Node content `c` as copied from item `id` (duplicated, pasted, on a
    copied page or canvas). A video edit's captions are a file in its own
    node's folder (server/captions.js), which its copy doesn't have: the
    copy names the edits it came from (`cap.from`), where the server finds
    that file and keeps it as the copy's. Anything else stays as it is. */
export function copiedContent(c, id) {
  const cap = c?.type === 'movie' && c.timeline?.cap;
  if (!cap?.file || !id) return c;
  const from = [id, ...(Array.isArray(cap.from) ? cap.from : [])]
    .filter((x, i, l) => typeof x === 'string' && l.indexOf(x) === i)
    .slice(0, CAP_FROM);
  return { ...c, timeline: { ...c.timeline, cap: { ...cap, from } } };
}

/** The items `clip` pastes as on canvas `canvas`, moved by [dx, dy]: new
    ids from `newId()`, links and annotations on their copied nodes, page
    groups (`host`, `pageOf`) on their copies, drawings drawing on boards of
    their own (their marks copied from the original's once saved), video
    edits naming where their captions are (copiedContent), and the nodes
    above every other (`z` the highest now), in their copied order.
    Annotations left without their node stay where they were shown. Ordered
    to be saved as they come: sections, nodes, then links and annotations. */
export function pastedItems(clip, { newId, canvas, dx = 0, dy = 0, z = 0 }) {
  const items = clip.items;
  const ids = new Map(items.map((it) => [it.id, newId()]));
  const rank = (c) =>
    c.type === 'section'
      ? 0
      : c.type === 'edge' || c.type === 'annotation'
        ? 2
        : 1;
  const order = [...items].sort(
    (a, b) =>
      rank(a.content) - rank(b.content) ||
      (a.content.z || 0) - (b.content.z || 0),
  );
  const out = [];
  let top = z;
  for (const it of order) {
    // The copy isn't what a chat made: only the original answers for it,
    // and only the original is being filled (server/fillFrom.js). Its agent's
    // thread starts anew, as it goes its own way. It goes on the page it's
    // pasted on (canvasPages.js).
    const {
      chat: _chat,
      sheet: _sheet,
      filling: _filling,
      fillError: _error,
      agentChat: _agent,
      agentRuns: _runs,
      agentMade: _made,
      ...c
    } = it.content;
    if (c.type === 'edge') {
      const from = ids.get(c.from),
        to = ids.get(c.to);
      if (!from || !to) continue;
      out.push({
        id: ids.get(it.id),
        from: it.id,
        content: { ...c, from, to },
      });
      continue;
    }
    if (c.type === 'annotation' && c.node) {
      if (ids.has(c.node)) c.node = ids.get(c.node);
      else if (it.rect)
        Object.assign(c, {
          node: null,
          dx: null,
          dy: null,
          x: Math.round(it.rect.x + dx),
          y: Math.round(it.rect.y + dy),
        });
      else continue;
    } else {
      c.x = Math.round((c.x ?? it.rect?.x ?? 0) + dx);
      c.y = Math.round((c.y ?? it.rect?.y ?? 0) + dy);
    }
    for (const k of REFS)
      if (c[k] != null && ids.has(c[k])) c[k] = ids.get(c[k]);
    if (c.type === 'draw' && c.board)
      Object.assign(c, {
        board: newId(),
        src: c.src || { canvas: c.home || clip.canvas, board: c.board },
        home: canvas,
      });
    if (rank(c) === 1) c.z = ++top;
    out.push({
      id: ids.get(it.id),
      from: it.id,
      content: copiedContent(c, it.id),
    });
  }
  return out;
}

/** Whether node content `c` holds files of its workspace (a file, runs, a
    page, a PDF, a video edit's export): pasted into another workspace, it
    can bring its file alone. Prompts, documents, calculators, drawings,
    chats, sections, links and annotations hold none (a long document's
    text is saved again there, longDocs.js). */
export const holdsFiles = (c) =>
  !!(
    c.assetId ||
    c.pageId ||
    c.pdfId ||
    c.out ||
    c.jobId ||
    (Array.isArray(c.jobs) && c.jobs.length) ||
    c.type === 'movie'
  );

/** The pasted nodes of `later` (their pasted ids: nodes still to come,
    their files on the way from another workspace) that pasted item `it`
    waits for, to be saved once they're in: a link's ends, a note's node. */
export function waitsFor(it, later) {
  const c = it.content;
  const on =
    c.type === 'edge'
      ? [c.from, c.to]
      : c.type === 'annotation' && c.node
        ? [c.node]
        : [];
  return on.filter((id) => later.has(id));
}

/** What pasted node content `c` is in another workspace, its file there
    being `asset`: a file node, or a document showing a page or PDF, stays
    itself on the new file; a node that made its file (its runs stay
    behind) comes as that file, a file node `w` wide, or, with `doc` (the
    file read as a document), a document showing it. Where it was pasted,
    its note and its setting come along. */
export function carriedContent(c, asset, { doc = null, w } = {}) {
  if (c.type === 'asset') return { ...c, assetId: asset.id };
  if (c.type === 'doc' && (c.pageId || c.pdfId))
    return { ...c, [c.pdfId ? 'pdfId' : 'pageId']: asset.id };
  const kept = {
    x: c.x,
    y: c.y,
    z: c.z,
    ...(c.note ? { note: c.note } : {}),
    ...(c.visibility ? { visibility: c.visibility } : {}),
  };
  if (doc) {
    const { ratio: _ratio, ...d } = doc;
    return {
      type: 'doc',
      ...d,
      ...kept,
      [d.mime === 'application/pdf' ? 'pdfId' : 'pageId']: asset.id,
      w,
    };
  }
  return {
    type: 'asset',
    assetId: asset.id,
    name: String(asset.name || c.name || 'Reference').slice(0, 60),
    ...kept,
    w,
  };
}

const EXTS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a',
  'model/gltf-binary': 'glb',
  'application/pdf': 'pdf',
  'text/html': 'html',
  'text/markdown': 'md',
  'text/plain': 'txt',
};
/** File name `name` ending as a `type` file does, so it's brought in as
    one (a run's file is named after its node, without an extension). */
export function fileNameOf(name, type) {
  const ext = EXTS[String(type).split(';')[0]];
  const base =
    String(name || 'file')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim() || 'file';
  return ext && !base.toLowerCase().endsWith('.' + ext)
    ? `${base}.${ext}`
    : base;
}
