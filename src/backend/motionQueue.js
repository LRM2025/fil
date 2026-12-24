import { useEffect, useRef, useState } from 'react';
import { TAB, keepClaim } from './video/renderQueue.js';

/* Videos of a Lottie, a Rive file or a page asked for outside the full
   view (an agent's export_video, the canvas chat) are kept on the node as
   `motionAsk` ({ kind, file, at, by, ...motionVideo.js motionAsk's
   options }); a studio with the canvas open makes it in the browser, as
   Export video does (motionExport.js), lands it beside the node as a file
   node and says so on it (`motionMade`: { at, asset, node }). A tab
   claims one first, against the node's version, so two never make the
   same one; a claim left by a tab that closed is taken over after a while
   (the claim is renewed while it's made, as the video editor's exports'
   are: video/renderQueue.js). */

const STALE = 5 * 60 * 1000;
/** Whether node content `c` asks for a video no one is making. */
export const wantsMotion = (c, now = Date.now()) =>
  !!c?.motionAsk &&
  !c.motionAsk.error &&
  (!c.motionAsk.claim || now - Date.parse(c.motionAsk.claim.at) > STALE);

/** Runs the canvas's video asks: `nodes` (those with one), `editable`,
    `version(id)`, `save`, `asset(id)` (a library file), `upload(file)` →
    an asset, `land(id, asset, ratio)` (a file node beside node `id`, its
    id), `fileMax`, `toast`. Returns each node's progress in this tab. */
export function useMotionQueue({
  nodes,
  editable,
  version,
  save,
  asset,
  upload,
  land,
  fileMax,
  toast,
}) {
  const [progress, setProgress] = useState({});
  const [retry, setRetry] = useState(0);
  const busy = useRef(false);
  const live = useRef(null);
  live.current = { nodes, version, save, asset, upload, land, fileMax, toast };
  const next = editable ? nodes.find((n) => wantsMotion(n.c)) : null;
  useEffect(() => {
    if (!next || busy.current) return;
    busy.current = true;
    const { id } = next;
    const asked = next.c.motionAsk;
    (async () => {
      const L = live.current;
      const claimed = await L.save(
        id,
        {
          motionAsk: {
            ...asked,
            claim: { tab: TAB, at: new Date().toISOString() },
          },
        },
        { expected: L.version(id), quiet: true },
      );
      if (!claimed) {
        setTimeout(() => setRetry((n) => n + 1), 3000);
        busy.current = false;
        return;
      }
      const read = () =>
        live.current.nodes.find((n) => n.id === id)?.c.motionAsk;
      const unclaim = keepClaim({
        read: () => (read()?.at === asked.at ? read() : null),
        save: (motionAsk) =>
          live.current.save(
            id,
            { motionAsk },
            { expected: live.current.version(id), quiet: true },
          ),
      });
      const done = (patch) => live.current.save(id, patch, { quiet: true });
      setProgress((p) => ({ ...p, [id]: { pct: 0 } }));
      try {
        const file = live.current.asset(asked.file);
        if (!file) throw new Error('Its file isn’t in the library any more.');
        const X = await import('./motionExport.js');
        const made = await X.exportAsked(file, asked.kind, asked, {
          // (A background picture or video of the person's, and a page's
          // tour's other pages, from the library.)
          fileOf: (fid) => live.current.asset(fid),
          onProgress: (pct) =>
            setProgress((p) =>
              p[id] && pct - p[id].pct < 0.02 ? p : { ...p, [id]: { pct } },
            ),
        });
        if (live.current.fileMax && made.blob.size > live.current.fileMax)
          throw new Error(
            'It came out bigger than a file can be: ask for a lower resolution or a shorter video.',
          );
        const a = await live.current.upload(
          new File([made.blob], made.name, { type: made.blob.type }),
        );
        if (!a) throw new Error('The video couldn’t be saved.');
        await unclaim();
        const node = live.current.land?.(id, a, made.ratio) || null;
        await done({
          motionAsk: null,
          motionMade: { at: asked.at, asset: a.id, node },
        });
        live.current.toast?.(
          `Made “${next.name}” into a video, beside it on the canvas.`,
          { quiet: true },
        );
      } catch (e) {
        await unclaim();
        live.current.toast?.(
          `“${next.name}” couldn’t be made into a video: ${e.message}`,
          { bad: true },
        );
        await done({
          motionAsk: {
            ...asked,
            claim: null,
            error: e.message || 'It couldn’t be made.',
          },
        });
      } finally {
        setProgress((p) => {
          const { [id]: _, ...rest } = p;
          return rest;
        });
        busy.current = false;
        setRetry((n) => n + 1);
      }
    })().catch(() => {
      busy.current = false;
    });
  }, [next?.id, next?.c.motionAsk?.at, retry]);
  return progress;
}
