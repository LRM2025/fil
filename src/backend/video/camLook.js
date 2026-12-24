import {
  EFFECTS,
  EFFECT_BY_ID,
  newEffect,
  normEffects,
  pixelList,
} from '../effects.js';
import { CUT_BLUR, CUT_IDS, cutBack } from './cutout.js';
import { LOOK_COLOUR, LOOK_LIGHT, NO_LOOK, lookEffects } from './lookRender.js';

/* How a camera looks as it's recorded (CamLook.jsx, Recorder.jsx): light and
   colour set on the live picture, kept as settings on the clip, never in its
   file. MediaRecorder records the camera's stream as it comes, so nothing
   here can slow the picture or put it out of step with the sound, and the
   take as it was shot is always there. A look is the same effects a clip
   already has (`c.fx`, effects.js), so the recorder, the stage and the
   export draw it with the same shaders (fxRender.js), and it can be changed
   afterwards in the clip's Effects.

   A look is { adj: { exposure: 12, … }, fx: [other effects] }, as a video's
   Edit tab keeps one (lookRender.js), and what's behind you: `cut`, `cutBlur`
   and `cutBg`, a clip's own Background (cutout.js). It belongs to the clip, not
   a take: picking another take of a part keeps the part's look. */

const SLIDERS = new Set([...LOOK_LIGHT, ...LOOK_COLOUR].map(([t]) => t));

/** The look a list of effects `list` draws, as the recorder holds one: its
    shown pixel effects. What a clip has that isn't a picture's own (a blur,
    a shadow, a glow) or that's hidden is the clip's, left to it (lookOnto). */
export function lookOf(list) {
  const adj = {};
  const fx = [];
  for (const e of pixelList(list)) {
    if (SLIDERS.has(e.t) && adj[e.t] == null) adj[e.t] = e.v;
    else fx.push(e);
  }
  return { adj, fx };
}
/** Look `look` as effects (none: []). */
export const lookList = (look) => normEffects(lookEffects(look)) || [];
/** Look `look`'s background, as a clip keeps one: { cut, cutBlur, cutBg }, each
    undefined where it has none. */
export function lookBack(look) {
  const cut = CUT_IDS.includes(look?.cut) ? look.cut : undefined;
  const blur =
    Number.isFinite(+look?.cutBlur) && look?.cutBlur != null
      ? Math.max(4, Math.min(120, Math.round(+look.cutBlur)))
      : undefined;
  return {
    cut,
    cutBlur: cut === 'blur' && blur !== CUT_BLUR ? blur : undefined,
    cutBg: cut === 'remove' ? cutBack(look?.cutBg) : undefined,
  };
}
/** Whether look `look` changes the camera at all. */
export const lookOn = (look) =>
  lookList(look).length > 0 || !!lookBack(look).cut;
/** What's behind someone cut out where nothing's under them. */
export const SOLID_BACK = { c: '#17191e' };
/** Look `look` for a video of its own, with nothing under it: someone cut out
    with nothing behind them gets a backdrop (an MP4 can't be see-through). */
export const lookSolid = (look) => {
  const b = lookBack(look);
  return b.cut === 'remove' && !b.cutBg ? { ...look, cutBg: SOLID_BACK } : look;
};
/** Whether looks `a` and `b` draw the same, whatever order they were set in. */
export function sameLook(a, b) {
  const key = (l) =>
    JSON.stringify([
      lookList(l)
        .map((e) => JSON.stringify(e))
        .sort(),
      lookBack(l),
    ]);
  return key(a) === key(b);
}
/** A clip's effects `own` with look effects `list` in place of the pixel
    effects it shows: its own blur, shadows and hidden effects stay. Undefined
    for none, as a clip keeps it. */
export function lookOnto(own, list) {
  const kept = (Array.isArray(own) ? own : []).filter(
    (e) => EFFECT_BY_ID[e?.t] && (e.off || !EFFECT_BY_ID[e.t].pix),
  );
  return normEffects([...(list || []), ...kept]);
}

/** The filters there are, and the shaders (effects.js): one of each at most
    on a look, after its sliders, a shader last. */
export const FILTERS = EFFECTS.filter((e) => e.group === 'filter');
export const SHADERS = EFFECTS.filter((e) => e.group === 'shader');
/** Look `look`'s pick of `group` ('filter' or 'shader'): its effect, or null. */
export const pickOf = (look, group) =>
  (look?.fx || []).find((e) => EFFECT_BY_ID[e.t]?.group === group) || null;
