import sharp from 'sharp';
import { take, uuid } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import * as G from './canvasGraph.js';
import {
  SHEET_BYTES,
  SHEET_LONG,
  sheetPath,
} from '../src/backend/videoSheet.js';
import {
  linesOf,
  readPath,
  stamp,
  transcriptText,
} from '../src/backend/videoRead.js';

/* Videos' storyboards (src/backend/videoSheet.js), kept for the canvas
   chat to show Claude (server/chat.js). The studio makes them, since the
   server can't decode video, and sends them here: the 'videoSheet'
   action says which of a canvas's videos have none yet (missing) and keeps
   one sent (save), checked and made again as a plain JPEG, in the library
   at sheetPath. Nothing in the database changes. */

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
// The most videos asked about at once.
const ASK_MAX = 24;

/** The studio's 'videoSheet' action, for people who can edit the canvas:
    missing ({ assets }: which of these videos have no storyboard yet:
    { missing }) and save ({ asset, image }: keep `image`, a base64 JPEG,
    as that video's storyboard: { saved: true }). */
export async function videoSheetRequest(admin, scoped, user, body) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid storyboard request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'missing') {
    const ids = Array.isArray(body.assets)
      ? [...new Set(body.assets)].filter(uuid)
      : [];
    if (
      !ids.length ||
      ids.length > ASK_MAX ||
      ids.length !== body.assets.length
    )
      throw fail('Invalid storyboard request.');
    const videos = take(
      await admin
        .from('assets')
        .select('id')
        .in('id', ids)
        .eq('workspace_id', ws)
        .eq('kind', 'video')
        .eq('archived', false),
    );
    if (!videos.length) return { missing: [] };
    const signed = take(
      await admin.storage.from('library').createSignedUrls(
        videos.map((a) => sheetPath(ws, a.id)),
        60,
      ),
    );
    return {
      missing: videos
        .filter((a, i) => !signed[i]?.signedUrl || signed[i]?.error)
        .map((a) => a.id),
    };
  }
  if (body.op !== 'save' || !uuid(body.asset) || typeof body.image !== 'string')
    throw fail('Invalid storyboard request.');
  // Base64 runs a third longer than what it holds.
  if (body.image.length > Math.ceil((SHEET_BYTES * 4) / 3) + 4)
    throw fail('That storyboard is too large.', 413);
  const asset = take(
    await admin
      .from('assets')
      .select('id,kind,storage_path,archived')
      .eq('id', body.asset)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!asset || asset.archived || asset.kind !== 'video')
    throw fail('That video isn’t in this workspace.', 404);
  const sent = Buffer.from(body.image, 'base64');
  let meta;
  try {
    meta = await sharp(sent).metadata();
  } catch {
    meta = null;
  }
  if (
    meta?.format !== 'jpeg' ||
    !(meta.width > 0) ||
    !(meta.height > 0) ||
    Math.max(meta.width, meta.height) > SHEET_LONG * 2
  )
    throw fail('That storyboard isn’t a picture Fil can keep.');
  // Made again: a plain JPEG at most SHEET_LONG across, without what the
  // file carried besides its picture.
  const jpeg = await sharp(sent)
    .rotate()
    .resize({
      width: SHEET_LONG,
      height: SHEET_LONG,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82 })
    .toBuffer();
  take(
    await admin.storage.from('library').upload(sheetPath(ws, asset.id), jpeg, {
      contentType: 'image/jpeg',
      upsert: true,
    }),
  );
  return { saved: true };
}

/** The storyboards kept for videos `ids` of `ws`, by id, as base64 JPEGs
    (none for a video without one). */
export async function sheetsOf(admin, ws, ids) {
  const out = new Map();
  await Promise.all(
    [...new Set(ids)].filter(uuid).map(async (id) => {
      const { data, error } = await admin.storage
        .from('library')
        .download(sheetPath(ws, id));
      if (error || !data) return;
      out.set(id, Buffer.from(await data.arrayBuffer()).toString('base64'));
    }),
  );
  return out;
}

/* ---------- shown to the chat ---------- */

