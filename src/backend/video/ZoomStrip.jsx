import { useSyncExternalStore } from 'react';
import { addZoom, dragZoom, zoomsOf } from './screenFx.js';
import { fileAt, timeAt } from './speedMap.js';

/* A screen take's zooms (screenFx.js) on its clip in the timeline, as
   Screen Studio's zoom track: a block for each along the clip's foot,
   picked with a click, dragged to move, its ends dragged to change when it
   starts and stops; a double-click on the strip adds one there. The zoom
   picked is shared with the inspector (ScreenLook.jsx), Delete deletes it. */

let picked = null; // { clip, i }
const subs = new Set();
export const zoomPick = {
  get: () => picked,
  set(v) {
    if (v?.clip === picked?.clip && v?.i === picked?.i) return;
    picked = v;
    subs.forEach((f) => f());
  },
  sub(f) {
    subs.add(f);
    return () => subs.delete(f);
  },
};
export const useZoomPick = () =>
  useSyncExternalStore(zoomPick.sub, zoomPick.get);

const r3 = (n) => Math.round(n * 1000) / 1000;
// The last press on a strip, for a double one.
let last = null;
const EDGE = 6;
/** Zooms `list` ({ at, dur, s, x, y }) as a clip keeps them. */
export const packZooms = (list) =>
  list.length
    ? list.map((z) => [
        r3(z.at),
        r3(z.dur),
        r3(z.s),
        ...(z.x != null ? [r3(z.x), r3(z.y)] : []),
      ])
    : undefined;

// (A new zoom: screenFx.js addZoom.)
export { addZoom };

export default function ZoomStrip({ c, pps, width, ops, locked }) {
  const pick = useZoomPick();
  const zooms = zoomsOf(c);
  // Seconds into the take ↔ pixels along the clip (at its speed as it
  // goes: speedMap.js).
  const px = (s) => timeAt(c, s) * pps;
  const secs = (x) => fileAt(c, x / pps);
  const drag = (e, i) => {
    if (e.button !== 0 || locked) return;
    e.stopPropagation();
    e.preventDefault();
    ops.select([c.id]);
    zoomPick.set({ clip: c.id, i });
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const side =
      e.clientX - r.left < EDGE
        ? 'start'
        : r.right - e.clientX < EDGE
          ? 'end'
          : 'move';
    const x0 = e.clientX;
    const merge = 'zoom-' + Date.now();
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      if (!(ev.buttons & 1)) return up();
      const { at, dur } = dragZoom(c, zooms, i, side, (ev.clientX - x0) / pps);
      const list = zooms.map((z, k) => (k === i ? { ...z, at, dur } : z));
      ops.patch(c.id, { zooms: packZooms(list) }, { merge });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('lostpointercapture', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('lostpointercapture', up);
  };
  return (
    <span
      className="ve-zm-strip"
      onPointerDown={(e) => {
        // A second press here, soon and near the first: a new zoom (the
        // timeline holds the pointer on a press, so no dblclick comes).
        if (locked || e.button !== 0 || e.target.closest('.ve-zm')) return;
        const was = last;
        last = { t: e.timeStamp, x: e.clientX };
        if (
          !was ||
          e.timeStamp - was.t > 400 ||
          Math.abs(e.clientX - was.x) > 6
        )
          return;
        last = null;
        e.stopPropagation();
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        const made = addZoom(c, secs(e.clientX - r.left));
        if (!made) return;
        ops.select([c.id]);
        ops.patch(c.id, { zooms: packZooms(made.list) });
        zoomPick.set({ clip: c.id, i: made.i });
      }}
      data-tip={zooms.length ? undefined : 'Double-click to zoom in here'}
    >
      {zooms.map((z, i) => {
        const left = Math.max(0, px(z.at));
        const right = Math.min(width, px(z.at + z.dur));
        if (right <= left) return null;
        const on = pick?.clip === c.id && pick.i === i;
        return (
          <i
            key={i}
            className={'ve-zm' + (on ? ' on' : '')}
            style={{ left, width: right - left }}
            onPointerDown={(e) => drag(e, i)}
            data-tip={`Zoom ${Math.round(z.s * 10) / 10}×`}
          >
            {right - left > 34 && <b>{Math.round(z.s * 10) / 10}×</b>}
          </i>
        );
      })}
    </span>
  );
}
