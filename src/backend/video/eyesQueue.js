import { useEffect, useRef, useState } from 'react';
import { TAB } from './renderQueue.js';
import { eyesWaiting, fixQueued } from './cameraFixes.js';
import { isStaleBuild } from '../newBuild.js';

/* The last step of an agent's fix_cameras (server/cameraFix.js): NVIDIA's
   video is made in the cloud, but the take's own irises only go back in a
   browser (realEyes.js), so the batch keeps how many wait on the node
   (`camFix.back`) and a studio with the canvas open, editor or no editor,
   finishes them, one at a time. The server says which takes wait and claims
   them for this tab, so two tabs never finish the same one; a tab that closes
   lets go after a while. The video made goes in its take's clips there, and any
   editor open on it takes that in as a change from elsewhere. */

// How often a tab at it renews its claim.
const RENEW = 60 * 1000;
// A tab that can't load it (Fil was updated since it opened) leaves it to
// one that can.
let outdated = false;

/** Whether node content `c` has takes waiting that no one's finishing. */
export const wantsEyesBack = (c, now = Date.now()) => eyesWaiting(c, TAB, now);

/** Runs the canvas's queue: `movies` (video edit nodes), `editable`, `eyes`
    (the canvas's eye contact: EyeContactSection.jsx's, null where it isn't
    open), `toast`. Whether it's at work or has work to take up. */
export function useEyesQueue({ movies, editable, eyes, toast }) {
  const [retry, setRetry] = useState(0);
  const going = useRef(false);
  const [working, setWorking] = useState(false);
  const live = useRef({ eyes, toast });
  live.current = { eyes, toast };
  const next =
    editable && eyes && !outdated
      ? movies.find((n) => wantsEyesBack(n.c))
      : null;
  // Looked at again now and then while takes wait: a tab that closed lets go
  // of them with no word to this one.
  const waits = editable && eyes && movies.some((n) => fixQueued(n.c?.camFix));
  useEffect(() => {
    if (!waits) return;
    const t = setInterval(() => setRetry((n) => n + 1), RENEW);
    return () => clearInterval(t);
  }, [waits]);
  useEffect(() => {
    if (!next || going.current) return;
    going.current = true;
    setWorking(true);
    const { id } = next;
    let renew = 0;
    (async () => {
      const ask = (op, body) =>
        live.current.eyes.run(op, { nodeId: id, tab: TAB, ...body });
      const { eyesOver, fixEyes } = await import('./EyeContactSection.jsx');
      let made = 0;
      const tried = new Set();
      for (;;) {
        const { takes, claimed } = await ask('waiting');
        const left = takes.filter((t) => !tried.has(t.job));
        if (!claimed || !left.length) break;
        renew ||= setInterval(() => ask('waiting').catch(() => {}), RENEW);
        for (const t of left) {
          tried.add(t.job);
          let put = false;
          let why = '';
          // Free, and never started anew: a take that isn't made any more
          // comes back to whoever fixes it.
          await fixEyes(
            { id: t.from, name: t.name },
            { ...live.current.eyes, done: (a) => live.current.eyes.asset(a) },
            {
              promised: 0,
              onShow: () => (put = true),
              onFail: (w) => (why = w),
            },
          ).catch(
            (e) => (why = e?.message || 'Eye contact couldn’t be finished.'),
          );
          await eyesOver(t.from);
          if (put) {
            await ask('land', { job: t.job });
            made++;
          } else
            await ask('land', {
              job: t.job,
              why: why || 'The eye contact video couldn’t be finished.',
            });
        }
      }
      if (made)
        live.current.toast?.(
          `Your own eyes went back in ${made === 1 ? 'a take' : `${made} takes`} of “${next.name}”, as an agent asked.`,
          { quiet: true },
        );
    })()
      .catch((e) => {
        if (isStaleBuild(e)) outdated = true;
        else console.warn('Eye contact’s last step', e?.message);
        setTimeout(() => setRetry((n) => n + 1), 15000);
      })
      .finally(() => {
        clearInterval(renew);
        going.current = false;
        setWorking(false);
      });
  }, [next?.id, next?.c.camFix?.back, next?.c.camFix?.id, retry]);
  return working || !!next;
}
