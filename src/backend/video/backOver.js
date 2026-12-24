import { useEffect } from 'react';

/* What a recording's clean file lost (recNode.js backOfNode), heard wherever
   that file plays on the canvas: a voice's tile and a video's full view (a
   video's tile is silent). The file's a video or a sound with the clean sound
   baked in, used as it is everywhere, so nothing's written into it: each lost
   stretch is read from the recording alone, its room down and raised to match,
   and played over the file as its time comes, as a clip's are in an edit
   (lostWords.js earsOf).
   Only those files' players do anything here; the rest of the store loads when
   one first plays. */

// How soon before its time a stretch is scheduled, and how often that's looked
// at while it plays (s).
const AHEAD = 0.4,
  EVERY = 0.08;
const FADE = 0.03;

const backs = new Map();
let urlOf = () => null;
/** The canvas's recordings with something to put back: [{ clean, raw, back,
    gain }], `url(id)` a library file's link. */
export function noteBacks(list, url) {
  backs.clear();
  for (const b of list) backs.set(b.clean, b);
  if (url) urlOf = url;
}
/** What's put back over file `id`, if anything. */
export const backOver = (id) => backs.get(id) || null;

let shared = null;
const storeOf = () =>
  (shared ||= import('./media.js').then(
    ({ MediaStore }) => new MediaStore({ url: (id) => urlOf(id) }),
  ));

class Over {
  constructor(el, id) {
    this.el = el;
    this.id = id;
    this.playing = new Map();
    this.parts = new Map();
    this.store = null;
    this.tick = () => this.look();
    this.hush = () => this.silence();
    this.ons = [
      ['timeupdate', this.tick],
      ['playing', this.tick],
      ['seeked', this.tick],
      ['ratechange', this.hush],
      ['volumechange', () => this.level()],
      ['pause', this.hush],
      ['seeking', this.hush],
      ['ended', this.hush],
      ['waiting', this.hush],
    ];
    for (const [k, fn] of this.ons) el.addEventListener(k, fn);
    this.timer = setInterval(this.tick, EVERY * 1000);
    storeOf().then((s) => {
      if (this.off) return;
      this.store = s;
      this.read();
      this.look();
    });
  }
  // Each stretch read as soon as it's known: heard on time.
  read() {
    const b = backOver(this.id);
    if (!b || !this.store) return;
    for (const [p, q] of b.back) {
      const key = `${b.raw} ${p}`;
      if (this.parts.has(key)) continue;
      this.parts.set(key, null);
      this.store
        .backPart(
          { asset: b.raw, backAt: [p, q] },
          this.store.audioContext().sampleRate,
        )
        .then(
          (got) => this.parts.set(key, got),
          () => {},
        );
    }
  }
  level() {
    if (!this.out) return;
    const b = backOver(this.id);
    this.out.gain.value =
      (this.el.muted ? 0 : this.el.volume) * 10 ** ((b?.gain ?? 0) / 20);
  }
  silence() {
    for (const s of this.playing.values()) s?.stop?.();
    this.playing.clear();
  }
  look() {
    const { el, store } = this;
    const b = backOver(this.id);
    if (!store || !b || el.paused || el.seeking || el.readyState < 2) return;
    this.read();
    const ac = store.audioContext();
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (!this.out) {
      this.out = ac.createGain();
      this.out.connect(ac.destination);
      this.level();
    }
    const t = el.currentTime,
      rate = el.playbackRate || 1;
    for (const [p, q] of b.back) {
      const key = `${b.raw} ${p}`;
      if (this.playing.has(key) || t >= q - 0.02 || (p - t) / rate > AHEAD)
        continue;
      const got = this.parts.get(key);
      if (!got) continue;
      const from = Math.max(p, t);
      const when = ac.currentTime + Math.max(0, p - t) / rate;
      const src = ac.createBufferSource();
      src.buffer = got.buf;
      src.playbackRate.value = rate;
      const fade = ac.createGain();
      const dur = (q - from) / rate;
      fade.gain.setValueAtTime(0, when);
      fade.gain.linearRampToValueAtTime(1, when + Math.min(FADE, dur / 2));
      fade.gain.setValueAtTime(1, when + dur - Math.min(FADE, dur / 2));
      fade.gain.linearRampToValueAtTime(0, when + dur);
      src.connect(fade).connect(this.out);
      src.start(when, Math.max(0, from - got.at), q - from);
      // (Not started again until it's sought or played from the start.)
      this.playing.set(key, src);
    }
  }
  close() {
    this.off = true;
    clearInterval(this.timer);
    for (const [k, fn] of this.ons) this.el.removeEventListener(k, fn);
    this.silence();
    this.out?.disconnect();
  }
}

/** Puts back what file `asset` lost while media element `ref` plays it. */
export function useBackOver(ref, asset) {
  const id = asset?.id;
  useEffect(() => {
    const el = ref.current;
    if (!el || !id) return;
    let over = null;
    const start = () => {
      if (!over && backOver(id)) over = new Over(el, id);
    };
    el.addEventListener('play', start);
    if (!el.paused) start();
    return () => {
      el.removeEventListener('play', start);
      over?.close();
    };
  }, [ref, id]);
}
