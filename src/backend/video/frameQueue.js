import { useEffect, useRef, useState } from 'react';
import { clipsFileOf, unpackEdit } from './edit.js';
import { capOf, getTrack, normTrack, putTrack } from './captions.js';
import { TAB, keepClaim, settle } from './renderQueue.js';
import { frameWord, wantsFrames } from './frames.js';
import { frameCanvas } from '../makeFrom.js';
import { fileOf } from '../ImageTools.jsx';
import { isStaleBuild } from '../newBuild.js';

/* Frames an agent asked for (save_frame; frames.js says how they're kept),
   made in a studio with the canvas open, one node's at a time: a tab claims
   the ask, as it does an export (renderQueue.js), makes each frame (a file's
   at its own size, a video edit's as its export draws it), keeps it within the
   largest file kept and lands it as a file node beside the video. */

/** Runs the canvas's frames: `nodes` (with an ask), `editable`, `version(id)`,
    `save`, `url` and `asset` (a file by id), `track` and `clips` (a long edit's
    captions and clips), `upload(file)` → an asset, `land(id, asset)` → the
    file node's id, `fileMax`. */
export function useFrameQueue({
  nodes,
  editable,
  version,
  save,
  url,
  asset,
  track,
  clips,
  upload,
  land,
  fileMax,
  toast,
}) {
  const [retry, setRetry] = useState(0);
  const busy = useRef(false);
  const live = useRef(null);
  live.current = {
    nodes,
    version,
    save,
    url,
    asset,
    track,
    clips,
    upload,
    land,
    fileMax,
    toast,
  };
  const next = editable ? nodes.find((n) => wantsFrames(n.c)) : null;
  useEffect(() => {
    if (!next || busy.current) return;
    busy.current = true;
    const { id } = next;
    const asked = next.c.render;
    let claimed = false;
    (async () => {
      const L = live.current;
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
        return;
      }
      claimed = true;
      const read = () => live.current.nodes.find((n) => n.id === id)?.c.render;
      const unclaim = keepClaim({
        read: () => (read()?.at === asked.at ? read() : null),
        save: (render) =>
          live.current.save(
            id,
            { render },
            { expected: live.current.version(id), quiet: true },
          ),
      });
      const done = (render) =>
        settle({
          read,
          version: () => live.current.version(id),
          save: (p, expected) =>
            live.current.save(id, p, { expected, quiet: true }),
          patch: { render },
          asked,
        });
      let store = null;
      try {
        // A video edit's frame is drawn from its files; a file's, from itself.
        let edit = null,
          file = null,
          draw = null;
        if (asked.asset) {
          file = L.asset(asked.asset);
          if (!file?.url) throw new Error('That video isn’t here any more.');
        } else {
          const [{ MediaStore }, { editFrame }] = await Promise.all([
            import('./media.js'),
            import('./render.js'),
          ]);
          store = new MediaStore({
            url: (a) => live.current.url(a),
            asset: (a) => live.current.asset?.(a),
          });
          const inFile = clipsFileOf(next.c.timeline);
          edit = inFile
            ? unpackEdit(next.c.timeline, await L.clips(id, inFile))
            : unpackEdit(next.c.timeline);
          if (!edit) throw new Error('This video edit is empty.');
          const cap = capOf(edit);
          if (cap?.on && cap.file && !getTrack(cap.file)) {
            const words = await L.track?.(id, cap.file);
            if (!words) throw new Error('Its captions couldn’t be read.');
            putTrack(cap.file, normTrack(words));
          }
          draw = (t) => editFrame(edit, t, { store });
        }
        const named = {
          name: asked.name || next.name || file?.name || 'Video',
        };
        const made = [];
        for (const t of asked.frames) {
          const canvas = await (file ? frameCanvas(file, t) : draw(t));
          const a = await live.current.upload(
            await fileOf(
              canvas,
              named,
              `frame ${frameWord(t)}`,
              live.current.fileMax,
            ),
          );
          if (!a) throw new Error('The picture couldn’t be saved.');
          made.push({
            t,
            asset: a.id,
            node:
              live.current.land(id, a, canvas.height / canvas.width) || null,
          });
        }
        await unclaim();
        const { claim: _, ...rest } = asked;
        await done({ ...rest, made });
      } catch (e) {
        await unclaim();
        if (isStaleBuild(e)) {
          // Fil was updated since this tab opened: left for one on the new build.
          await done(asked);
          live.current.toast?.(
            `Fil was updated. Reload to save the frames of “${next.name}”.`,
            {
              action: { label: 'Reload', run: () => window.location.reload() },
            },
          );
          return;
        }
        await done({ ...asked, error: e?.message || 'It couldn’t be made.' });
      } finally {
        store?.dispose();
      }
    })()
      .catch(() => {})
      .finally(() => {
        busy.current = false;
        // The next one starts now: `next` was already pointing at it, so
        // nothing else would run this again.
        if (claimed) setRetry((n) => n + 1);
      });
  }, [next?.id, next?.c.render?.at, retry]);
}
