/* Words Studio Sound lost. Cleanvoice's clean sound is as long as the take,
   but it can gate the quiet end of a sentence down to nothing: a phrase here
   and there, three or so a video. The sentence just stops, and captions still
   show the words, because they were read from the recording.

   So every clean file is checked against its recording, word by word (the
   words prove someone was speaking, so a breath it rightly took out stays
   out): a stretch of a word where the clean sound is silent and the recording
   isn't is lost. It's kept on the clip as `clean.back` (stretches of the file,
   with their words) and `clean.gain` (how much louder Studio Sound made the
   voice around them), and heard from the recording over the clean sound
   (earsOf), so it follows the clip wherever it's moved, cut or trimmed, with
   its room taken down a little (backClean.js, MediaStore backPart). The clean
   file itself stays as it was. */

import { speedOf, soundIn, unpackEdit } from './edit.js';
import { ramped, soundAt, soundTimeAt } from './speedMap.js';
import { getTrack, normTrack, putTrack } from './captions.js';
import { cleanPair, lostSaid } from './recNode.js';
import { soundEdit } from './splits.js';
import { quietSpans } from './quiet.js';
import { anyClicks, clickClips } from './clickSounds.js';
import { cursorsRead } from './cursorTrack.js';

const STEP = 0.01;
// Silent in the clean sound; still there in the recording (dB RMS).
const CLEAN_SILENT = -62,
  RAW_THERE = -48,
  // The recording's voice is this far over the room's sound around it.
  OVER_ROOM = 9;
// A lost stretch is at least this long, as a word's tail is (s).
const LEAST = 0.1;
// How far a word's sound can pass its caption's end, and the fades in and out
// of what's put back (s).
const PAST_WORD = 0.25,
  BEFORE_WORD = 0.05,
  FADE = 0.03;
// How much of each side to compare around a lost stretch (s).
const AROUND = 1.5;
// When there's no voice around it to measure, and the most it's raised (dB).
const USUAL_GAIN = 4,
  MOST_GAIN = 9;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Samples `d` at `rate` as dB every STEP (`at`: the second its first is). */
export function dbOf(d, rate) {
  const n = Math.max(1, Math.round(rate * STEP));
  const out = new Float32Array(Math.ceil(d.length / n));
  for (let k = 0; k < out.length; k++) {
    let acc = 0;
    const end = Math.min(d.length, (k + 1) * n);
    for (let i = k * n; i < end; i++) acc += d[i] * d[i];
    out[k] = 10 * Math.log10(acc / Math.max(1, end - k * n) + 1e-12);
  }
  return out;
}

const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The stretches of word `w` ([text, start, end], seconds of the file) that
    the clean sound's levels (`clean`, dB every STEP from `at`) have silent:
    [from, to] at least LEAST long. */
export function silentIn(w, clean, at = 0) {
  const a = Math.max(0, Math.round((w[1] - BEFORE_WORD - at) / STEP)),
    b = Math.min(clean.length, Math.round((w[2] + PAST_WORD - at) / STEP));
  const out = [];
  for (let k = a; k < b; ) {
    if (clean[k] >= CLEAN_SILENT) {
      k++;
      continue;
    }
    let e = k;
    while (e < b && clean[e] < CLEAN_SILENT) e++;
    if ((e - k) * STEP >= LEAST - 1e-6)
      out.push([at + k * STEP, at + e * STEP]);
    k = e;
  }
  return out;
}

/** Of `span` ([from, to], s), the part where the recording's levels `raw`
    (dB every STEP from `at`) are its voice, not its room: [from, to], or null
    if that's under LEAST. The room is the quietest tenth around it. `over`
    (dB): what the voice has to pass as well, for LEAST of it. */
export function voiceIn(span, raw, at = 0, over = null) {
  const a = Math.max(0, Math.round((span[0] - at) / STEP)),
    b = Math.min(raw.length, Math.round((span[1] - at) / STEP));
  const near = [...raw].sort((p, q) => p - q);
  const room = near[Math.floor(near.length * 0.1)] ?? -100;
  const line = Math.max(RAW_THERE, room + OVER_ROOM);
  let first = -1,
    last = -1,
    n = 0,
    loud = 0;
  for (let k = a; k < b; k++)
    if (raw[k] > line) {
      if (first < 0) first = k;
      last = k;
      n++;
      if (over != null && raw[k] >= over) loud++;
    }
  if (n * STEP < LEAST - 1e-6) return null;
  if (over != null && loud * STEP < LEAST - 1e-6) return null;
  return [at + first * STEP, at + (last + 1) * STEP];
}

