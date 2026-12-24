import {
  addItems,
  clipsFileOf,
  lengthOf,
  newEdit,
  RATIOS,
  splitClips,
  unpackEdit,
} from './edit.js';
import { SCENE_DUR } from './scene.js';
import { takeAsClip } from './recNode.js';

/* The canvas's side of the video editor (WorkspaceCanvas.jsx): what each
   node gives an edit, in the order the canvas reads, and what a video
   edit node shows of its edit. */

// Nodes whose tops are this close read as one row (WorkspaceCanvas's
// ROW_SPAN).
const ROW = 120;
export const MEDIA_KINDS = ['video', 'image', 'audio'];
// Code nodes whose page plays as an HTML scene: motion design first, and
// any one-page format (a page, a component, a Three.js scene, a deck's
// first slide, a brand guide).
export const SCENE_FORMATS = [
  'motion',
  'website',
  'component',
  'three',
  'slides',
  'brand',
];
/** Whether code node `n` makes pages that play as HTML scenes. */
export const isSceneNode = (n) =>
  n?.kind === 'code' && SCENE_FORMATS.includes(n.c?.format || 'site');
/** Whether file `a` is an HTML page (a Code node's). */
export const isPageFile = (a) =>
  a?.kind === 'code' && (!a.mime_type || /^text\/html\b/.test(a.mime_type));

