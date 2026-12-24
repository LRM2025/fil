import * as E from './video/edit.js';
import { keepHere } from './video/fileCache.js';
import { keepCursor } from './video/cursorTrack.js';
import { takeEdit } from './video/recTake.js';
import { screenOf } from './video/recNode.js';

/* A screen take the chat's agent recorded (CaptureCard.jsx) as a screen
   recording node keeps one (video/RecDialogs.jsx): its file, uploaded as
   `asset`, kept here so it isn't downloaded again, its cursor known, and
   the node's take, shown cropped to its region (`crop`, screenFx.js).
   Loaded with the first one, as the recorders are. Returns the node's
   `rec`. */
export async function screenTakeRec(take, asset, crop = null) {
  await keepHere(asset.id, take.file);
  if (take.cursor) keepCursor(asset.id, take.cursor);
  let edit = takeEdit({
    asset: asset.id,
    name: take.name,
    len:
      take.len ||
      (asset.duration_ms > 0 ? asset.duration_ms / 1000 : undefined),
    w: take.w,
    h: take.h,
    fx: take.fx,
  });
  const screen = crop && screenOf(edit);
  if (screen) edit = E.patchClip(edit, screen.id, { crop });
  return { of: 'screen', edit: E.packEdit(edit) };
}