/** How many dB the clean sound is over the recording, around a lost stretch:
    where both have voice. */
export function gainAround(raw, clean) {
  const diffs = [];
  for (let k = 0; k < Math.min(raw.length, clean.length); k++)
    if (raw[k] > -40 && clean[k] > -40) diffs.push(clean[k] - raw[k]);
  const g = median(diffs);
  return g == null ? USUAL_GAIN : Math.max(0, Math.min(MOST_GAIN, g));
}

/** What clean sound `cleanId` lost of recording `rawId`, by the recording's
    captioned `words` ([text, start, end]), read with `read(id, from, to)` →
    { d, rate, at } (mono samples, or null): `{ back: [[from, to, words]…],
    gain }`, `back` empty when it lost nothing. Words that are stretches of
    speech found by sound (saidAsWords: no text) are held to `line`, the
    level the recording's speech is over (its quiet record's `at`): what the
    clean sound took out under it was a breath, and stays out. */
export async function lostWords(
  read,
  rawId,
  cleanId,
  words,
  { line = null } = {},
) {
  const end = words.length ? words.at(-1)[2] + PAST_WORD + 0.5 : 0;
  const whole = end ? await read(cleanId, 0, end) : null;
  const none = { back: [], gain: USUAL_GAIN };
  if (!whole) return none;
  const clean = dbOf(whole.d, whole.rate);
  const spans = [];
  for (const w of words)
    for (const s of silentIn(w, clean, whole.at)) {
      // (A word named when it's most of what's gone, not for its last tail.)
      const most =
        Math.min(s[1], w[2]) - Math.max(s[0], w[1]) >= (w[2] - w[1]) / 2;
      spans.push([...s, w[0], most]);
    }
  // Several words' stretches of one silence: one.
  const merged = [];
  for (const s of spans.sort((p, q) => p[0] - q[0])) {
    const prev = merged.at(-1);
    if (prev && s[0] <= prev[1] + 1e-6) {
      prev[1] = Math.max(prev[1], s[1]);
      prev[3].push(s[2]);
      if (s[3]) prev[2].push(s[2]);
    } else merged.push([s[0], s[1], s[3] ? [s[2]] : [], [s[2]]]);
  }
  const back = [],
    gains = [];
  for (const [p, q, most, all] of merged) {
    const got = await read(rawId, Math.max(0, p - AROUND), q + AROUND);
    if (!got) continue;
    const raw = dbOf(got.d, got.rate);
    const voice = voiceIn([p, q], raw, got.at, line);
    if (!voice) continue;
    back.push([
      r3(voice[0]),
      r3(voice[1]),
      (most.length ? most : all.slice(-1)).join(' ').trim(),
    ]);
    const a = Math.max(0, Math.round((got.at - whole.at) / STEP));
    gains.push(gainAround(raw, clean.subarray(a, a + raw.length)));
  }
  return {
    back,
    gain: back.length ? r3(median(gains)) : USUAL_GAIN,
    ...(line != null ? { sound: 1 } : {}),
  };
}

/* A take with no captions: its speech as its sound was measured (quiet.js),
   each stretch of it a word with no text. An edit with captions off has no
   words to prove anyone was speaking, and its takes are checked all the
   same. */
/** Quiet record `q`'s stretches of speech as words for lostWords: [['',
    start, end]…], none when nothing's said or it isn't measured. */
export function saidAsWords(q) {
  if (!q || q.none || !(q.len > 0)) return [];
  const out = [];
  let t = 0;
  for (const [a, b] of quietSpans(q)) {
    if (a - t >= LEAST) out.push(['', r3(t), r3(a)]);
    t = Math.max(t, b);
  }
  if (q.len - t >= LEAST) out.push(['', r3(t), r3(q.len)]);
  // (Quiet throughout: nothing said.)
  return out.length === 1 &&
    out[0][1] === 0 &&
    out[0][2] >= q.len &&
    q.q?.length === 2
    ? []
    : out;
}
export { lostSaid };

// Words already patched by hand: a short sound of the recording laid over them
// on a lane of its own, never made quieter under voices. Put back as well,
// they'd play twice.
const PATCH_MOST = 6;
const patched = (edit, at, dur) =>
  edit.clips.some(
    (o) =>
      o.kind === 'audio' &&
      !o.rec &&
      !o.backOf &&
      !o.mute &&
      o.duck === false &&
      o.dur <= PATCH_MOST &&
      Math.min(o.at + o.dur, at + dur) - Math.max(o.at, at) >= dur / 2,
  );

