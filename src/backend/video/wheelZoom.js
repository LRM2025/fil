/* ⌘ or ctrl and the wheel, or a pinch, on the timeline (Timeline.jsx), as
   other editors have it: proportional, on the zoom slider's own scale, with
   what's under the pointer staying under it. A notch of a mouse's wheel is a
   press of the zoom buttons; a pinch's small deltas go as they come. */

/** A press of the zoom buttons, and the most one wheel event zooms. */
export const ZOOM_STEP = 1.5;
const MOST = Math.log(ZOOM_STEP);
// How far a pixel of wheel zooms, and a line of it in pixels.
const PER_PX = 0.01;
const LINE_PX = 16;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** How far one wheel event zooms, as a logarithm, so a frame's events add up:
    its delta in pixels (deltaMode 1 is lines, 2 pages of `page` pixels), no
    further than one step either way. */
export function wheelStep(deltaY, deltaMode, page) {
  const px = deltaY * (deltaMode === 1 ? LINE_PX : deltaMode === 2 ? page : 1);
  return clamp(-px * PER_PX, -MOST, MOST);
}

/** Where a frame's zoom of `log` lands, from the view as it is now: { pps,
    left, t, px }, `t` the time held at `px` across the lanes. Hand the last
    landing back as `held`: as long as the pointer's still and the scroll is
    where that left it, the same time is held, not read again from a scroll
    the browser rounded, which zooming in would make more of with every frame.
    `left` can be under 0 or past the end, where the view stops short: the
    time under the pointer has then changed, so it's read again next frame. */
export function zoomAbout(held, { pps, left, px }, log, { pad, min, max }) {
  const kept =
    held &&
    held.pps === pps &&
    held.px === px &&
    Math.abs(held.left - left) <= 1;
  const t = kept ? held.t : Math.max(0, (left + px - pad) / pps);
  const next = clamp(pps * Math.exp(log), min, max);
  return { t, px, pps: next, left: pad + t * next - px };
}

// How far from the view a lane's clips are drawn, in pixels, and in what steps
// that moves.
const LANE_REACH = 240;
const LANE_STEP = 120;

/** The stretch of the timeline's height whose lanes have their clips drawn, for
    a view `height` tall scrolled to `top`: `was` if that's still it, so
    scrolling down draws again only when another lane comes within reach. */
export function lanesAt(was, top, height) {
  const from = Math.floor(top / LANE_STEP) * LANE_STEP - LANE_REACH;
  const to = Math.ceil((top + height) / LANE_STEP) * LANE_STEP + LANE_REACH;
  return was?.from === from && was.to === to ? was : { from, to };
}

/** Of lanesAt's `band`, the lanes in view (to the nearest step) and `k` of
    its reach beyond them: none while a zoom goes on, as each of its steps
    draws again every clip that's drawn, and once it's still, the rest a
    part at a time rather than all in one frame. */
export function lanesNear(band, k) {
  if (k >= 1) return band;
  const off = (1 - k) * LANE_REACH;
  return { from: band.from + off, to: band.to - off };
}

/** Where `secs` into a clip `dur` long is along it, as a share of the clip
    as it's drawn (a percentage): the same at any zoom, so a zoom's step sets
    nothing again on what's placed by it, its fades and keyframes (a long
    edit zoomed out has hundreds of each: about 860 fades and 290 keyframes
    on the v21 edit). A clip under 3 px is drawn 3 px wide (Clip's least):
    what's on it spreads over what's drawn. */
export function shareOf(secs, dur) {
  return dur > 0 ? Math.max(0, Math.min(100, (secs / dur) * 100)) : 0;
}

/** A fade in or out over `secs` of a clip `dur` long: as wide as that, up
    to half the clip. */
export function fadeWidth(secs, dur) {
  return `${Math.min(50, shareOf(secs, dur))}%`;
}

/** A keyframe `secs` into a clip `dur` long: its box (`KEY_BOX` px) kept
    inside the clip, one at an end would be half cut off, and its diamond at
    its time, both from the clip's own edges. */
export function keyPlace(secs, dur, box) {
  const at = shareOf(secs, dur);
  return {
    box: `max(0px, min(100% - ${box}px, ${at}% - ${box / 2}px))`,
    dot: `${at}%`,
  };
}
