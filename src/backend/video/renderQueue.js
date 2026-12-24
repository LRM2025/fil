import { useEffect, useRef, useState } from 'react';
import {
  unpackEdit,
  lengthOf,
  closestRatio,
  clipsFileOf,
  sizeAt,
  partOf,
} from './edit.js';
import {
  STALE,
  VIDEO_FPS,
  mayMake,
  toDownloads,
  wantsRender,
} from './exportAsks.js';
import { capOf, getTrack, putTrack, normTrack } from './captions.js';
import { isStaleBuild } from '../newBuild.js';
import { loudOf } from './loudness.js';
import { lottieFileOf } from '../lottieFile.js';

/* Exports asked for outside the editor (an agent's export_video, the
   chat, the command menu) are kept on the video edit's node as `render`
   ({ res, at, by, format, fps }); a studio with the canvas open makes it in
   the browser, as the editor's Export does (render.js): an MP4 goes on the
   node (`out`), a WebM or a GIF onto the canvas as a file node beside it
   (`made`: { format, asset, node, at }). A tab claims one first (`render.claim`), saving against the
   node's version, so two tabs never make the same one. An agent's can be a
   Lottie (lottie.js), or just a part of the edit (`part`: [start, end], as
   the editor's In to Out): either lands beside it as a file node, so a
   part never takes the place of the edit's own MP4. A claim left
   behind by a tab that closed is taken over after a while, so the tab
   making one renews its claim every minute while it does (a long export
   looked left behind after five minutes, and was made again).

   One asked `to` 'downloads' (an agent's export_video: exportAsks.js) is
   made at the full size asked for and saved into this computer's Downloads,
   as any download of the browser's. Where it went goes on the node
   (`saved`: { at, name, path, bytes, where, size, fps }) for the agent to
   read.

   Once made, before it's saved or handed over, its sound is checked
   (render.js madeHeard): where it's silent under a take or another sound,
   and each clip not heard as the edit has it (Studio Sound where it's on),
   goes on the node (`soundCheck`: { at, checked, silent, hushed, unlike,
   matched }) for export_video and check_node to say, a toast says it here,
   and one into Downloads is named "(sound check failed)": an export can
   come out with takes silent, or with their raw recordings in place of
   their Studio Sound, and nothing else would say so before it's posted. */

// This page, for claims.
export const TAB = Math.random().toString(36).slice(2, 10);
const RENEW = 60 * 1000;
// This browser tab's page before this one, when it was Reloaded: an export
// it was making is gone with it, so it's begun again here at once rather
// than left to sit "queued" until its claim is five minutes old (STALE).
// (A tab duplicated from another has that one's id here too: it's asked
// first, below, whether it's open.)
const PAGE_KEY = 'fil.exportTab';
export let BEFORE = null;
try {
  BEFORE = window.sessionStorage.getItem(PAGE_KEY) || null;
  window.sessionStorage.setItem(PAGE_KEY, TAB);
} catch {
  // (No storage: claims of a page gone wait out STALE.)
}
// Pages of Fil open in this browser answer whether they're `who`, so a page
// that took another's id with its storage (a duplicated tab) doesn't take
// over what that one is making.
const CHANNEL = 'fil:export-tabs';
let ears = null;
function earsOf() {
  if (ears !== null) return ears;
  try {
    ears = new BroadcastChannel(CHANNEL);
    ears.addEventListener(
      'message',
      (e) => e.data?.who === TAB && ears.postMessage({ here: TAB }),
    );
    // (Node's keeps a test running.)
    ears.unref?.();
  } catch {
    ears = false;
  }
  return ears;
}
if (typeof window !== 'undefined') earsOf();
/** Whether page `tab` is open in this browser: it answers within `ms`. */
export function pageOpen(tab, ms = 500) {
  const c = earsOf();
  if (!c || !tab) return Promise.resolve(false);
  return new Promise((done) => {
    const hear = (e) => {
      if (e.data?.here !== tab) return;
      clearTimeout(t);
      c.removeEventListener('message', hear);
      done(true);
    };
    const t = setTimeout(() => {
      c.removeEventListener('message', hear);
      done(false);
    }, ms);
    c.addEventListener('message', hear);
    c.postMessage({ who: tab });
  });
}
// What makes an MP4, loaded once a canvas with a video edit is open: a new
// build of Fil replaces these files, and a tab opened before it can't load
// them any more.
const parts = () =>
  Promise.all([import('./media.js'), import('./render.js')]).then(
    ([m, r]) => (m.mediabunny().catch(() => {}), [m, r]),
  );