// The most storyboards a message shows, and a reading's words and shots.
export const SHOWN_MOST = 3;
const SAID_MAX = 4000;
const SHOTS_MOST = 40;
// A message about what's in videos: then the canvas's newest videos are
// shown too, when the message names none.
const ABOUT_VIDEO =
  /\b(videos?|clips?|scenes?|shots?|footage|frames?|camera|cinematic|watch(ed|ing)?|storyboards?|reels?|prompts?|styles?|looks?|motion|timing|seedance|kling|veo|sora)\b/i;
// Messages looked back over for videos the conversation is about.
const RECENT = 6;

/** The videos a message is about, most wanted first: { node, asset }, by
    file. Those it mentions or was sent with; those the last few messages
    named or linked (attachments, [name](node:<id>)); then, when it talks
    about what's in videos, the canvas's other videos, newest first. At
    most twice SHOWN_MOST, as not every one has a storyboard. */
export function videosAbout({
  g,
  lib,
  nodes,
  mentioned = [],
  uploads = [],
  earlier = [],
  text = '',
}) {
  const out = new Map();
  const fileOf = (n) => (n ? G.infoOf(n, lib).file : null);
  const add = (n, a) => {
    if (a?.kind === 'video' && !a.archived && !out.has(a.id))
      out.set(a.id, { node: n || null, asset: a });
  };
  for (const id of mentioned) add(g.byId.get(id), fileOf(g.byId.get(id)));
  for (const a of uploads)
    add(
      nodes.find((n) => n.kind === 'asset' && n.c.assetId === a.id),
      a,
    );
  for (const m of earlier.slice(-RECENT).reverse()) {
    const ids = [
      ...(m.attachments || []).map((a) => a?.node),
      ...[...String(m.text || '').matchAll(/node:([0-9a-f-]{36})/g)].map(
        (x) => x[1],
      ),
    ];
    for (const id of ids) add(g.byId.get(id), fileOf(g.byId.get(id)));
  }
  if (ABOUT_VIDEO.test(text))
    nodes
      .map((n) => ({ n, a: fileOf(n) }))
      .filter((x) => x.a?.kind === 'video')
      .sort((x, y) =>
        String(y.a.created_at || '').localeCompare(
          String(x.a.created_at || ''),
        ),
      )
      .forEach((x) => add(x.n, x.a));
  return [...out.values()].slice(0, SHOWN_MOST * 2);
}

/** Of videos `picks` (videosAbout's), those with a storyboard, at most
    SHOWN_MOST, each with it (`data`, base64) and, for a video read, its
    reading (`reading`). */
export async function storyboardsOf(admin, ws, picks) {
  const got = await sheetsOf(
    admin,
    ws,
    picks.map((p) => p.asset.id),
  );
  const shown = picks
    .filter((p) => got.has(p.asset.id))
    .slice(0, SHOWN_MOST)
    .map((p) => ({ ...p, data: got.get(p.asset.id) }));
  await Promise.all(
    shown.map(async (s) => {
      if (s.node?.c?.read?.status !== 'done') return;
      const { data, error } = await admin.storage
        .from('library')
        .download(readPath(ws, s.asset.id));
      if (error || !data) return;
      try {
        s.reading = JSON.parse(await data.text());
      } catch {
        /* unreadable: its storyboard alone */
      }
    }),
  );
  return shown;
}

/** What Claude is told of storyboards `shown`, the first being image
    `first` of the message (1-based): which video each is, and for one
    read, what's said in it and its shots. */
