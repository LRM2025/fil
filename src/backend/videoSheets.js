import { useEffect, useRef } from 'react';
import { api } from './supabase.js';
import { SHEET_AUTO_S, SHEET_BYTES, makeSheet } from './videoSheet.js';

/* The storyboards of a canvas's videos (videoSheet.js), made in this tab:
   Claude can't play a video, so it sees these instead, in the canvas chat
   (server/chat.js), in a page run a video is attached to (server/code.js)
   and through Fil's MCP server (get_canvas). While the canvas is open, its
   videos without one get theirs, one at a time; a message or a page run about a
   video waits a little for its own before it goes. Each is made once, kept by
   the server (server/videoSheet.js), and this visit remembers which are
   done. */

// The most videos looked at in one pass, and the largest made unasked.
const PASS_MOST = 12;
const AUTO_BYTES = 400 * 1024 * 1024;
// Videos whose storyboard is kept (or can't be made) this visit, and those
// being made.
const done = new Set();
const making = new Map();

/** The video a node shows, by its info (WorkspaceCanvas's `info.get(id)`):
    a file node's file, a run's picked output, a video edit's MP4. */
export const videoOf = (i) => {
  const a = i?.asset || i?.picked || i?.out || i?.upload;
  return a?.kind === 'video' && a.url && !a.archived ? a : null;
};

/** Whether video `a` gets its storyboard without a message naming it. */
const auto = (a) =>
  (a.duration_ms == null || a.duration_ms <= SHEET_AUTO_S * 1000) &&
  (a.size_bytes == null || a.size_bytes <= AUTO_BYTES);

async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Video `a`'s storyboard, made and kept (once at a time). Resolves to
    whether it's kept. */
function make(where, a) {
  if (done.has(a.id)) return Promise.resolve(true);
  if (!making.has(a.id))
    making.set(
      a.id,
      (async () => {
        try {
          const sheet = await makeSheet(a.url, (a.duration_ms || 0) / 1000);
          if (sheet.blob.size > SHEET_BYTES) return false;
          await api('videoSheet', {
            op: 'save',
            ...where,
            asset: a.id,
            image: await base64(sheet.blob),
          });
          return true;
        } catch {
          // Not again this visit: a file the browser can't play stays so.
          return false;
        } finally {
          done.add(a.id);
          making.delete(a.id);
        }
      })(),
    );
  return making.get(a.id);
}

/** Of videos `list`, those still without a storyboard (the server says
    which); the rest are marked done. */
async function missingOf(where, list) {
  const ask = list.filter((a) => !done.has(a.id) && !making.has(a.id));
  if (!ask.length) return [];
  const { missing = [] } = await api('videoSheet', {
    op: 'missing',
    ...where,
    assets: ask.map((a) => a.id),
  });
  const need = new Set(missing);
  for (const a of ask) if (!need.has(a.id)) done.add(a.id);
  return ask.filter((a) => need.has(a.id));
}

/** Storyboards for canvas `canvasId`'s `videos` (files from videoOf),
    while `on`. Returns ready(list, ms): readySheets for this canvas. */
export function useVideoSheets({ workspaceId, canvasId, videos, on }) {
  const where = useRef();
  where.current = { workspaceId, canvasId };
  const list = useRef(videos);
  list.current = videos;
  const key = videos.map((a) => a.id).join(',');
  useEffect(() => {
    if (!on || !key) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const todo = list.current
        .filter((a) => auto(a) && !done.has(a.id))
        .slice(0, PASS_MOST);
      if (!todo.length) return;
      let need;
      try {
        need = await missingOf(where.current, todo);
      } catch {
        return;
      }
      for (const a of need) {
        if (stop) return;
        await make(where.current, a);
      }
    }, 1500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [on, key]);
  const ready = useRef((wanted, ms) => readySheets(where.current, wanted, ms));
  return ready.current;
}

/** Waits, at most `ms`, for the storyboards of videos `wanted` (files
    from videoOf) of canvas `where` ({ workspaceId, canvasId }), making
    those not made yet: before a message about them, or a page run they're
    attached to (server/videoSheet.js pageBoards). */
export async function readySheets(where, wanted, ms = 12000) {
  const files = [
    ...new Map(
      wanted.filter((a) => a?.kind === 'video' && a.url).map((a) => [a.id, a]),
    ).values(),
  ];
  if (!files.length) return;
  const work = (async () => {
    const need = await missingOf(where, files).catch(() => []);
    await Promise.all(
      [...need, ...files.filter((a) => making.has(a.id))].map((a) =>
        make(where, a),
      ),
    );
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, ms))]);
}
