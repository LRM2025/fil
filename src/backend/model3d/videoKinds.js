/* Videos on parts (pure: the server checks the agent's with it;
   videoPlay.js plays them). A part can show a video over its own
   material, as Spline's Video layer does: a screen playing a demo, a
   billboard, a picture frame that moves. The video is a library file
   (facet:asset/<id>, a copy shipped beside the model where it's exported) laid
   across the part flat (seen from its front, for a screen) or along its surface
   (its own UVs), filling it, fitting in it or stretched, turned and mirrored,
   shining like a screen or lit like a print. It plays as the scene opens (play
   'start', after `delay`), or waits on its first frame for an interaction's
   Play a video action or a key on a scene timeline (play 'wait'): play, pause
   or stop (back to its start), once or over and over, muted or with its sound.

   fil.videos: { <part id>: { src, name, w, h, duration, fit, wrap, turn,
   flip, play, loop, sound, volume, delay, glow } }. */

export const VIDEO_FITS = { cover: 'Fill', contain: 'Fit', stretch: 'Stretch' };
export const VIDEO_WRAPS = { flat: 'Flat', surface: 'Surface' };
export const VIDEO_PLAYS = { start: 'At the start', wait: 'When asked' };
/** What a Play a video action (or a timeline key) does. */
export const VIDEO_MODES = { play: 'Play', pause: 'Pause', stop: 'Stop' };
export const VIDEO_TURNS = [0, 90, 180, 270];
// Browsers decode only so many at once: more and they stutter.
export const VIDEOS_MOST = 8;
// The largest video file a part shows (a copy goes with every download).
export const VIDEO_BYTES_MOST = 200 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) => (finite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A library file's address (facet:asset/<id>). */
export const videoRef = (id) => `facet:asset/${id}`;
/** The library file `src` is (its id), or null when it's an address. */
export function videoAsset(src) {
  const m = /^facet:asset\/(.+)$/.exec(String(src || ''));
  return m && UUID.test(m[1]) ? m[1].toLowerCase() : null;
}
/** `src` as kept: a library file, a web address, or (its code) one
    beside the page ('./videos/demo.mp4'); null for anything else. */
function normalSrc(src) {
  if (videoAsset(src)) return videoRef(videoAsset(src));
  const s = String(src || '').trim();
  if (!s || s.length > 2000 || /[\s"'<>]/.test(s)) return null;
  if (/^(https?:\/\/|blob:)/i.test(s)) return s;
  return /^[a-z][\w+.-]*:/i.test(s) ? null : s;
}

/** A part's video as kept (null when it isn't one), from what's given
    over what it had (`was`). */
export function normalVideo(raw, was = null) {
  if (!raw || typeof raw !== 'object') return null;
  const pick = (k) => (Object.hasOwn(raw, k) ? raw[k] : was?.[k]);
  const src = normalSrc(pick('src'));
  if (!src) return null;
  const turn = Number(pick('turn'));
  return {
    src,
    name:
      String(pick('name') || 'Video')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120) || 'Video',
    w: Math.round(clamp(pick('w'), 1, 16384, 1920)),
    h: Math.round(clamp(pick('h'), 1, 16384, 1080)),
    duration: r3(clamp(pick('duration'), 0, 86400, 0)),
    fit: Object.hasOwn(VIDEO_FITS, pick('fit')) ? pick('fit') : 'cover',
    wrap: Object.hasOwn(VIDEO_WRAPS, pick('wrap')) ? pick('wrap') : 'flat',
    turn: VIDEO_TURNS.includes(turn) ? turn : 0,
    flip: !!pick('flip'),
    play: Object.hasOwn(VIDEO_PLAYS, pick('play')) ? pick('play') : 'start',
    loop: pick('loop') === undefined ? true : !!pick('loop'),
    sound: !!pick('sound'),
    volume: r3(clamp(pick('volume'), 0, 1, 1)),
    delay: r3(clamp(pick('delay'), 0, 60, 0)),
    glow: r3(clamp(pick('glow'), 0, 1, 1)),
  };
}

/** Model `root`'s videos ({ part id: video }), those right. */
export function videosOf(root) {
  return normalVideos(root?.userData?.fil?.videos);
}
/** Every part's video a file keeps (fil.videos), those right. */
export function normalVideos(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [id, v] of Object.entries(raw)) {
    const n = normalVideo(v);
    if (n && Object.keys(out).length < VIDEOS_MOST) out[id] = n;
  }
  return out;
}

/** Where video `v` is `t` seconds in, from what's asked of it: `cues`
    ([[at, mode], …], in time order: the interactions' and a timeline's
    play, pause and stop) and, with `own`, its own start as the scene
    opens (play 'start', after its delay). { time (into the video,
    seconds), playing }. Played to its end and not looping, it holds its
    last frame; played again from there, it starts over. */
export function videoClock(v, cues = [], t = 0, own = true) {
  const dur = v.duration > 0 ? v.duration : Infinity;
  const all = [
    ...(own && v.play === 'start' ? [[v.delay, 'play']] : []),
    ...cues,
  ]
    .filter((c) => c[0] <= t)
    .sort((a, b) => a[0] - b[0]);
  let pos = 0,
    playing = false,
    since = 0;
  const to = (at) => {
    if (playing) {
      pos += Math.max(0, at - since);
      if (!v.loop && pos >= dur) {
        pos = dur;
        playing = false;
      }
    }
    since = at;
  };
  for (const [at, mode] of all) {
    to(at);
    if (mode === 'play') {
      if (!v.loop && pos >= dur) pos = 0;
      playing = true;
    } else if (mode === 'pause') playing = false;
    else if (mode === 'stop') {
      playing = false;
      pos = 0;
    }
  }
  to(t);
  const time = dur === Infinity ? pos : v.loop ? pos % dur : Math.min(pos, dur);
  return { time: r3(time), playing };
}

/** How video `v` (w × h) sits on a face `W` × `H` (its fit, turned
    `turn`): the share of the video each way the face shows, < 1 cropped
    (Fill), > 1 with room around it (Fit). { x, y } in the video's own
    directions. */
export function videoScale(v, W, H) {
  const across = v.turn % 180 ? H / Math.max(1e-6, W) : W / Math.max(1e-6, H);
  const own = v.w / Math.max(1, v.h);
  if (v.fit === 'stretch' || !finite(across) || across <= 0)
    return { x: 1, y: 1 };
  // Fill: the narrower way fits, the other cropped; Fit: the wider way fits.
  const wider = own > across;
  if (v.fit === 'cover')
    return wider ? { x: across / own, y: 1 } : { x: 1, y: own / across };
  return wider ? { x: 1, y: own / across } : { x: across / own, y: 1 };
}

const secs = (s) => `${Math.round(s * 10) / 10} s`;
/** Video `v` in words, for the agent and the Interactions panel. */
export function videoWords(v) {
  if (!v) return 'none';
  return `${v.name} (${v.w} × ${v.h}${v.duration ? `, ${secs(v.duration)}` : ''}), ${VIDEO_FITS[v.fit].toLowerCase()}${v.wrap === 'surface' ? ' along its surface' : ''}${v.turn ? `, turned ${v.turn}°` : ''}${v.flip ? ', mirrored' : ''}; ${v.play === 'start' ? `plays as the scene opens${v.delay ? ` after ${v.delay} s` : ''}` : 'waits for an interaction or a timeline'}${v.loop ? ', over and over' : ', once'}, ${v.sound ? `with its sound${v.volume < 1 ? ` at ${Math.round(v.volume * 100)}%` : ''}` : 'muted'}${v.glow < 1 ? `, shining ${Math.round(v.glow * 100)}%` : ''}`;
}

/** What the agent is told videos are (server/model3dChat.js). */
export function videoRules() {
  return `fit ${Object.entries(VIDEO_FITS)
    .map(([k, l]) => `${k} (${l})`)
    .join(
      '|',
    )}; wrap flat (seen from its front, for a screen) | surface (along its own UVs, for a curved part); turn 0|90|180|270; flip true mirrors it; play start (as the scene opens, after delay 0–60 s) | wait (its first frame until a Play a video action or a timeline key plays it); loop (default true); sound true plays its sound (muted by default) at volume 0–1; glow 0–1 how much it shines like a screen (1, the default) rather than lit like a print (0); up to ${VIDEOS_MOST} videos a scene`;
}