// This tab can't load them (Fil was updated since it opened): it makes no
// exports until it's reloaded, leaving them to a tab that can.
let outdated = false;

/** An export asked for by `by` ('studio', 'chat', an agent's name): made
    into `format` ('mp4', 'webm' or 'gif'), `res` on its short side (1080
    to start; a GIF's 480), `fps` a GIF's frames a second. */
export const renderAsk = (format = 'mp4', by = 'studio', res, fps) => ({
  res: res ?? (format === 'gif' ? 480 : 1080),
  at: new Date().toISOString(),
  by,
  ...(format && format !== 'mp4' ? { format } : {}),
  ...(format === 'gif' && fps ? { fps } : {}),
});
/** What a toast says when `format` of video edit `name` is asked for. */
export const exportSaid = (name, format = 'mp4') =>
  format === 'mp4'
    ? `Exporting “${name}”: it’s made here, and the MP4 lands on its node.`
    : `Exporting “${name}” as a ${format === 'gif' ? 'GIF' : 'WebM'}: it’s made here, and lands on the canvas beside it.`;

/** Saves `blob` (export file `file`'s, when it was written to one) as
    `name` into this computer's Downloads. Resolves to { where, name, path,
    bytes, handed }, `handed` when the download keeps the file
    (downloadFile lets it go later). */
async function intoDownloads(file, blob, name, downloadFile) {
  if (file)
    return {
      where: 'browser',
      name,
      path: null,
      bytes: await downloadFile(file, name),
      handed: true,
    };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10 * 60 * 1000);
  return {
    where: 'browser',
    name,
    path: null,
    bytes: blob.size,
    handed: false,
  };
}

/** While an export is made, its claim renewed every `every` ms: `read()`
    gives the node's `render` as it is now, `save(render)` keeps it. Only
    while it's still this tab's (one cancelled, or done, isn't put back).
    Returns `stop()`, resolving once no renewal is on its way. */
export function keepClaim({ read, save, every = RENEW }) {
  let going = Promise.resolve();
  const t = setInterval(() => {
    const r = read();
    if (!r || r.error || r.claim?.tab !== TAB) return;
    going = Promise.resolve()
      .then(() =>
        save({ ...r, claim: { tab: TAB, at: new Date().toISOString() } }),
      )
      .catch(() => {});
  }, every);
  return async () => {
    clearInterval(t);
    await going;
  };
}

/** Saves `patch` (the MP4 made, or why it failed) on the node whose export
    asked at `asked.at` was made: `read()` gives the node's `render` now,
    `save(patch, expected)` saves against its version (`version()`). An
    export asked for again while it was made (an agent changed the edit and
    asked once more) keeps its request, to be made next: the old MP4 goes
    on the node, but the request isn't let go of. A save that lost to a
    change elsewhere is tried again. Resolves to whether it was saved. */
export async function settle({
  read,
  version,
  save,
  patch,
  asked,
  tries = 4,
  pause = 700,
}) {
  for (let i = 0; i < tries; i++) {
    const now = read();
    const again = !!now && now.at !== asked.at;
    const { render, ...rest } = patch;
    const p = again ? rest : patch;
    if (again && !Object.keys(p).length) return true;
    if (await save(p, version())) return true;
    await new Promise((ok) => setTimeout(ok, pause));
  }
  return false;
}

/** Runs the canvas's export queue: `movies` (video edit nodes), `editable`,
    `version(id)` (its row's), `save`, `url(assetId)`, `link(assetId)` (a
    link signed now to a file this tab doesn't list: freshLink.js), `track(id, file)`
    (its captions' words), `clips(id, file)` (a long edit's clips),
    `upload(file)` → an asset, `land(id, asset)` (a WebM's or a GIF's file
    node beside video edit `id`, its id), `fileMax` (the largest file kept)
    and `me` (whose exports into Downloads these are). The MP4 is written to
    a file of the browser's own as it's made, and uploaded from there
    (render.js). Returns each node's progress in this tab (id → { pct,
    what }). */
