import {
  jobsOf,
  MAX_RUNS,
  withRun,
  shownRuns,
} from '../src/backend/nodeRuns.js';
import { pagesOf, pageOfItem } from '../src/backend/canvasPages.js';
import { FROM_LABEL, importState } from '../src/backend/videoLinks.js';
import {
  KINDS as READ_KINDS,
  stamp as readStamp,
} from '../src/backend/videoRead.js';
import {
  modelFor,
  modelsFor,
  settingsFor,
  referencePrompt,
  imageTool,
  FORMAT_LABEL,
  modelLabel,
  MAX_CONTEXT,
  pageIsMaterial,
  modelTool,
  postBase,
  SOUND_PROMPT,
  hearsSound,
} from './models.js';
import { composePrompt, docsText, isSkillDoc } from '../src/backend/docs.js';
import { isCalcDoc, withAnswers } from '../src/backend/calc.js';
import { isTableDoc } from '../src/backend/table.js';
import { PLAN_FORMATS, docsContext, dayKey } from '../src/backend/plans.js';
import { SYSTEM_MIME } from '../src/backend/designSystem.js';
import { isDataAsset } from '../src/backend/siteData.js';
import { formatLabel, lengthLabel } from './mediaFiles.js';
import { motionFormat, motionWord } from './motionFiles.js';
import { unpackEdit } from '../src/backend/video/edit.js';
import { STALE as RENDER_STALE } from '../src/backend/video/exportAsks.js';
import {
  autoOpts,
  cleanFileOf,
  cleanUsing,
  cleanedWords,
  lostSaid,
  recOf,
} from '../src/backend/video/recNode.js';
import { editLine } from '../src/backend/video/ops.js';
import {
  BOARD_W as DRAW_W,
  BOARD_H as DRAW_H,
  BOARD_INSET as DRAW_INSET,
  fileName as drawingFileName,
} from '../src/backend/draw/marks.js';
import {
  DRIVE_W,
  driveFiles,
  baseName as driveName,
} from '../src/backend/drive.js';
import { driveLink } from './files.js';
import { bytes as sizeText } from '../src/data/fileSizes.js';

/* A canvas as the server reads it for agents (server/mcpTools.js): its
   nodes and links, what each node made, and what a generation node would
   send when it runs. These mirror the canvas (src/backend/WorkspaceCanvas.jsx:
   planFor, flowOf, freeSpot), which stays the source of truth: an agent's
   nodes look and run as if they were added there. */