/** Edit `edit` as it's heard (splits.js soundEdit), with what Studio Sound
    lost of each clip heard from its clean sound put back from its recording:
    sounds of their own over it, for the player and exports, never saved.
    Each piece's `backOf` is that clean sound: while it can't be read (as
    mix.js soundOf falls back), its clip plays its recording, so the piece
    isn't heard as well (backHeard). And a screen take's click sounds, a
    sound for each click (clickSounds.js), made again as cursors are read. */
const earsCache = new WeakMap();
export function earsOf(edit) {
  const heard = soundEdit(edit);
  const backs = !!heard?.clips?.some(
    (c) => c.clean?.back?.length && !c.clean.off && !c.clean.noBack,
  );
  const clicking = anyClicks(edit);
  if (!backs && !clicking) return heard;
  const hit = earsCache.get(heard);
  const read = clicking ? cursorsRead() : 0;
  if (hit && hit.read === read) return hit.out;
  const clips = [...heard.clips];
  for (const c of backs ? heard.clips : []) {
    const k = c.clean;
    if (!k?.back?.length || k.off || k.noBack || !k.id || k.id === c.asset)
      continue;
    const sp = speedOf(c),
      sin = soundIn(c);
    const up = 10 ** ((k.gain ?? USUAL_GAIN) / 20);
    k.back.forEach(([p, q], i) => {
      // As much of it as this clip plays.
      const from = Math.max(p, sin),
        to = Math.min(q, soundAt(c, c.dur));
      if (to - from < 0.02) return;
      // (Where on the timeline, at its speed as it goes: speedMap.js.)
      const at = c.at + soundTimeAt(c, from);
      const dur = ramped(c)
        ? soundTimeAt(c, to) - soundTimeAt(c, from)
        : (to - from) / sp;
      if (patched(heard, at, dur)) return;
      const piece = {
        id: `${c.id}~back${i}`,
        kind: 'audio',
        track: c.track,
        asset: c.asset,
        at,
        dur,
        in: from,
        len: c.len,
        speed: c.speed,
        // A ramp's speed keyframes from where it starts, as its sound
        // plays them (sd later).
        ...(ramped(c)
          ? {
              keys: {
                speed: c.keys.speed.map(([t, ...rest]) => [
                  t - (at - c.at) + (c.sd || 0),
                  ...rest,
                ]),
              },
            }
          : {}),
        role: 'voice',
        fadeIn: FADE,
        fadeOut: FADE,
        vol: (c.vol ?? 1) * up,
        mute: c.mute,
        backOf: k.id,
        // (Which stretch: its room's taken down the same however it's trimmed.)
        backAt: [p, q],
      };
      if (c.keys?.vol?.length) {
        piece.keys = {
          ...piece.keys,
          vol: [
            [0, keyedVol(c, at, up)],
            [piece.dur, keyedVol(c, at + piece.dur, up)],
          ],
        };
      }
      clips.push(piece);
    });
  }
  // (Where its picture is: a J or L cut moves its sound, not its clicks.)
  if (clicking) clips.push(...clickClips(edit));
  const out = { ...heard, clips };
  earsCache.set(heard, { out, read });
  return out;
}
/** Whether clip `c` of earsOf's edit is heard, as far as it being a piece
    goes, where `has(id)` says a file can be read. */
export const backHeard = (c, has) => !c.backOf || has(c.backOf);

/** The files of `edit` to check, by captions `track`: each recording with a
    clean sound not checked yet, and words to check it by. With no captions
    of it, by its sound: its speech as `quiet(asset)` measured it (a quiet
    record, undefined while it isn't), and one checked that way is checked
    again once it has captions. [{ asset, clean, words, name, line }], one
    for each, `line` set when it's by sound. */
export function toCheck(edit, track, quiet = null) {
  const out = new Map();
  for (const c of edit?.clips || []) {
    const k = c.clean;
    if (!k?.id || k.id === c.asset || !c.asset || out.has(c.asset + k.id))
      continue;
    const words = track?.words?.[c.asset];
    if (words?.length) {
      if (!k.back || k.sound)
        out.set(c.asset + k.id, {
          asset: c.asset,
          clean: k.id,
          words,
          name: c.name,
        });
      continue;
    }
    if (k.back || !quiet) continue;
    const q = quiet(c.asset);
    const said = saidAsWords(q);
    if (said.length)
      out.set(c.asset + k.id, {
        asset: c.asset,
        clean: k.id,
        words: said,
        name: c.name,
        line: q.at,
      });
  }
  return [...out.values()];
}
/** The recordings of `edit` whose clean sound waits on their own sound being
    measured to be checked (toCheck by sound): asset ids. */
