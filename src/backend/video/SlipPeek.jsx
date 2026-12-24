import { useEffect, useLayoutEffect, useRef } from 'react';
import * as E from './edit.js';

/* The stage while a clip slips or a cut rolls (Timeline.jsx, slipRoll.js),
   as Final Cut's two-up: two frames side by side over the picture. Slip:
   the clip's first and last frames as it'll play them; roll: the last
   frame before the cut and the first after it. `peek`: { kind, a, b },
   each side { c, time } (a clip and the moment of its file). Each video
   side shows its file at that moment in one of two videos kept for this,
   sent to the newest moment as soon as the last one's shown, so a fast
   drag doesn't queue up seeks. */

const SIDES = { slip: ['First frame', 'Last frame'], roll: ['Out', 'In'] };
// The two videos, made once a tab and let go of between drags (each new
// <video> leaves memory behind in Chrome: long-video-edits).
const videos = [];
const videoFor = (i) => {
  if (!videos[i]) {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.className = 've-peek-media';
    videos[i] = v;
  }
  return videos[i];
};

export default function SlipPeek({ peek, store, fps = 30 }) {
  const [la, lb] = SIDES[peek.kind] || SIDES.slip;
  return (
    <div className="ve-peek" aria-hidden="true">
      <Side i={0} side={peek.a} label={la} store={store} fps={fps} />
      <Side i={1} side={peek.b} label={lb} store={store} fps={fps} />
    </div>
  );
}

function Side({ i, side, label, store, fps }) {
  const box = useRef(null);
  const c = side?.c;
  const video = c?.kind === 'video' && !!c.asset;
  const id = c ? E.mediaOf(c) : null;
  // The video in this side's box while it shows; its file let go of after.
  useLayoutEffect(() => {
    if (!video) return;
    const v = videoFor(i);
    box.current.prepend(v);
    return () => {
      v.remove();
      v.onseeked = v.onloadedmetadata = null;
      delete v.dataset.asset;
      v.removeAttribute('src');
      v.load();
    };
  }, [i, video]);
  // At the moment asked for: sent there once it's done with the last.
  useEffect(() => {
    if (!video) return;
    const v = videoFor(i);
    let gone = false;
    v.goal = side.time;
    const seek = () => {
      if (
        !v.seeking &&
        v.readyState >= 1 &&
        Math.abs(v.currentTime - v.goal) > 1 / 240
      )
        v.currentTime = v.goal;
    };
    v.onseeked = seek;
    v.onloadedmetadata = seek;
    const go = (href) => {
      if (gone || !href) return;
      if (v.dataset.asset !== id) {
        v.dataset.asset = id;
        v.src = href;
      }
      seek();
    };
    const now = store.hrefNow?.(id);
    if (now) go(now);
    else store.href?.(id, true).then(go, () => {});
    return () => {
      gone = true;
    };
  }, [i, video, id, side?.time, store]);
  const picture =
    c?.kind === 'image' && c.asset
      ? (store.imageNow?.(c.asset) && store.hrefNow?.(c.asset)) ||
        store.posterUrl?.(c.asset)
      : null;
  return (
    <div className="ve-peek-side" ref={box}>
      {picture && (
        <img className="ve-peek-media" src={picture} alt="" draggable="false" />
      )}
      {c && (
        <span className="ve-peek-tag">
          <b>{label}</b>
          {video && <time>{E.timecode(side.time, fps)}</time>}
        </span>
      )}
    </div>
  );
}