export const NODE_W = {
  text: 280,
  image: 336,
  video: 320,
  '3d': 280,
  code: 340,
  audio: 320,
  asset: 280,
  doc: 260,
  // A video edit (src/backend/video): its storyboard or export.
  movie: 320,
  // A drawing (src/backend/draw): its board, framed.
  draw: DRAW_W + DRAW_INSET * 2,
  // A Drive (src/backend/DriveNode.jsx): files kept together, a row each.
  drive: DRIVE_W,
  // Clips cut from a read video (src/backend/ClipsNode.jsx): 9:16 tiles.
  clips: 560,
};
export const EST_H = {
  text: 180,
  image: 360,
  video: 340,
  '3d': 400,
  code: 380,
  audio: 260,
  asset: 260,
  doc: 220,
  movie: 300,
  draw: DRAW_H + 112,
  drive: 260,
  clips: 640,
};
// A site's design system or data node, a calendar or a task list: its
// table, swatches, month or list and the box to change it, taller than a
// page's preview.
export const PART_H = 620;
// A section: a named frame drawn under the nodes, as in Figma. A new one is
// 960 × 640 at the least 240 × 160; around nodes it leaves 48 at the sides
// and its title's 56 more at the top.
export const SECTION_W = 960;
export const SECTION_H = 640;
export const SECTION_MIN_W = 240;
export const SECTION_MIN_H = 160;
export const SECTION_PAD = 48;
export const SECTION_HEAD = 56;
export const GRID = 24;
export const LINK_GAP = 72;
export const OUTPUTS = ['image', 'video', '3d', 'code', 'audio'];
/** A video's reading summary as agents read it. */
const readText = (r) =>
  [
    `Read: ${READ_KINDS[r.kind] || 'Video'}${r.title ? ` "${r.title}"` : ''}${r.secs ? `, ${readStamp(r.secs)}` : ''}${r.about ? `: ${r.about}` : '.'}`,
    r.speakers?.length &&
      `Voices: ${r.speakers.map((v, i) => `${v.name || `voice ${i + 1}`}${v.role ? ` (${v.role})` : ''} ${Math.round((v.share || 0) * 100)}%`).join(', ')}.`,
    r.topics?.length &&
      `Topics: ${r.topics.map((t) => `${readStamp(t.at)} ${t.title}`).join('; ')}.`,
    r.shots &&
      `Seen: ${[r.shots.n && `${r.shots.n} cuts`, r.shots.seen].filter(Boolean).join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');

export const KINDS = ['text', 'doc', 'asset', ...OUTPUTS];
export const KLABEL = {
  text: 'Prompt',
  image: 'Image',
  video: 'Video',
  '3d': '3D',
  code: 'Code',
  audio: 'Audio',
  asset: 'Reference',
  doc: 'Document',
  movie: 'Video edit',
  draw: 'Drawing',
  clips: 'Clips',
};
const ACTIVE = ['submitting', 'queued', 'in_progress', 'saving'];
const FAILED = ['failed', 'nsfw', 'unknown', 'canceled'];
// A drawing feeds what a picture does: a picture of it is sent (infoOf).
const SOURCES = [
  'text',
  'doc',
  'asset',
  'image',
  'video',
  '3d',
  'code',
  'draw',
];

export { jobsOf, MAX_RUNS, withRun };
export const kindOf = (c) => (c?.type === 'note' ? 'text' : c?.type);
export const snap = (v) => Math.round(v / GRID) * GRID;
const clip = (t, max) => {
  const s = String(t || '').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
};

/** Nodes, links and sections from a canvas's live rows, as the canvas
    draws them: sections biggest first, the order they're drawn in. Each
    node and section names the page of the canvas it's on (`sheet`, null
    for the home page of a canvas of one: src/backend/canvasPages.js), a
    link shows only between two on one page, and `pages` lists them; with
    `page` (a page's id, or null), only what's on that page. */
export function graphOf(rows, { page } = {}) {
  const nodes = [],
    edges = [],
    sections = [];
  const items = new Map(
    rows.filter((r) => !r.deleted).map((r) => [r.id, r.content || {}]),
  );
  const pages = pagesOf(items);
  const sheetOf = (id) =>
    pageOfItem(id, items.get(id), pages, (x) => items.get(x));
  for (const r of rows) {
    if (r.deleted) continue;
    const c = r.content || {};
    if (page !== undefined && c.type !== 'edge' && sheetOf(r.id) !== page)
      continue;
    if (c.type === 'edge') {
      edges.push({ id: r.id, from: c.from, to: c.to, version: r.version });
      continue;
    }
    if (c.type === 'section') {
      sections.push({
        id: r.id,
        kind: 'section',
        c,
        version: r.version,
        sheet: sheetOf(r.id),
        name: c.name || 'Section',
        x: c.x ?? 0,
        y: c.y ?? 0,
        w: Math.max(SECTION_MIN_W, c.w ?? SECTION_W),
        h: Math.max(SECTION_MIN_H, c.h ?? SECTION_H),
      });
      continue;
    }
    const kind = kindOf(c);
    if (!NODE_W[kind]) continue;
    nodes.push({
      id: r.id,
      kind,
      c,
      // A drawing's marks, summed up (canvasRead.js readDrawings).
      ...(kind === 'draw' && r.drawing ? { drawing: r.drawing } : {}),
      version: r.version,
      sheet: sheetOf(r.id),
      name: c.name || (kind === 'text' ? 'Note' : KLABEL[kind]),
      x: c.x ?? 0,
      y: c.y ?? 0,
      w: c.w ?? NODE_W[kind],
    });
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // A link shows only while both of its ends do, on one page.
  const shown = edges.filter(
    (e) =>
      byId.has(e.from) &&
      byId.has(e.to) &&
      byId.get(e.from).sheet === byId.get(e.to).sheet,
  );
  sections.sort((a, b) => b.w * b.h - a.w * a.h);
  return { nodes, edges: shown, byId, sections, pages };
}

export const inputsOf = (g, id) =>
  g.edges
    .filter((e) => e.to === id)
    .map((e) => g.byId.get(e.from))
    .filter(Boolean);
export const outputsTo = (g, id) =>
  g.edges
    .filter((e) => e.from === id)
    .map((e) => g.byId.get(e.to))
    .filter(Boolean);

/** Whether `to` can be fed by `from` (the canvas's canFeed): prompts take
    references, generation nodes take prompts, documents and files; pages
    feed only pages, 3D models only 3D nodes, and a sound file only audio
    nodes and prompts (as the sound a new version is judged against: no
    audio model listens to one), or a video model that takes audio
    (models.js hearsSound). `assetKind` is the kind of the file an
    asset node shows. */
export function canFeed(from, to, assetKind) {
  if (!from || !to || from.id === to.id) return false;
  const k =
    from.kind === 'asset'
      ? assetKind
      : from.kind === 'draw'
        ? 'image'
        : from.kind;
  // A video edit is wired from the nodes whose videos, pictures, sounds
  // or words it plays.
  if (to.kind === 'movie')
    return (
      from.kind === 'text' || (from.kind !== 'draw' && MOVIE_KINDS.includes(k))
    );
  if (!(OUTPUTS.includes(to.kind) || to.kind === 'text')) return false;
  if (from.kind === 'asset' && !ASSET_KINDS.includes(k)) return false;
  if (to.kind === 'text')
    return from.kind !== 'text' && k !== '3d' && SOURCES.includes(from.kind);
  if (k === 'code' && to.kind !== 'code') return false;
  if (k === '3d' && to.kind !== '3d') return false;
  if (k === 'audio' && to.kind !== 'audio' && !hearsSound(to)) return false;
  // An FBX is the end of a line: no model reads one.
  if (from.kind === '3d' && from.c?.model === 'tripo-fbx') return false;
  // Audio nodes can feed video models that take sound as input.
  return (
    SOURCES.includes(from.kind) || (from.kind === 'audio' && hearsSound(to))
  );
}
const ASSET_KINDS = ['image', 'video', '3d', 'code', 'audio'];
const MOVIE_KINDS = ['image', 'video', 'audio'];
/** Whether `b` is reachable from `a`, so a link b → a would make a loop. */
export function reaches(g, a, b) {
  const seen = new Set(),
    stack = [a];
  while (stack.length) {
    const id = stack.pop();
    if (id === b) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of g.edges) if (e.from === id) stack.push(e.to);
  }
  return false;
}

/** Every job the canvas's generation nodes ran. */
export const canvasJobs = (g) => [
  ...new Set(
    g.nodes.filter((n) => OUTPUTS.includes(n.kind)).flatMap((n) => jobsOf(n.c)),
  ),
];
/** A job's outputs from library rows, in output order: files at
    <workspace>/<job>/output-<n> (prepared files are kept apart). */
export function outputsByJob(assets) {
  const map = new Map();
  for (const a of assets) {
    const [, job, file] = a.storage_path.split('/');
    if (!/^output-\d+$/.test(file || '') || a.archived) continue;
    if (!map.has(job)) map.set(job, []);
    map.get(job).push(a);
  }
  for (const list of map.values())
    list.sort(
      (a, b) =>
        Number(a.storage_path.split('-').pop()) -
        Number(b.storage_path.split('-').pop()),
    );
  return map;
}

/** What a node shows: its status, its runs newest first, its outputs (the
    gallery) and the file it feeds forward. `lib` holds `jobs` (by id),
    `outputs` (by job id) and `assets` (by id). */
export function infoOf(n, lib) {
  // A video edit: the MP4 last exported from it.
  if (n.kind === 'movie') {
    const out = n.c.out ? lib.assets.get(n.c.out) : null;
    const file = out && !out.archived ? out : null;
    // (Not frames asked for: save_frame keeps its ask here too.)
    const r = n.c.render?.frames ? null : n.c.render;
    // Being made in a tab now (its claim renewed each minute), or waiting for
    // one: "export queued" read the same either way, so an agent couldn't
    // tell an export no tab had taken up from one being made.
    const making =
      r &&
      !r.error &&
      r.claim?.at &&
      Date.now() - Date.parse(r.claim.at) <= RENDER_STALE
        ? r.claim.at
        : null;
    return {
      status: r && !r.error ? 'exporting' : file ? 'done' : 'idle',
      making,
      file,
      outputs: file ? [file] : [],
      runs: [],
      error: r?.error || null,
    };
  }
  if (n.kind === 'draw') {
    const file = drawingFile(n, lib);
    return { status: file ? 'done' : 'idle', file, outputs: [], runs: [] };
  }
  if (n.kind === 'asset') {
    const asset = lib.assets.get(n.c.assetId) || null;
    return {
      status: asset && !asset.archived ? 'done' : 'missing',
      file: asset,
      outputs: asset ? [asset] : [],
      runs: [],
    };
  }
  if (!OUTPUTS.includes(n.kind))
    return { status: 'idle', outputs: [], runs: [] };
  const ids = jobsOf(n.c);
  const runs = ids
    .slice()
    .reverse()
    .map((id) => lib.jobs.get(id) || { id, status: 'unknown', missing: true });
  const outputs = shownRuns(n.c, (id) => !!lib.outputs.get(id)?.length).flatMap(
    (id) => lib.outputs.get(id) || [],
  );
  // An uploaded model on a 3D node.
  const upload = n.c.assetId ? lib.assets.get(n.c.assetId) : null;
  if (upload) outputs.push(upload);
  const file = outputs.find((a) => a.id === n.c.pick) || outputs[0] || null;
  const last = lib.jobs.get(n.c.jobId);
  const status = runs.some((j) => ACTIVE.includes(j.status))
    ? 'generating'
    : outputs.length
      ? 'done'
      : last && FAILED.includes(last.status)
        ? 'failed'
        : 'idle';
  return { status, file, outputs, runs, error: last?.error || null };
}

/** A drawing's marks by kind, most first: "2 sticky notes, 1 arrow". */
export const drawingKinds = (kinds) =>
  Object.entries(kinds || {})
    .sort((p, q) => q[1] - p[1])
    .map(([k, c]) => `${c} ${k}${c === 1 || k === 'text' ? '' : 's'}`)
    .join(', ');

/** The picture drawing `n` is sent as (the canvas's drawFiles): the one
    its node keeps (`png`) while it's what the marks show (`pngOf`, the
    key readDrawings gives them, draw/marks.js drawingKey), else a stand-in
    that a run draws and uploads first (mcpTools.js sendDrawings); none
    when it's empty. Read without its marks, the one it keeps. */
export function drawingFile(n, lib) {
  const kept = n.c.png ? lib.assets.get(n.c.png) : null;
  const png = kept && !kept.archived ? kept : null;
  const d = n.drawing;
  if (!d) return png;
  if (!d.total) return null;
  if (png && n.c.pngOf === d.key) return png;
  return {
    id: `drawing:${n.id}:${d.key}`,
    standIn: true,
    drawing: n.id,
    kind: 'image',
    name: drawingFileName(n.name, 'png'),
    mime_type: 'image/png',
  };
}

/** The node that a library file is shown or made on, if any. */
export const nodeOfAsset = (g, lib, assetId) =>
  g.nodes.find((n) =>
    n.kind === 'asset'
      ? n.c.assetId === assetId
      : OUTPUTS.includes(n.kind) &&
        jobsOf(n.c).some((j) =>
          (lib.outputs.get(j) || []).some((a) => a.id === assetId),
        ),
  ) || null;

/** What a generation node would send when it runs (the canvas's planFor):
    model, settings, the prompt with its connected text, and its reference
    files in order. `issue` says why it can't run yet. */
export function planOf(g, lib, n) {
  const kind = n.kind,
    c = n.c;
  const model = modelsFor(kind).length ? modelFor(kind, c.model) : null;
  if (!model) return { issue: 'This node doesn’t make anything.' };
  const max = model.maxPrompt || 4000;
  const direct = inputsOf(g, n.id);
  const fileOf = (x) => infoOf(x, lib).file;
  const kindOfInput = (x) =>
    x.kind === 'asset' || x.kind === 'draw' || OUTPUTS.includes(x.kind)
      ? fileOf(x)?.kind
      : null;
  // What a prompt has attached goes to whatever it feeds; a 3D node takes
  // one image, and one wired straight in beats any attached to a prompt.
  const attached = (list) => {
    const seen = new Set();
    return list
      .flatMap((x) => (x.kind === 'text' ? [x, ...inputsOf(g, x.id)] : [x]))
      .filter((x) => x && !seen.has(x.id) && seen.add(x.id));
  };
  const directImages = direct.filter((x) => kindOfInput(x) === 'image');
  let inputs = kind === '3d' && directImages.length ? direct : attached(direct);
  const set = settingsFor(model, c);
  const skill = kind === 'code' && set.format === 'skill';
  const wired = new Set(direct.map((x) => x.id));
  inputs = inputs.filter((x) => {
    if ((wired.has(x.id) && !skill) || x.kind === 'text' || x.kind === 'doc')
      return true;
    const k = kindOfInput(x);
    // Only models that take audio receive the sound file.
    return !(
      (k === 'image' && !model.images) ||
      (k === 'video' && !model.videos) ||
      (k === '3d' && !model.models) ||
      (k === 'code' && !model.codes) ||
      (k === 'audio' && !model.audios)
    );
  });
  const texts = inputs
    .filter((x) => x.kind === 'text' && x.id !== c.planFrom)
    .map((x) => (x.c.text || '').trim())
    .filter(Boolean)
    .join(' · ');
  // A Code node revises an HTML document's page instead of reading it.
  const pageOf = (x) => {
    const a = x.kind === 'doc' && x.c.pageId && lib.assets.get(x.c.pageId);
    return kind === 'code' && a && !a.archived ? a : null;
  };
  // A calculator goes along with its answers, at the day's rates
  // (readLibrary's).
  const docs = inputs
    .filter((x) => x.kind === 'doc' && x.c.text && !pageOf(x))
    .map((x) => ({
      id: x.id,
      name: x.name,
      text: isCalcDoc(x.c)
        ? withAnswers(x.c.text, { rates: lib.rates })
        : x.c.text,
    }));
  // A calendar or task list reads its documents whole, apart from the
  // prompt, each with its node id for the items it takes from it.
  const plan = kind === 'code' && PLAN_FORMATS.includes(set.format);
  const files = inputs
    .map((x) => pageOf(x) || (x.kind === 'doc' ? null : fileOf(x)))
    .filter(Boolean);
  const of = (k) => files.filter((a) => a.kind === k);
  let images = of('image'),
    videos = of('video'),
    models = of('3d'),
    codes = of('code');
  // Videos take spoken audio for a talking photo or references for Muse.
  // Elsewhere a sound is only there to compare with.
  const audios = modelsFor(kind).some((m) => m.audios) ? of('audio') : [];
  // A calendar or task list made already keeps what it has (its ids, the
  // boxes ticked): its own file is the current one, as the canvas's Edit
  // sends it.
  const own =
    (plan || (kind === 'code' && set.format === 'post')) && infoOf(n, lib).file;
  if (own && !codes.some((a) => a.id === own.id)) codes = [own, ...codes];
  const covered = !!texts && c.covers === texts;
  let base = [covered ? '' : texts, (c.prompt || '').trim()]
    .filter(Boolean)
    .join('. ');
  if (!base && kind === '3d' && images.length) base = 'Image to 3D model';
  if (!base && imageTool(model) && images.length)
    base = (
      images[0].prompt || (model.cutout ? 'Remove background' : 'Upscale ×2')
    ).slice(0, 1000);
  // (Not a talking photo's: its prompt is what the person says, unless a
  // sound wired in says it.)
  if (!base && images.length && !model.avatar)
    base = referencePrompt(kind, set.format);
  if (!base && audios.length && model.audios)
    base = model.audioPrompt || SOUND_PROMPT;
  if (!base && skill) base = referencePrompt(kind, 'skill');
  if (!base && plan && docs.length) base = referencePrompt(kind, set.format);
  // (A Retexture's words are its own; the rest make theirs, postBase.)
  if (model.post && !model.words) base = models.length ? postBase(model) : '';
  let context = null;
  if (skill) {
    const flow = flowOf(g, lib, n.id, model.images || 0);
    context = flow.text;
    images = flow.images;
  }
  if (plan) context = docsContext(docs, dayKey(), MAX_CONTEXT);
  // Any other code run reads its documents whole, beside its prompt.
  const read = kind === 'code' && !plan && !skill && docs.length > 0;
  if (read) context = docsText(docs, MAX_CONTEXT);
  let issue = null;
  if (imageTool(model) && images.length !== 1)
    issue = model.cutout
      ? 'Connect one image to remove its background.'
      : 'Connect one image to upscale.';
  // A talking photo needs the photo of the person who speaks; a trained
  // twin (`look`) is that person already, and takes none.
  if (!issue && model.avatar && model.look && images.length)
    issue = `${model.name} is you already, so it takes no photo. Disconnect the photo.`;
  if (!issue && model.avatar && !model.look && images.length !== 1)
    issue = images.length
      ? `${model.name} takes one photo of a person.`
      : 'Connect a photo of a person to make them talk.';
  if (!issue && model.post && models.length !== 1)
    issue =
      model.post === 'agent'
        ? 'Connect one 3D model for the agent to change.'
        : modelTool(model)
          ? `Connect one 3D model to ${model.label}.`
          : `Connect one 3D character to ${model.post}.`;
  for (const [list, most, noun] of [
    [images, model.images || 0, 'reference images'],
    [videos, model.videos || 0, 'reference videos'],
    [models, model.models || 0, '3D models'],
    [codes, model.codes || 0, 'pages to revise'],
  ])
    if (!issue && list.length > most)
      issue = most
        ? `${model.name} takes up to ${most} ${noun}.`
        : `${model.name} can’t use ${noun}. Pick another model.`;
  if (!issue && audios.length > (model.audios || 0))
    issue = model.audios
      ? `${model.name} takes ${model.audios === 1 ? 'one sound' : `up to ${model.audios} sounds`}.`
      : `${model.name} can’t use sounds. Pick another model.`;
  // A sound still to be made is waited for, rather than the prompt read.
  if (
    !issue &&
    model.audios &&
    !audios.length &&
    direct.some((x) => x.kind === 'audio' && !fileOf(x))
  )
    issue = 'Waiting for the sound wired into it. Generate that first.';
  const prompt = composePrompt(base, plan || read ? [] : docs, max);
  if (!issue && !prompt.trim())
    issue = 'This node has no prompt. Connect a prompt or give it one.';
  if (!issue && base.length > max)
    issue = `${model.name} takes prompts up to ${max.toLocaleString()} characters.`;
  const references = [
    ...images,
    ...videos,
    ...models,
    ...codes,
    ...(model.audios ? audios : []),
  ];
  // An edit's marked area applies to the image it was drawn on, while that
  // image comes first.
  const mask =
    c.mask && model.masks && images[0]?.id === c.maskFor ? c.mask : null;
  // An outpaint's new space, while the image it's around comes first.
  const pad =
    !mask && c.pad && model.masks && images[0]?.id === c.padFor ? c.pad : null;
  return {
    model,
    settings: set,
    prompt,
    references,
    context,
    mask,
    pad,
    fit: c.edit && c.fit != null ? c.fit : undefined,
    keepDetail: !!(c.edit && c.keepDetail),
    // A film's scene matches the style frames wired into it, rather than
    // editing them (the canvas's `match`).
    fresh: kind === 'code' && !!c.match && codes.length > 0,
    // A page made as another kind of file is what this one is made from,
    // not the page it revises (the canvas's).
    material:
      kind === 'code' &&
      inputs.some((x) => {
        const a = pageOf(x) || (x.kind === 'doc' ? null : fileOf(x));
        return (
          a?.kind === 'code' &&
          pageIsMaterial(
            a.mime_type === SYSTEM_MIME
              ? 'system'
              : isDataAsset(a)
                ? 'data'
                : x.kind === 'code'
                  ? settingsFor(modelFor('code', x.c.model), x.c).format
                  : 'website',
            set.format,
          )
        );
      }),
    issue,
  };
}

/** The flow before node `id`, written out for a skill run (the canvas's
    flowOf): each step with its settings, prompts and documents, and the
    images it showed, nearest first. */
export function flowOf(g, lib, id, most = 8) {
  const far = new Map();
  let ring = inputsOf(g, id);
  for (let d = 1; ring.length && d <= 30; d++) {
    const next = [];
    for (const x of ring) {
      if (x.id === id || far.get(x.id) >= d) continue;
      far.set(x.id, d);
      next.push(...inputsOf(g, x.id));
    }
    ring = next;
  }
  const steps = [...far.keys()]
    .map((x) => g.byId.get(x))
    .filter(Boolean)
    .sort((a, b) => far.get(b.id) - far.get(a.id) || a.x - b.x)
    .slice(-60);
  const num = new Map(steps.map((n, i) => [n.id, i + 1]));
  const images = [];
  for (const n of [...steps].reverse()) {
    // A drawing is a step by name, as the canvas writes it, not a picture.
    const a = n.kind === 'draw' ? null : infoOf(n, lib).file;
    if (a?.kind === 'image' && !images.includes(a) && images.length < most)
      images.push(a);
  }
  const shown = (a) =>
    images.includes(a) ? ` (attached image ${images.indexOf(a) + 1})` : '';
  const text = steps
    .map((n) => {
      const i = infoOf(n, lib);
      const a = i.file;
      const model = OUTPUTS.includes(n.kind)
        ? modelFor(n.kind, n.c.model)
        : null;
      const st = model ? settingsFor(model, n.c) : {};
      const fed = inputsOf(g, n.id)
        .filter((x) => num.has(x.id))
        .map((x) => `step ${num.get(x.id)}`);
      const what =
        n.kind === 'text'
          ? 'Prompt'
          : n.kind === 'doc'
            ? isCalcDoc(n.c)
              ? 'Calculator'
              : isTableDoc(n.c)
                ? 'Table'
                : 'Document'
            : n.kind === 'asset'
              ? `Reference ${a?.kind || 'file'}`
              : `${KLABEL[n.kind]} node`;
      const how = model
        ? [
            model.name,
            FORMAT_LABEL[st.format],
            st.ar,
            st.res,
            st.quality && `${st.quality} quality`,
            st.n > 1 && `${st.n} images`,
            st.dur && `${st.dur} s`,
            st.effort && `${st.effort} effort`,
            st.rigging && st.rigging !== 'off' && st.rigging,
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
      return [
        `Step ${num.get(n.id)} · ${what} "${n.name}"${how ? ` · ${how}` : ''}`,
        fed.length && `Fed by ${fed.join(', ')}.`,
        n.kind === 'text' && clip(n.c.text, 4000),
        n.kind === 'doc' &&
          clip(
            isCalcDoc(n.c)
              ? withAnswers(n.c.text || '', { rates: lib.rates })
              : n.c.text,
            6000,
          ),
        n.kind === 'asset' && a && `File: "${a.name}"${shown(a)}`,
        // A video read (src/backend/videoRead.js): what it is and is about.
        n.kind === 'asset' &&
          a &&
          n.c.read?.status === 'done' &&
          n.c.read.sum &&
          readText(n.c.read.sum),
        // A video still coming in from a link (src/backend/videoLinks.js).
        n.kind === 'asset' &&
          !a &&
          n.c.imp &&
          `A video coming in from ${FROM_LABEL[n.c.imp.from] || 'a link'}${n.c.imp.url ? ` (${n.c.imp.url})` : ''}: ${importState(n.c).status}${n.c.imp.err ? `, ${clip(n.c.imp.err, 200)}` : ''}.`,
        OUTPUTS.includes(n.kind) &&
          (n.c.prompt || '').trim() &&
          `${n.c.edit || n.c.editOf ? 'Asked to change' : 'Prompt'}: ${clip(n.c.prompt, 4000)}`,
        OUTPUTS.includes(n.kind) &&
          (i.outputs.length
            ? `Made ${i.outputs.length} ${i.outputs.length === 1 ? 'version' : 'versions'}; the one used: ${a?.kind || n.kind}${a ? shown(a) : ''}.`
            : 'Not generated yet.'),
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n')
    .slice(0, 60000);
  return { text: text || 'This node has nothing before it.', images };
}

/* ---------- placement ---------- */

/** A node's box, with its height estimated as the canvas does before it
    measures one. */
export function rectOf(n) {
  const kind = n.kind || kindOf(n.c);
  const c = n.c || n;
  let h = EST_H[kind] || 220;
  const len = String(c.text || '').length;
  if (kind === 'text') h = 120 + 21 * Math.ceil(len / 32);
  // A Markdown document scrolls inside a body up to 400 px tall, under its
  // header and Preview / Code tabs; others show a short excerpt.
  // A PDF shows its first page instead, about a portrait page's height.
  // A calculator grows with its lines, up to 400 px of them.
  if (kind === 'doc' && isCalcDoc(c))
    h = 110 + Math.min(400, 22 * String(c.text || '').split('\n').length);
  // A table: its rows, a line or more each, under its header, and its foot.
  else if (kind === 'doc' && isTableDoc(c))
    h =
      90 +
      Math.max(
        c.h || 0,
        37 * Math.max(1, String(c.text || '').split('\n').length - 1),
      );
  else if (kind === 'doc')
    h =
      c.mime === 'text/markdown' || /\.md$/i.test(c.name || '')
        ? Math.min(560, 150 + 22 * Math.ceil(len / 36))
        : c.pdfId
          ? 420
          : 240;
  // An agent's log grows with every call: held at its tallest.
  if (c.agentLog) h = 640;
  // A drawing: its board, its header and foot.
  if (kind === 'draw') h = (c.h ?? DRAW_H) + 112;
  if (
    kind === 'code' &&
    ['data', 'system', 'post', ...PLAN_FORMATS].includes(c.format)
  )
    h = PART_H;
  // A Drive: a row a file under its header, until its list scrolls.
  if (kind === 'drive') {
    const count = Array.isArray(c.files) ? c.files.length : 0;
    h = 90 + (count ? Math.min(360, count * 44 + 8) : 170);
  }
  const w = n.w ?? c.w ?? NODE_W[kind];
  // An image or video node is its picture, at its ratio, inside about
  // 260 px (290 for video) of header, prompt and footer.
  const ar = /^(\d+):(\d+)$/.exec(c.ar || '');
  if (ar && (kind === 'image' || kind === 'video'))
    h = (kind === 'video' ? 290 : 260) + Math.round(((w - 20) * ar[2]) / ar[1]);
  return { x: n.x ?? c.x ?? 0, y: n.y ?? c.y ?? 0, w, h };
}
// Free means clear of every node by 28 px, and 26 px more above for the
// name each node shows over it.
const clearOf = (rects, x, y, w, h) =>
  rects.every(
    (r) =>
      x + w + 28 <= r.x ||
      r.x + r.w + 28 <= x ||
      y + h + 28 <= r.y - 26 ||
      r.y + r.h + 28 <= y - 26,
  );
/** The nearest free spot for a `w` × `h` node: straight down from (x, y),
    or, `right`, along the row and then down. Snapped to the grid. */
export function freeSpot(g, x, y, w, h, { right = false, extra = [] } = {}) {
  const rects = [...g.nodes.map(rectOf), ...extra];
  for (let i = 0; i < 200; i++) {
    const cx = right ? x + (i % 4) * (w + LINK_GAP) : x;
    const cy = right ? y + Math.floor(i / 4) * 48 : y + i * 48;
    if (clearOf(rects, cx, cy, w, h)) return [snap(cx), snap(cy)];
  }
  return [snap(x), snap(y + 200 * 48)];
}
/** Where a new group of nodes starts: under everything already there, at
    its left edge; the origin on an empty canvas. */
export function belowAll(g) {
  // Agents' logs keep to their own column at the left.
  const work = g.nodes.filter((n) => !n.c.agentLog);
  if (!work.length) return [0, 0];
  const rects = work.map(rectOf);
  return [
    snap(Math.min(...rects.map((r) => r.x))),
    snap(Math.max(...rects.map((r) => r.y + r.h)) + GRID * 4),
  ];
}
/** Graph `g` (graphOf's) with only what's on page `sheet`. */
export function onPage(g, sheet) {
  const nodes = g.nodes.filter((n) => n.sheet === sheet);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return {
    ...g,
    nodes,
    byId,
    edges: g.edges.filter((e) => byId.has(e.from) && byId.has(e.to)),
    sections: (g.sections || []).filter((s) => s.sheet === sheet),
  };
}
export const maxZ = (g) =>
  g.nodes.reduce((z, n) => Math.max(z, Number(n.c.z) || 0), 0);
/** Where a canvas's nodes and sections are, for placing more beside them. */
export function extentOf(g) {
  const rects = [...g.nodes.map(rectOf), ...(g.sections || [])];
  if (!rects.length) return null;
  return {
    left: Math.round(Math.min(...rects.map((r) => r.x))),
    top: Math.round(Math.min(...rects.map((r) => r.y))),
    right: Math.round(Math.max(...rects.map((r) => r.x + r.w))),
    bottom: Math.round(Math.max(...rects.map((r) => r.y + r.h))),
  };
}
/* ---------- sections ---------- */

/** What section `s` holds, as the canvas moves it: the nodes whose middle
    is inside it, and the smaller sections wholly inside it. */
export function sectionHolds(g, s) {
  const inside = (x, y) =>
    x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
  // On its page only (graphOf's `sheet`).
  const here = (o) =>
    s.sheet === undefined || o.sheet === undefined || o.sheet === s.sheet;
  const nodes = g.nodes.filter((n) => {
    const r = rectOf(n);
    return here(n) && inside(r.x + r.w / 2, r.y + r.h / 2);
  });
  const sections = (g.sections || []).filter(
    (o) =>
      o.id !== s.id &&
      here(o) &&
      o.w * o.h < s.w * s.h &&
      o.x >= s.x &&
      o.y >= s.y &&
      o.x + o.w <= s.x + s.w &&
      o.y + o.h <= s.y + s.h,
  );
  return { nodes, sections };
}
/** A section's box around `rects` (nodes' or sections'): `pad` at the
    sides and bottom, and room for its title and the nodes' names above,
    on the grid. */
export function sectionAround(rects, pad = SECTION_PAD) {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.x)) - pad,
    top = Math.min(...rects.map((r) => r.y)) - pad - SECTION_HEAD,
    right = Math.max(...rects.map((r) => r.x + r.w)) + pad,
    bottom = Math.max(...rects.map((r) => r.y + r.h)) + pad;
  const x = Math.floor(left / GRID) * GRID,
    y = Math.floor(top / GRID) * GRID;
  return {
    x,
    y,
    w: Math.max(SECTION_MIN_W, Math.ceil((right - x) / GRID) * GRID),
    h: Math.max(SECTION_MIN_H, Math.ceil((bottom - y) / GRID) * GRID),
  };
}

/** The sections around a new one at `box` that grow upward so their
    titles stay clear of its title, smallest first: [{ id, y, h }]. */
export function roomAbove(g, box) {
  const out = [];
  let inner = box;
  for (const o of (g.sections || [])
    .filter(
      (o) =>
        o.x <= box.x &&
        o.y <= box.y &&
        o.x + o.w >= box.x + box.w &&
        o.y + o.h >= box.y + box.h,
    )
    .sort((a, b) => a.w * a.h - b.w * b.h)) {
    const gap = inner.y - o.y;
    if (gap >= SECTION_HEAD) {
      inner = o;
      continue;
    }
    const by = Math.ceil((SECTION_HEAD - gap) / GRID) * GRID;
    inner = {
      id: o.id,
      name: o.name,
      x: o.x,
      y: o.y - by,
      w: o.w,
      h: o.h + by,
    };
    out.push(inner);
  }
  return out;
}

/** "Image 3": the next free name for a kind, as the canvas names nodes. */
export function autoName(g, kind, base = KLABEL[kind]) {
  let i = g.nodes.filter((n) => n.kind === kind).length + 1;
  while (g.nodes.some((n) => n.name === `${base} ${i}`)) i++;
  return `${base} ${i}`;
}
/** A generation node's content as the canvas makes it (fresh): `settings`
    (with its `model`) normalised to what the model takes, then `rest`. */
export function freshNode(g, kind, settings = {}, rest = {}) {
  const model = modelFor(kind, settings.model);
  const set = settingsFor(model, settings);
  return {
    type: kind,
    name: autoName(g, kind),
    prompt: '',
    model: model.id,
    ...Object.fromEntries(
      Object.entries(set).filter(([, v]) => v !== undefined),
    ),
    ...(settings.ar && model.ar?.includes(settings.ar) ? { arSet: true } : {}),
    w: NODE_W[kind],
    z: maxZ(g) + 1,
    ...rest,
  };
}

/* ---------- describing ---------- */

/** One node in plain words and as data, for get_canvas and the tools'
    answers. `urls` maps asset ids to signed links. */
export function describeNode(g, lib, n, urls = new Map()) {
  const i = infoOf(n, lib);
  const fileOut = (a) =>
    a && {
      asset_id: a.id,
      kind: a.kind,
      name: a.name,
      mime_type: a.mime_type,
      ...fileFacts(a),
      url: urls.get(a.id) || null,
    };
  const base = {
    id: n.id,
    type:
      n.kind === 'text'
        ? 'prompt'
        : n.kind === 'asset'
          ? 'file'
          : n.kind === 'doc'
            ? isSkillDoc(n.c)
              ? 'skill'
              : 'document'
            : n.kind,
    name: n.name,
    x: n.x,
    y: n.y,
    via: n.c.via || null,
    ...(n.c.note ? { note: n.c.note } : {}),
    inputs: inputsOf(g, n.id).map((x) => x.id),
    outputs: outputsTo(g, n.id).map((x) => x.id),
  };
  if (n.kind === 'text')
    return { ...base, text: n.c.text || '', medium: n.c.medium || 'auto' };
  if (n.kind === 'doc')
    return {
      ...base,
      text: clip(n.c.text, 3000),
      // A longer one says how long, for read_file to read it whole.
      ...(String(n.c.text || '').length > 3000
        ? { length: n.c.text.length }
        : {}),
      // A calculator: its lines with each one's answer as Fil shows it.
      ...(isCalcDoc(n.c)
        ? {
            calculator: true,
            answers: clip(
              withAnswers(n.c.text || '', { rates: lib.rates }),
              3000,
            ),
          }
        : {}),
      // A table (src/backend/table.js): its text a Markdown table.
      ...(isTableDoc(n.c) ? { table: true } : {}),
      // A copy of a web page: the address it came from.
      ...(n.c.url ? { url: n.c.url, clone: true } : {}),
      // A PDF it shows (its text is the text above), and how many pages.
      ...(n.c.pdfId
        ? {
            file: fileOut(lib.assets.get(n.c.pdfId)) || null,
            ...(n.c.pages ? { pages: n.c.pages } : {}),
          }
        : {}),
    };
  if (n.kind === 'asset')
    return {
      ...base,
      status: i.status,
      file: fileOut(i.file),
      // A recording made in Fil: what it is and its clean voice.
      ...(recOf(n.c)
        ? {
            recording: {
              of: recOf(n.c),
              clean_voice: !!autoOpts(n.c),
              cleaning: !!n.c.rec.job,
              cleaned:
                cleanUsing(n.c) === 'clean'
                  ? cleanedWords(n.c.rec.clean.opts)
                  : null,
              ...(n.c.rec.clean?.back?.length && !n.c.rec.clean.noBack
                ? { lost_words: n.c.rec.clean.back.map(([, , said]) => said) }
                : {}),
              ...(n.c.rec.raw ? { original: n.c.rec.raw } : {}),
              ...(n.c.rec.shot
                ? { look: n.c.rec.look || null, as_shot: n.c.rec.shot }
                : {}),
              ...(n.c.rec.err ? { clean_error: clip(n.c.rec.err, 300) } : {}),
            },
          }
        : {}),
    };
  // Clips cut from a read video (server/videoClips.js): which video, how
  // its run went and the best it found; their clips are in its file.
  if (n.kind === 'clips') {
    const r = n.c.run || {};
    return {
      ...base,
      video: n.c.video || null,
      status: r.status || 'new',
      ...(r.status === 'done' ? { clips: r.n || 0, best: r.top || [] } : {}),
      ...(r.err ? { error: r.err } : {}),
      ...(n.c.kept && Object.keys(n.c.kept).length
        ? { kept: Object.values(n.c.kept) }
        : {}),
    };
  }
  // A Drive (src/backend/drive.js): its files, each with a download link
  // that works for a day (files.js).
  if (n.kind === 'drive') {
    const origin = (process.env.SITE_URL || 'http://127.0.0.1:4747').replace(
      /\/$/,
      '',
    );
    const until = Math.floor(Date.now() / 1000) + 24 * 3600;
    const files = driveFiles(n.c).map((f) => {
      const a = lib.assets.get(f.id);
      const name = driveName(f.path);
      return {
        asset_id: f.id,
        path: f.path,
        name,
        size_bytes: a?.size_bytes ?? f.size ?? null,
        ...(a?.archived ? { in_trash: true } : {}),
        ...(a ? {} : { missing: true }),
        url: driveLink(origin, { id: f.id, name }, until),
      };
    });
    return {
      ...base,
      files,
      size_bytes: files.reduce((t, f) => t + (f.size_bytes || 0), 0),
    };
  }
  if (n.kind === 'draw') {
    const d = n.drawing || { total: 0, count: {}, words: [] };
    // What the nodes it feeds are sent: a picture of its board, the one
    // last sent while it's still what it shows (else drawn as they run).
    const pic = base.outputs.length ? drawingFile(n, lib) : null;
    return {
      ...base,
      board: {
        width: (n.w ?? NODE_W.draw) - DRAW_INSET * 2,
        height: n.c.h ?? DRAW_H,
      },
      marks: d.total,
      kinds: d.count,
      words: d.words,
      ...(pic
        ? {
            picture: pic.standIn
              ? { current: false }
              : { current: true, ...fileOut(pic) },
          }
        : {}),
    };
  }
  if (n.kind === 'movie') {
    const edit = unpackEdit(n.c.timeline);
    return {
      ...base,
      status: i.status,
      ...(i.error ? { error: i.error } : {}),
      // (Being made in a tab now: when it was last heard from.)
      ...(i.making ? { making: i.making } : {}),
      video: edit
        ? {
            summary: editLine(edit),
            shape: edit.ratio,
            fps: edit.fps,
            clips: edit.clips.length,
          }
        : null,
      file: fileOut(i.file),
    };
  }
  const model = modelFor(n.kind, n.c.model);
  const set = settingsFor(model, n.c);
  return {
    ...base,
    model: model.id,
    model_name: model.name,
    settings: Object.fromEntries(
      Object.entries(set).filter(([, v]) => v != null),
    ),
    prompt: n.c.prompt || '',
    ...(n.c.edit ? { edit: true } : {}),
    ...(n.c.frame ? { frame: n.c.frame } : {}),
    status: i.status,
    ...(i.error && i.status === 'failed' ? { error: i.error } : {}),
    runs: i.runs.map((j) => ({
      job_id: j.id,
      status: j.status,
      model: j.model ? modelLabel(j.model) : null,
      prompt: j.prompt ? clip(j.prompt, 300) : null,
      credits: j.credits ?? null,
      at: j.created_at || null,
      outputs: (lib.outputs.get(j.id) || []).map((a) => a.id),
    })),
    picked: fileOut(i.file),
    output_count: i.outputs.length,
  };
}

/** A sound's or video's format and length (`duration_seconds`, null when
    unknown) and a file's size, for agents. */
export function fileFacts(a) {
  if (!a) return {};
  const timed = a.kind === 'audio' || a.kind === 'video';
  // A Lottie or Rive animation (motionFiles.js): its format.
  const motion = motionFormat(a);
  return {
    ...(motion ? { format: motion } : {}),
    ...(timed
      ? {
          format: formatLabel(a.mime_type, a.name),
          duration_seconds:
            a.duration_ms != null ? Math.round(a.duration_ms) / 1000 : null,
        }
      : {}),
    size_bytes: a.size_bytes ?? null,
  };
}
/** "WAV · 1.25 s": a sound's or video's format and length, in words. */
export function factsLine(f) {
  if (!f?.format) return '';
  const len = f.duration_seconds != null ? lengthLabel(f.duration_seconds) : '';
  return [f.format, len].filter(Boolean).join(' · ');
}
/** A line for a node, for answers an agent reads. With `urls` (asset id →
    signed link), a file node's file and an audio node's current sound come
    with their links. */
export function nodeLine(g, lib, n, { at = false, urls = null } = {}) {
  const d = describeNode(g, lib, n, urls || undefined);
  const link = (f) => (urls && f?.url ? ` · ${f.url}` : '');
  // With `at`, where it is: its top left, as x and y take it.
  const tag = `[${d.id}]${at ? ` · at ${Math.round(n.x)}, ${Math.round(n.y)}` : ''}`;
  const feeds = d.outputs.length
    ? ` → ${d.outputs.map((id) => `“${g.byId.get(id)?.name}”`).join(', ')}`
    : '';
  const via = d.via ? ` · by ${d.via}` : '';
  const note = d.note ? `\n    note: ${clip(d.note, 300)}` : '';
  const facts = (f) => (factsLine(f) ? ` (${factsLine(f)})` : '');
  if (d.type === 'prompt')
    return `- Prompt “${d.name}” ${tag}${via}: ${clip(d.text, 160) || '(empty)'}${feeds}${note}`;
  if (d.type === 'document' || d.type === 'skill')
    return `- ${d.calculator ? 'Calculator' : d.table ? 'Table' : d.type === 'skill' ? 'Skill' : 'Document'} “${d.name}” ${tag}${via}${feeds}${note}`;
  if (d.type === 'drive') {
    const one = (f) =>
      `\n    ${f.path} · ${sizeText(f.size_bytes || 0)} · ${f.missing ? 'deleted' : f.in_trash ? 'in the Trash, its link off' : f.url} [${f.asset_id}]`;
    const shown = d.files.slice(0, 60);
    return `- Drive “${d.name}” ${tag}${via} · ${d.files.length ? `${d.files.length} file${d.files.length === 1 ? '' : 's'}, ${sizeText(d.size_bytes)}` : 'empty'} · files kept together, each downloaded from its link (good for a day)${shown.map(one).join('')}${d.files.length > shown.length ? `\n    … and ${d.files.length - shown.length} more` : ''}${note}`;
  }
  if (d.type === 'draw') {
    const kinds = drawingKinds(d.kinds);
    // Wired into a node, it's sent as a picture of its board (drawingFile).
    const sent = d.outputs.length
      ? d.marks
        ? ' · sends a picture of its board (PNG, light on white) as a reference image'
        : ' · sends nothing while it’s empty'
      : '';
    return `- Drawing “${d.name}” ${tag}${via} · a ${Math.round(d.board.width)} × ${Math.round(d.board.height)} board to draw on · ${d.marks ? `${d.marks} mark${d.marks === 1 ? '' : 's'} (${kinds})` : 'empty'}${sent}${feeds}${d.words?.length ? `\n    words on it: ${clip(d.words.map((w) => `“${w}”`).join(', '), 400)}` : ''}${note}`;
  }
  if (d.type === 'movie')
    return `- Video edit “${d.name}” ${tag}${via} · ${d.video?.summary || 'empty'} · ${d.status === 'exporting' ? (d.making ? `exporting now in a Fil tab (last heard from ${d.making})` : 'export queued, not taken up by a Fil tab yet (it renders in the studio where this canvas is open)') : d.file ? `exported: video${facts(d.file)} ${d.file.asset_id}${link(d.file)}` : d.error ? `export failed: ${clip(d.error, 160)}` : 'not exported yet'}${note}`;
  if (d.type === 'clips') {
    const from = g.byId.get(d.video);
    const state =
      d.status === 'done'
        ? `${d.clips} clip${d.clips === 1 ? '' : 's'}, best first${d.best.length ? `: ${d.best.map((t) => `“${clip(t, 60)}”`).join(', ')}` : ''}`
        : d.status === 'failed'
          ? `failed: ${clip(d.error || '', 160)}`
          : d.status === 'new'
            ? 'not asked yet (the person asks for clips in Fil)'
            : 'finding clips';
    const kept = d.kept?.length
      ? ` · ${d.kept.length} kept as video edit${d.kept.length === 1 ? '' : 's'} (${d.kept.join(', ')})`
      : '';
    return `- Clips “${d.name}” ${tag}${via} · 9:16 shorts cut from ${from ? `“${from.name}” [${from.id}]` : 'a video no longer on the canvas'} · ${state}${kept}${note}`;
  }
  if (d.type === 'file')
    return `- File “${d.name}” ${tag}${via} · ${d.file ? `${motionWord(d.file)}${facts(d.file)} ${d.file.asset_id}${link(d.file)}${recWord(n.c, true)}` : n.c.slot ? `empty: a workflow's place for the person's ${n.c.slot.need === 'needed' ? 'needed' : 'optional'} image (${clip(n.c.slot.hint || '', 120)})` : recWord(n.c) || 'missing'}${feeds}${note}`;
  const set = Object.entries(d.settings)
    .filter(([k]) =>
      ['ar', 'res', 'quality', 'n', 'dur', 'format', 'loop', 'sound'].includes(
        k,
      ),
    )
    .map(([k, v]) =>
      k === 'ar' && d.frame
        ? d.frame.join(' × ')
        : k === 'dur'
          ? `${v} s`
          : k === 'loop'
            ? v && 'loop'
            : k === 'sound'
              ? v === 'off' && 'no sound'
              : v,
    )
    .filter(Boolean)
    .join(' · ');
  return [
    `- ${KLABEL[n.kind]} “${d.name}” ${tag}${via} · ${d.model_name} (${d.model})${set ? ` · ${set}` : ''}${d.edit ? ' · edit' : ''} · ${d.status}${d.runs.length ? ` · ${d.runs.length} run${d.runs.length > 1 ? 's' : ''}, ${d.output_count} output${d.output_count === 1 ? '' : 's'}` : ''}${feeds}`,
    d.prompt && `    prompt: ${clip(d.prompt, 200)}`,
    d.picked &&
      `    feeds forward: ${d.picked.kind}${facts(d.picked)} ${d.picked.asset_id}${n.kind === 'audio' ? link(d.picked) : ''}`,
    d.error && `    last error: ${clip(d.error, 200)}`,
    d.note && `    note: ${clip(d.note, 300)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** What a recording node is (src/backend/video/recNode.js): recorded
    (`made`), a screen, camera or voice recording's file; else still to be
    recorded, which only a person can do, in Fil (a camera's here or on
    their phone). */
function recWord(c, made = false) {
  const of = c?.rec?.of;
  if (of !== 'screen' && of !== 'mic' && of !== 'camera') return '';
  const what =
    of === 'screen'
      ? 'screen recording'
      : of === 'camera'
        ? 'camera recording'
        : 'voice recording';
  if (made) return ` · a ${what} made in Fil${voiceWord(c)}`;
  return of === 'screen' && c.rec.edit
    ? `empty: a ${what} recorded but not yet made into a video (the person makes it in Fil)${voiceWord(c)}`
    : `empty: a ${what} still to be recorded (the person records it in Fil)${voiceWord(c)}`;
}
/** A recording's clean voice (src/backend/video/recNode.js, update_node
    clean_voice and clean_now), as its line says it. */
function voiceWord(c) {
  const rec = c.rec;
  const auto = autoOpts(c)
    ? 'clean voice on for new takes'
    : 'clean voice off for new takes';
  if (!cleanFileOf(c)) return ` · ${auto}`;
  if (rec.job) return ` · cleaning its voice now · ${auto}`;
  const using = cleanUsing(c);
  const now =
    using === 'clean'
      ? `its voice cleaned (${cleanedWords(rec.clean.opts)}; the take as it was is ${c.rec.of === 'screen' ? 'kept' : `asset ${rec.raw}`})${rec.clean.back?.length ? `, which took out ${rec.clean.back.map(lostSaid).join(', ')}: ${rec.clean.noBack ? 'left out' : 'played from the take in Fil and in video edits, not in the file itself'}` : ''}`
      : using === 'raw'
        ? `showing the take as it was (its clean voice, asset ${rec.clean.id}, is set aside)`
        : rec.err
          ? `its voice not cleaned: ${clip(rec.err, 160)}`
          : 'its voice not cleaned';
  return ` · ${now} · ${auto}`;
}