export function toMeasure(edit, track, quiet) {
  const out = new Set();
  for (const c of edit?.clips || []) {
    const k = c.clean;
    if (
      !k?.id ||
      k.back ||
      k.id === c.asset ||
      !c.asset ||
      track?.words?.[c.asset]?.length
    )
      continue;
    if (quiet(c.asset) === undefined) out.add(c.asset);
  }
  return [...out];
}

/** Edit `e` with lost words `got` ({ back, gain }) on the clips of recording
    `asset` playing clean sound `clean`. */
export function withLost(e, asset, clean, got) {
  // (One checked by sound takes what its captions find after.)
  const is = (c) =>
    c.asset === asset &&
    c.clean?.id === clean &&
    (!c.clean.back || (c.clean.sound && !got.sound));
  const put = ({ sound: _s, ...k }) => ({ ...k, ...got });
  return e.clips.some(is)
    ? {
        ...e,
        clips: e.clips.map((c) => (is(c) ? { ...c, clean: put(c.clean) } : c)),
      }
    : e;
}

/** What's known of recording `item`'s clean sound ({ raw, clean, edits }: the
    edits its node is wired into), from those edits: what a clip of the same two
    files found, or the words of its recording to look for it with
    (`timeline(id)` an edit's kept timeline, `track(id, file)` its captions).
    Words read from the clean file don't count: they can't show what it lost. */
export async function knownOf(item, timeline, track) {
  for (const id of item.edits) {
    const t = timeline(id);
    const found = unpackEdit(t)?.clips?.find(
      (c) => c.asset === item.raw && c.clean?.id === item.clean && c.clean.back,
    );
    if (found)
      return { got: { back: found.clean.back, gain: found.clean.gain } };
    const file = t?.cap?.file;
    if (!file) continue;
    let tr = getTrack(file);
    if (!tr) {
      tr = normTrack(await track(id, file).catch(() => null));
      if (tr) putTrack(file, tr);
    }
    if (tr?.words?.[item.raw]?.length) return { words: tr.words[item.raw] };
  }
  return null;
}
// The most a recording's two files can come to and still be read on the canvas
// unasked: reading them fetches both whole, on the meter of whoever opened it.
// A voice's fit; a camera's rarely, and an edit checks those as it plays them.
export const CHECK_MOST = 40 * 2 ** 20;
/** Whether recording `item`'s files (`asset(id)`: a row) are small enough to
    read on the canvas, by their known sizes. */
export const checkable = ({ raw, clean }, asset) => {
  const a = asset(raw)?.size_bytes,
    b = asset(clean)?.size_bytes;
  return a > 0 && b > 0 && a + b <= CHECK_MOST;
};

/** Items of `list` to check, for useLostNodes: nodes `nodes` ({ id, kind, c,
    name }) whose clean sound hasn't been, wired into a video edit with
    captions (`to(id)`: the edits a node goes into). */
export function nodesToCheck(nodes, to, timeline) {
  const out = [];
  for (const n of nodes) {
    if (n.kind !== 'asset') continue;
    const pair = cleanPair(n.c);
    if (!pair || n.c.rec.clean.back) continue;
    const edits = to(n.id).filter((id) => timeline(id)?.cap?.file);
    if (edits.length)
      out.push({
        id: n.id,
        ...pair,
        name: n.name,
        edits,
        sig: edits.map((id) => timeline(id).cap.file).join(),
      });
  }
  return out;
}

/** `read(id, from, to)` for lostWords, from the editor's sound store. */
export const readFrom = (store) => async (id, from, to) => {
  const got = await store.stretch(id, from, to);
  if (!got) return null;
  const { buf, at } = got;
  const rate = buf.sampleRate;
  const a = Math.max(0, Math.round((from - at) * rate)),
    b = Math.min(buf.length, Math.round((to - at) * rate));
  if (b <= a) return null;
  const d = buf.getChannelData(0).slice(a, b);
  if (buf.numberOfChannels > 1) {
    const r = buf.getChannelData(1);
    for (let i = 0; i < d.length; i++) d[i] = (d[i] + r[a + i]) / 2;
  }
  return { d, rate, at: at + a / rate };
};

function keyedVol(c, t, up) {
  const list = c.keys.vol,
    lt = t - c.at;
  if (lt <= list[0][0]) return list[0][1] * up;
  for (let i = 1; i < list.length; i++)
    if (lt <= list[i][0]) {
      const [t0, v0] = list[i - 1],
        [t1, v1] = list[i];
      return (v0 + ((v1 - v0) * (lt - t0)) / Math.max(1e-6, t1 - t0)) * up;
    }
  return list.at(-1)[1] * up;
}
