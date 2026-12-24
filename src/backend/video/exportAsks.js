/* Exports asked for outside the editor, as a video edit's node keeps them
   (`render`: renderQueue.js), read with no React.

   Most land on the canvas, fitted to the largest file kept. One asked `to`
   'downloads' (an agent's export_video) is made at the full size asked for
   and saved into the Downloads folder of whoever asked (`uid`). */

// A claim not renewed for this long is a tab that closed.
export const STALE = 5 * 60 * 1000;
// An MP4's or a WebM's frames a second, when asked for (the edit's own else).
export const VIDEO_FPS = [24, 25, 30, 60];

/** Whether node content `c` asks for an export no one is making. `left`: a
    tab known to have gone whose claim is let go of at once (this browser
    tab's page before a Reload: renderQueue.js), not after STALE. */
export const wantsRender = (c, now = Date.now(), left = null) =>
  !!c?.render &&
  !c.render.frames &&
  !c.render.error &&
  (!c.render.claim ||
    now - Date.parse(c.render.claim.at) > STALE ||
    (!!left && c.render.claim.tab === left));

/** Whether export `r` goes into its asker's Downloads. */
export const toDownloads = (r) => r?.to === 'downloads';

/** Whether `me`'s page makes export `r`: one for the canvas, any tab's; one
    into Downloads, only its asker's. */
export const mayMake = (r, me) => !toDownloads(r) || (!!me && r.uid === me);