/** Look `look` with `group`'s pick effect `id` (null for none), its lengths
    made for a frame `size` pixels on its long side, its other effects kept. */
export function withPick(look, group, id, { size = 1920 } = {}) {
  const others = (look?.fx || []).filter(
    (e) => EFFECT_BY_ID[e.t]?.group !== group,
  );
  const made = id ? newEffect(id, { size }) : null;
  const kept = made ? [...others, made] : others;
  // (A filter under a shader, whichever was picked first.)
  const rank = (e) =>
    EFFECT_BY_ID[e.t]?.group === 'shader'
      ? 2
      : EFFECT_BY_ID[e.t]?.group === 'filter'
        ? 1
        : 0;
  return {
    ...look,
    fx: kept
      .map((e, i) => [e, i])
      .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
      .map(([e]) => e),
  };
}
/** Look `look` with `group`'s pick set to `patch` (its amount, its size). */
export const withPickSet = (look, group, patch) => ({
  ...look,
  fx: (look?.fx || []).map((e) =>
    EFFECT_BY_ID[e.t]?.group === group ? { ...e, ...patch } : e,
  ),
});

/** What clip `c` has of a look, its effects and its background. */
export const lookOfClip = (c) => ({ ...lookOf(c?.fx), ...lookBack(c) });
/** What to set on clip `c` for it to have look `look`. */
export const lookPatch = (c, look) => ({
  fx: lookOnto(c?.fx, lookList(look)),
  ...lookBack(look),
});
// A camera with a take on it, and a look.
const hasLook = (c) => c?.rec === 'cam' && !!c.asset && lookOn(lookOfClip(c));
/** The look clip `c` already has on its take, or null. */
export const ownLook = (c) => (hasLook(c) ? lookOfClip(c) : null);
/** The cameras recorded on clip `c`'s lane in `edit`, in time order. */
export const laneTakes = (edit, c) =>
  (edit?.clips || [])
    .filter((x) => x.rec === 'cam' && x.asset && x.track === c?.track)
    .sort((a, b) => a.at - b.at);
/** The look to start from for clip `c` in `edit`: its own, else the nearest
    on its lane (the one before it first), so the next part matches the last
    whatever browser it's recorded in; null when none has one. */
export function lookNear(edit, c) {
  if (!c) return null;
  const own = ownLook(c);
  if (own) return own;
  const row = laneTakes(edit, c).filter((x) => x.id !== c.id && hasLook(x));
  const before = row.filter((x) => x.at <= c.at).at(-1);
  const near = before || row[0];
  return near ? lookOfClip(near) : null;
}
/** Clip `c`'s lane's takes when some of them don't look like `look`: { ids
    (those that don't), takes (how many files that lane has) }; null when they
    all do. */
export function lookingOtherwise(edit, c, look) {
  const row = c ? laneTakes(edit, c) : [];
  const ids = row
    .filter((x) => !sameLook(lookOfClip(x), look))
    .map((x) => x.id);
  return ids.length
    ? { ids, takes: new Set(row.map((x) => x.asset)).size }
    : null;
}
/** Edit `edit` with clips `ids` given look `look`. */
export function withLook(edit, ids, look) {
  const on = new Set(ids);
  return {
    ...edit,
    clips: edit.clips.map((c) =>
      on.has(c.id) ? { ...c, ...lookPatch(c, look) } : c,
    ),
  };
}

/* Remembered in this browser, a look for each camera: what suits one doesn't
   suit another. */
const CAMERAS = 8;
/** Looks `looks` (by camera) with camera `cam`'s now `look`: the last set
    last, the oldest let go past CAMERAS. */
export function keptLooks(looks, cam, look) {
  const { [cam]: _was, ...rest } = looks || {};
  const next = { ...rest, [cam]: look };
  const names = Object.keys(next);
  return Object.fromEntries(
    names.slice(Math.max(0, names.length - CAMERAS)).map((n) => [n, next[n]]),
  );
}
/** Look `l` read with care (from this browser's storage, or a canvas node):
    NO_LOOK when there's none or it can't be read. */
export function lookRead(l) {
  if (!l || typeof l !== 'object') return NO_LOOK;
  return {
    ...lookOf(
      normEffects(
        lookEffects({
          adj: l.adj && typeof l.adj === 'object' ? l.adj : {},
          fx: Array.isArray(l.fx) ? l.fx : [],
        }),
      ),
    ),
    ...lookBack(l),
  };
}
/** Camera `cam`'s remembered look from `looks`. */
export const lookFor = (looks, cam) => lookRead(looks?.[cam]);
