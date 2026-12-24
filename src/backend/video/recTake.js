import * as E from './edit.js';
import { camLayout, recItem, withTakes } from './record.js';
import { SCREEN_LOOK } from './screenFx.js';
import { camOf, camShape, screenOf } from './recNode.js';

/* A screen recording node's take made into a small video edit, and
   changed (recNode.js has what the node is; ScreenTake.jsx shows it). */

// A clip's soft entrance and exit, which a recording on its own goes
// without: it starts on its first frame.
const SOFT = {
  anIn: undefined,
  anInDur: undefined,
  anOut: undefined,
  anOutDur: undefined,
};

/** The edit screen take `take` ({ asset, name, len, w, h, fx }: its look
    and zooms, record.js withTake) is made into a video from, with camera
    take `cam` ({ asset, name, len, w, h }) in the corner: in a 16:9 frame,
    or `ratio`; `was` (an edit made before, for a take recorded again)
    gives its frame, look and camera's shape and place. */
export function takeEdit(take, { cam, ratio, was } = {}) {
  const before = was ? screenOf(was) : null;
  const shape = ratio || was?.ratio || '16:9';
  const F = E.frameOf(shape);
  let e = E.newEdit({ ratio: shape, fps: 30 });
  let id;
  [e, id] = E.addItemAt(e, recItem('screen', F), 0, null);
  // Its look, from the edit before when there was one (the new take's own
  // zooms, where it was clicked).
  const fx = before
    ? { ...lookOf(before), zooms: take.fx?.zooms }
    : take.fx || SCREEN_LOOK;
  e = withTakes(e, id, { kind: 'video', ...take, fx }, F, {
    whole: true,
    cam: cam?.asset ? { item: { kind: 'video', ...cam } } : null,
  });
  const camWas = was ? camOf(was) : null;
  e = {
    ...e,
    clips: e.clips.map((c) => {
      const out = { ...c, ...SOFT };
      // The camera where it was, as it was.
      if (c.rec === 'cam' && camWas)
        Object.assign(out, {
          mask: camWas.mask,
          rad: camWas.rad,
          scale: camWas.scale,
          x: camWas.x,
          y: camWas.y,
          fit: camWas.fit,
        });
      return out;
    }),
  };
  e = E.tidyLanes(e);
  // …or hidden, if it was.
  return was && camShape(was) === 'off' ? withCamShape(e, 'off') : e;
}

// A screen clip's look and zooms, the fields screenFx.js reads.
const LOOK_KEYS = [
  'bgc',
  'pad',
  'rad',
  'shadow',
  'mb',
  'cs',
  'cz',
  'cst',
  'cc',
  'ch',
  'clk',
  'zooms',
];
const lookOf = (c) => Object.fromEntries(LOOK_KEYS.map((k) => [k, c[k]]));

/** Edit `e` with its camera shown as `shape` (TAKE_CAMS), in the corner,
    or hidden. */
export function withCamShape(e, shape) {
  const c = camOf(e);
  if (!c) return e;
  if (shape === 'off') return E.patchTrack(e, c.track, { hide: true });
  const F = E.frameOf(e.ratio);
  const shown = E.patchTrack(e, c.track, { hide: undefined });
  return E.patchClip(shown, c.id, { ...camLayout(shape, F, c.ar), ...SOFT });
}

/** Edit `e` in frame shape `ratio`: the camera put back in its corner of
    the new frame, as big for it. */
export function withRatio(e, ratio) {
  if (!ratio || ratio === e.ratio) return e;
  const shape = camShape(e);
  const next = { ...e, ratio };
  return shape && shape !== 'off' ? withCamShape(next, shape) : next;
}

/** Edit `e`'s clip `id` with `patch`, as the inspector's own changes go. */
export const patchTake = (e, id, patch) => E.patchClip(e, id, patch);