export function storyboardsText(shown, { num, first }) {
  if (!shown.length) return '';
  const len = (a) => (a.duration_ms > 0 ? stamp(a.duration_ms / 1000) : null);
  return [
    `Storyboards: you can't play a video, so each video this message is about is shown as one picture of frames taken across it, read left to right and then down, each stamped with its time. Work from them (and what a read video says) for what happens, the scenes and their timing, the camera, the subjects, the look and the palette:`,
    ...shown.map((s, i) => {
      const k = s.node && num.get(s.node.id);
      const said = s.reading?.words?.length
        ? transcriptText(linesOf(s.reading.words))
        : '';
      const shots = (s.reading?.look?.shots || [])
        .slice(0, SHOTS_MOST)
        .map(
          (x) =>
            `   ${stamp(x.start)}–${stamp(x.end)} ${String(x.view || '').slice(0, 80)}${x.text ? ` (“${String(x.text).slice(0, 60)}”)` : ''}`,
        );
      return [
        `- Image ${first + i}: ${k ? `#${k} ` : ''}“${s.node?.name || s.asset.name || 'Video'}”${len(s.asset) ? ` · ${len(s.asset)} long` : ''}`,
        said &&
          `  What's said in it, read:\n${said.slice(0, SAID_MAX).replace(/^/gm, '   ')}${said.length > SAID_MAX ? '\n   …' : ''}`,
        shots.length && `  Its shots, read:\n${shots.join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n');
    }),
  ].join('\n');
}

/* ---------- a page run's videos ---------- */

/** A page run's attached videos, which no page model plays, as their
    storyboards: `rows` without its videos, and `boards`, the storyboards
    kept for them in the order attached ({ url, name, secs }, signed for an
    hour; a video without one is left out), and `lengths`, each video's
    seconds by id (a post shows its videos, code.js postMedia). */
export async function pageBoards(admin, ws, rows) {
  const videos = rows.filter((r) => r.kind === 'video');
  if (!videos.length) return { rows, boards: [] };
  const signed = take(
    await admin.storage.from('library').createSignedUrls(
      videos.map((r) => sheetPath(ws, r.id)),
      3600,
    ),
  );
  // How long each runs (a reference's row doesn't say).
  const { data: found } = await admin
    .from('assets')
    .select('id,duration_ms')
    .in(
      'id',
      videos.map((r) => r.id),
    );
  const ms = new Map((found || []).map((a) => [a.id, a.duration_ms]));
  const secs = (id) => (ms.get(id) > 0 ? Math.round(ms.get(id) / 1000) : null);
  const boards = videos.flatMap((r, i) =>
    signed[i]?.signedUrl && !signed[i].error
      ? [
          {
            url: signed[i].signedUrl,
            name: String(r.name || 'Video').slice(0, 80),
            secs: secs(r.id),
          },
        ]
      : [],
  );
  return {
    rows: rows.filter((r) => r.kind !== 'video'),
    boards,
    lengths: new Map(videos.map((r) => [r.id, secs(r.id)])),
  };
}
/** A page run's prepared files (jobs.js prepareRefs) with storyboards
    `boards` after its images, named for the model (`boards`, code.js
    boardsText). */
export const withBoards = (refs, boards) =>
  boards.length
    ? {
        ...refs,
        images: [...(refs.images || []), ...boards.map((b) => b.url)],
        boards: boards.map(({ name, secs }) => ({ name, secs })),
      }
    : refs;

/** The storyboards kept for videos `assets` of `ws`, for an agent reading
    the canvas (MCP get_canvas): `links`, a signed link (an hour) by video
    id, and `shown`, the newest SHOWN_MOST of them as pictures ({ asset,
    data }, base64 JPEGs). */
export async function canvasBoards(admin, ws, assets) {
  const videos = [
    ...new Map(
      assets.filter((a) => a?.kind === 'video').map((a) => [a.id, a]),
    ).values(),
  ];
  if (!videos.length) return { links: new Map(), shown: [] };
  const signed = take(
    await admin.storage.from('library').createSignedUrls(
      videos.map((a) => sheetPath(ws, a.id)),
      3600,
    ),
  );
  const links = new Map(
    videos.flatMap((a, i) =>
      signed[i]?.signedUrl && !signed[i].error
        ? [[a.id, signed[i].signedUrl]]
        : [],
    ),
  );
  const newest = videos
    .filter((a) => links.has(a.id))
    .sort((x, y) =>
      String(y.created_at || '').localeCompare(String(x.created_at || '')),
    )
    .slice(0, SHOWN_MOST);
  const got = await sheetsOf(
    admin,
    ws,
    newest.map((a) => a.id),
  );
  return {
    links,
    shown: newest
      .filter((a) => got.has(a.id))
      .map((a) => ({ asset: a, data: got.get(a.id) })),
  };
}