/** Nodes in reading order: rows top to bottom, each left to right. */
export function readingOrder(nodes) {
  const rows = [];
  for (const n of nodes.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && n.y - row[0].y < ROW) row.push(n);
    else rows.push([n]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/** The file node `n` shows (`i`: its info on the canvas): a reference's
    file, a generation node's picked result (or its upload). */
export function fileOf(n, i) {
  const a =
    n.kind === 'asset'
      ? i?.asset
      : ['image', 'video', 'audio'].includes(n.kind) || isSceneNode(n)
        ? i?.picked || i?.upload
        : null;
  return a && !a.archived ? a : null;
}

/** What node `n` adds to a video edit (edit.js's items: { kind, asset,
    node, name, len, text }), or null: its video, picture or sound, or a
    prompt's words. */
export const itemOf = (n, i) => mediaItem(n, fileOf(n, i), { raw: i?.raw });
/** The same, given the file node `n` shows (`a`), as the server finds it.
    A Code node's page is an HTML scene: a video clip drawn from it
    (`html`), `len` its length when known (`dur`, read from the page). A
    recording showing its clean file goes in as its recording (`raw`: that
    file's row) with the clean sound on it (recNode.js takeAsClip). */
export function mediaItem(n, a, { dur, raw } = {}) {
  if (n.kind === 'text') {
    const text = String(n.c?.text || '').trim();
    return text ? { kind: 'text', text, node: n.id, name: n.name } : null;
  }
  if (isSceneNode(n) || (n.kind === 'asset' && isPageFile(a))) {
    if (!a || a.archived || !isPageFile(a)) return null;
    return {
      kind: 'video',
      html: {},
      asset: a.id,
      node: n.id,
      name: n.name || a.name,
      len: dur > 0 ? dur : SCENE_DUR,
    };
  }
  if (!a || a.archived || !MEDIA_KINDS.includes(a.kind)) return null;
  const take = n.kind === 'asset' ? takeAsClip(n.c, a.id, raw) : null;
  return {
    kind: a.kind,
    asset: a.id,
    ...take,
    node: n.id,
    name: n.name || a.name,
    len: a.duration_ms > 0 ? a.duration_ms / 1000 : undefined,
  };
}

/** What a selection adds to a video edit, in reading order, and the
    nodes left out (with nothing to add yet, or not media). */
export function itemsOf(nodes, infoOf) {
  const items = [],
    skipped = [];
  for (const n of readingOrder(nodes)) {
    if (n.kind === 'movie') continue;
    const it = itemOf(n, infoOf(n.id));
    if (it) items.push(it);
    else skipped.push(n);
  }
  return { items, skipped };
}

/** Why node `n` can't go in a video, for a toast. */
export function skipReason(n, i) {
  if (
    (['image', 'video', 'audio'].includes(n.kind) || isSceneNode(n)) &&
    !fileOf(n, i)
  )
    return 'has nothing made yet';
  if (n.kind === 'text') return 'has no words';
  if (n.kind === 'code') return 'makes a site or a file, not a page that plays';
  return 'isn’t a video, picture, sound, scene or prompt';
}

/** What a video edit node shows of its edit (`c.timeline`): the edit, its
    scenes' files in order, the files showing at 0 s (`start`, for its
    cover), how long it runs, and how many clips. A long
    edit whose clips' file isn't read yet (`loading`) has its count and
    length, kept on the node. */
export function movieOf(c, assetById) {
  const edit = unpackEdit(c?.timeline);
  if (!edit) {
    const t = clipsFileOf(c?.timeline) ? c.timeline : null;
    return {
      edit: null,
      scenes: [],
      length: t?.len || 0,
      clips: t?.n || 0,
      ratio: t?.ratio,
      loading: !!t,
    };
  }
  const seen = (x) => x.kind === 'video' || x.kind === 'image';
  const shown = (list) =>
    list
      .map((x) => assetById.get(x.asset))
      // An HTML scene shows its page's picture, once it has one.
      .filter((a) => a && !a.archived && (a.kind !== 'code' || a.thumb));
  // The story's, not what plays over it (B-roll, a logo).
  let scenes = shown(
    edit.clips.filter((x) => seen(x) && !x.ov).sort((a, b) => a.at - b.at),
  );
  // An edit with no story, only lanes playing over each other: each lane's
  // first, from the bottom up.
  if (!scenes.length) {
    const rank = new Map(edit.tracks.map((t, i) => [t.id, -i]));
    const firsts = new Map();
    for (const x of edit.clips.filter(seen).sort((a, b) => a.at - b.at))
      if (!firsts.has(x.track)) firsts.set(x.track, x);
    scenes = shown(
      [...firsts.values()].sort(
        (a, b) => rank.get(a.track) - rank.get(b.track),
      ),
    );
  }
  // The files showing at 0 s, for its cover (its first frame, movieCover.js).
  const start = new Map();
  for (const x of edit.clips)
    if (x.asset && x.kind !== 'audio' && x.at <= 1e-3 && assetById.get(x.asset))
      start.set(x.asset, assetById.get(x.asset));
  return {
    edit,
    scenes,
    start,
    length: lengthOf(edit),
    clips: edit.clips.length,
    ratio: edit.ratio,
  };
}

/** The canvas's media for the editor's panel: every video, picture and
    sound file in reading order (`files`, `fileNode` as the canvas keeps
    them), and every Motion (or one-page) Code node's page as a scene
    (kind 'scene'), named after its node ("Shot 1", then "Shot 1 · 2" for
    its next file). `rawOf(id)`: a library file's row, for a recording's take. */
export function libraryOf(files, fileNode, byId, rawOf) {
  const seen = new Map();
  const out = [];
  for (const a of files) {
    if (a.archived) continue;
    const node = fileNode.get(a.id);
    const n = node && byId.get(node);
    const scene = isPageFile(a) && isSceneNode(n);
    if (!MEDIA_KINDS.includes(a.kind) && !scene) continue;
    const base = n?.name || a.name || 'File';
    const k = (seen.get(base) || 0) + 1;
    seen.set(base, k);
    // (`take`: a recording's clean file goes in as its recording.)
    const take =
      n?.kind === 'asset' ? takeAsClip(n.c, a.id, rawOf?.(n.c.rec?.raw)) : null;
    out.push({
      kind: scene ? 'scene' : a.kind,
      asset: a,
      node,
      name: k > 1 ? `${base} · ${k}` : base,
      ...(take ? { take } : {}),
    });
  }
  return out;
}

/** A video edit of a render from the 3D editor (model3d/ModelEditor.jsx
    renderOut, Save to › Video edit): video `item` (mediaItem's, with its
    `len`, `w` and `h`) in its frame (`ratio`, else the video's own shape)
    at its `fps`, cut where each of its `shots` starts ({ at, name }: the
    scene timeline's camera cuts), each clip named for its camera. */
export function renderEdit(item, { ratio, fps, shots = [] } = {}) {
  const start = RATIOS.some((r) => r[0] === ratio)
    ? newEdit({ ratio, fps })
    : { ...newEdit({ fps }), auto: true };
  let [edit] = addItems(start, [item]);
  for (const s of shots.slice(1)) [edit] = splitClips(edit, null, s.at);
  const shotAt = (t) => shots.find((s) => Math.abs(s.at - t) < 0.01);
  return {
    ...edit,
    clips: edit.clips.map((c) =>
      c.kind === 'video' && shotAt(c.at)
        ? { ...c, name: String(shotAt(c.at).name).slice(0, 60) }
        : c,
    ),
  };
}