export function useRenderQueue({
  movies,
  editable,
  version,
  save,
  url,
  asset,
  link,
  track,
  clips,
  upload,
  land,
  fileMax,
  toast,
  me = null,
}) {
  const [progress, setProgress] = useState({});
  // A claim that lost to a change elsewhere is tried again a moment later.
  const [retry, setRetry] = useState(0);
  const busy = useRef(false);
  const live = useRef({
    movies,
    version,
    save,
    url,
    asset,
    link,
    track,
    clips,
    upload,
    land,
    fileMax,
    toast,
  });
  live.current = {
    movies,
    version,
    save,
    url,
    asset,
    link,
    track,
    clips,
    upload,
    land,
    fileMax,
    toast,
  };
  // The page this tab had before a Reload, whose claims are let go of
  // (BEFORE), until it's found to be open still.
  const [left, setLeft] = useState(BEFORE);
  const next =
    editable && !outdated
      ? movies.find(
          (n) => wantsRender(n.c, Date.now(), left) && mayMake(n.c.render, me),
        )
      : null;
  // Loaded ahead, a while after the canvas opens.
  const has = editable && movies.length > 0;
  useEffect(() => {
    if (!has) return;
    const id = setTimeout(() => parts().catch(() => {}), 4000);
    return () => clearTimeout(id);
  }, [has]);
  useEffect(() => {
    if (!next || busy.current) return;
    busy.current = true;
    const { id } = next;
    const asked = next.c.render;
    (async () => {
      const L = live.current;
      // Claimed by this tab's page before a Reload, whose claim is fresh: taken
      // over once that page doesn't answer (a duplicated tab's original does).
      const fresh =
        asked.claim && Date.now() - Date.parse(asked.claim.at) <= STALE;
      if (fresh && asked.claim.tab === left && (await pageOpen(left))) {
        busy.current = false;
        setLeft(null);
        return;
      }
      const claim = await L.save(
        id,
        {
          render: {
            ...asked,
            claim: { tab: TAB, at: new Date().toISOString() },
          },
        },
        { expected: L.version(id), quiet: true },
      );
      if (!claim) {
        setTimeout(() => setRetry((n) => n + 1), 3000);
        busy.current = false;
        return;
      }
      setProgress((p) => ({ ...p, [id]: { pct: 0, what: 'Starting' } }));
      let store = null,
        file = null;
      // Kept this tab's while it's made.
      const read = () => live.current.movies.find((n) => n.id === id)?.c.render;
      // (Against the node's version: a new request that came meanwhile
      // isn't saved over.)
      const unclaim = keepClaim({
        read: () => (read()?.at === asked.at ? read() : null),
        save: (render) =>
          live.current.save(
            id,
            { render },
            { expected: live.current.version(id), quiet: true },
          ),
      });
      const done = (patch) =>
        settle({
          read,
          version: () => live.current.version(id),
          save: (p, expected) =>
            live.current.save(id, p, { expected, quiet: true }),
          patch,
          asked,
        });
      try {
        const [
          { MediaStore },
          {
            renderEdit,
            fitFor,
            tempFile,
            formatOf,
            downloadFile,
            madeHeard,
            troubleSaid,
          },
        ] = await parts();
        // What it's made into (an MP4, else a WebM or a GIF), and its file's
        // kind.
        const format = ['webm', 'gif', 'lottie'].includes(asked.format)
          ? asked.format
          : 'mp4';
        const [, label, mime, ext] = formatOf(format);
        const gif = format === 'gif',
          lottie = format === 'lottie';
        // Just start to end of it, when asked (beside it, as a file node).
        const part =
          Array.isArray(asked.part) &&
          asked.part.length === 2 &&
          asked.part[1] > asked.part[0]
            ? asked.part
            : null;
        // Into the asker's Downloads, at its full size (an MP4 or a WebM).
        const down = toDownloads(asked) && !gif;
        // (A file this tab doesn't list, made after it opened, by a link
        // signed for it then: freshLink.js.)
        store = new MediaStore({
          url: (a) => live.current.url(a),
          asset: (a) => live.current.asset?.(a),
          link: (a) => live.current.link?.(a) ?? null,
        });
        // A long edit's clips, from their own file.
        const inFile = clipsFileOf(next.c.timeline);
        let edit = inFile
          ? unpackEdit(next.c.timeline, await L.clips(id, inFile))
          : unpackEdit(next.c.timeline);
        if (!edit || !(lengthOf(edit) > 0))
          throw new Error('This video edit is empty.');
        // A new edit takes its first scene's shape.
        if (edit.auto) edit = await withShape(edit, store);
        const whole = edit;
        if (part) {
          edit = partOf(edit, part[0], Math.min(part[1], lengthOf(edit)));
          if (!(lengthOf(edit) > 0))
            throw new Error('Nothing plays from its start to its end.');
        }
        // Captions shown in it, with their words.
        const cap = capOf(edit);
        if (cap?.on && cap.file && !getTrack(cap.file)) {
          const words = await L.track?.(id, cap.file);
          if (!words) throw new Error('Its captions couldn’t be read.');
          putTrack(cap.file, normTrack(words));
        }
        // Its frames a second: a GIF's as asked; an MP4's or a WebM's the
        // edit's own, unless asked for another.
        const rate = gif
          ? [10, 15, 24].find((v) => v === asked.fps) || 15
          : VIDEO_FPS.includes(asked.fps)
            ? asked.fps
            : null;
        const fps = rate || edit.fps || 30;
        // (A GIF can't be held to a size: it's as small as it's asked. One into
        // Downloads isn't held to the largest kept: it's not kept here.)
        const fit =
          gif || down
            ? { short: asked.res || (gif ? 480 : 1080) }
            : L.fileMax
              ? fitFor(
                  edit.ratio,
                  lengthOf(edit),
                  fps,
                  L.fileMax,
                  asked.res || 1080,
                )
              : { short: asked.res || 1080 };
        file = await tempFile(ext);
        const blob = lottie
          ? await (
              await import('./lottie.js')
            ).renderLottie(edit, {
              store,
              name: next.name || 'Video edit',
              // (How sharp its pictures are, when asked: lottie.js seqShort.)
              short: asked.res,
              file,
              onProgress: (pct, what) =>
                setProgress((p) =>
                  p[id] && p[id].what === what && pct - p[id].pct < 0.02
                    ? p
                    : { ...p, [id]: { pct, what } },
                ),
            })
          : await renderEdit(edit, {
              store,
              short: fit.short,
              bitrate: fit.bitrate,
              audio: fit.audio,
              // As loud as the edit's target (loudness.js).
              loud: loudOf(edit),
              // Held to the largest file: its index at the end, no room kept. Into
              // Downloads, at the start, as the editor's Download keeps it.
              file,
              front: down,
              format,
              fps: rate,
              // A step a fiftieth at most, so the canvas isn't drawn every frame.
              onProgress: (pct, what) =>
                setProgress((p) =>
                  p[id] && p[id].what === what && pct - p[id].pct < 0.02
                    ? p
                    : { ...p, [id]: { pct, what } },
                ),
            });
        if (!down && L.fileMax && blob.size > L.fileMax)
          throw new Error(
            gif
              ? 'It came out bigger than a file can be. Export a smaller or shorter GIF.'
              : lottie
                ? 'It came out bigger than a file can be: export a shorter part as a Lottie.'
                : 'It came out bigger than a file can be. Export it from the editor at a lower resolution.',
          );
        // Its sound checked before it's saved or handed over (render.js
        // madeHeard: silent under a take or another sound, a clip not heard
        // as the edit has it), and kept on the node for agents.
        let soundCheck = null,
          trouble = '';
        if (!gif && !lottie && madeHeard) {
          setProgress((p) => ({
            ...p,
            [id]: { pct: 1, what: 'Checking its sound' },
          }));
          const h = await madeHeard(edit, store, blob);
          trouble = troubleSaid(h, 3);
          soundCheck = {
            at: asked.at,
            checked: h.checked,
            silent: h.silent.slice(0, 80),
            hushed: (h.hushed || []).slice(0, 40),
            unlike: (h.unlike || [])
              .slice(0, 40)
              .map(({ clip, name, studio, from, to, verdict, match, n }) => ({
                clip,
                name,
                studio,
                from,
                to,
                verdict,
                match,
                n,
              })),
            matched: h.matched || 0,
          };
          if (trouble)
            live.current.toast?.(
              `“${next.name}” failed its sound check: ${trouble.charAt(0).toLowerCase() + trouble.slice(1)}. Don’t post it.`,
              { bad: true },
            );
        }
        const checked = soundCheck ? { soundCheck } : {};
        // (A part's seconds in its name: a file's name can't have a colon.)
        const secs = (t) => `${Math.round(t * 10) / 10}`;
        // One that failed its sound check says so in its name, so it isn't
        // posted from Downloads by mistake.
        const name = `${(next.name || 'Video edit').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 70)}${part ? ` (${secs(part[0])}–${secs(Math.min(part[1], lengthOf(whole)))} s)` : ''}${trouble && down ? ' (sound check failed)' : ''}.${ext}`;
        if (down) {
          setProgress((p) => ({
            ...p,
            [id]: { pct: 1, what: 'Saving into Downloads' },
          }));
          const s = await intoDownloads(file, blob, name, downloadFile);
          // A browser's download reads the file a while yet: it lets it go.
          if (s.handed) file = null;
          await unclaim();
          const { w, h } = sizeAt(edit.ratio, fit.short);
          const { handed, ...where } = s;
          await done({
            render: null,
            saved: { at: asked.at, ...where, size: `${w} × ${h}`, fps },
            ...checked,
          });
          if (!trouble) live.current.toast?.(`“${next.name}” was downloaded.`);
          return;
        }
        // A Lottie typed as one and kept as it is, as one dropped on the
        // canvas is (lottieFile.js), and handed to its node to play at once.
        const lf = lottie
          ? await lottieFileOf(new File([blob], name, { type: mime }))
          : null;
        if (lottie && !lf) throw new Error('The Lottie came out unreadable.');
        const asset = lf
          ? await live.current.upload(lf.file, { raw: true })
          : await live.current.upload(new File([blob], name, { type: mime }));
        if (lf && asset)
          (await import('../LottieView.jsx')).keepLottie(asset.id, lf.parsed);
        if (!asset) throw new Error(`The ${label} couldn’t be saved.`);
        // Renewed through the upload; none after this, as the node's
        // render is let go.
        await unclaim();
        // A new edit's shape, as its first scene's file has it.
        const { auto, ...kept } = next.c.timeline || {};
        const shape = auto ? { timeline: { ...kept, ratio: edit.ratio } } : {};
        if (format === 'mp4' && !part)
          await done({ out: asset.id, render: null, ...shape, ...checked });
        else {
          // A WebM, a GIF, a Lottie or a part: on the canvas beside the edit
          // (its MP4 stays).
          const node = live.current.land?.(id, asset) || null;
          await done({
            render: null,
            made: { format, asset: asset.id, node, at: asked.at },
            ...shape,
            ...checked,
          });
        }
      } catch (e) {
        await unclaim();
        if (isStaleBuild(e)) {
          // Fil was updated since this tab opened: the export's handed back
          // for a tab on the new build, this one once it's reloaded.
          outdated = true;
          await done({ render: asked });
          live.current.toast?.(
            `Fil was updated. Reload to export “${next.name}”.`,
            {
              action: { label: 'Reload', run: () => window.location.reload() },
            },
          );
          return;
        }
        live.current.toast?.(
          `“${next.name}” couldn’t be exported: ${e.message}`,
          { bad: true },
        );
        await done({
          render: { ...asked, error: e.message || 'It couldn’t be made.' },
        });
      } finally {
        file?.drop();
        store?.dispose();
        setProgress((p) => {
          const { [id]: _, ...rest } = p;
          return rest;
        });
        busy.current = false;
        // The next one starts now: `next` was already pointing at it, so
        // nothing else would run this again.
        setRetry((n) => n + 1);
      }
    })().catch(() => {
      busy.current = false;
    });
  }, [next?.id, next?.c.render?.at, retry]);
  return progress;
}

// Edit `edit` in its first scene's shape, read from its file.
async function withShape(edit, store) {
  const first = edit.clips
    .filter((c) => c.kind === 'video' || c.kind === 'image')
    .sort((a, b) => a.at - b.at)[0];
  if (!first) return { ...edit, auto: undefined };
  try {
    const blob = await store.blob(first.asset);
    let w = 0,
      h = 0;
    if (first.kind === 'image') {
      const b = await createImageBitmap(blob);
      [w, h] = [b.width, b.height];
      b.close();
    } else {
      const { mediabunny } = await import('./media.js');
      const mb = await mediabunny();
      const input = new mb.Input({
        source: new mb.BlobSource(blob),
        formats: mb.ALL_FORMATS,
      });
      const t = await input.getPrimaryVideoTrack();
      if (t) [w, h] = [await t.getDisplayWidth(), await t.getDisplayHeight()];
      input.dispose?.();
    }
    return {
      ...edit,
      ratio: w && h ? closestRatio(w, h) : edit.ratio,
      auto: undefined,
    };
  } catch {
    return { ...edit, auto: undefined };
  }
}
