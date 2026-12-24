import * as E from './edit.js';
import * as C from './captions.js';
import { applyOps, TIGHTEN_OPS } from './ops.js';
import { isKit } from './inserts.js';

/* The video editor's agent (AgentTab.jsx), the parts that don't draw:
   what a message sent from the editor says about it, a reply's video edit
   made in the edit as it is now, and where that change stands in the
   editor's history. */

// Most clips a message names as picked (server/videoAgent.js).
export const MAX_PICKED = 40;

/** Where a message is sent from in edit `edit`: the playhead `t` and the
    clips picked (`sel`, captions as 'cap' or 'cap:<id>'). */
export function askFrom(edit, sel, t) {
  const picked = sel
    .filter(
      (id) => id === 'cap' || id.startsWith('cap:') || !!E.clipOf(edit, id),
    )
    .slice(0, MAX_PICKED);
  return { at: Math.max(0, Math.round((t || 0) * 1000) / 1000), picked };
}

/** Reply video edit `v` (server/chat.js videoOfReply) made in edit `edit`:
    the nodes it names (`v.ids`, as `items(ids)` gives them) after what's
    there, then its commands (ops.js), a changed caption's words kept under
    their new name. `{ edit, done, missed, captions, runs }`: how many
    changes were made, the ones that couldn't be ({ op, error }), captions
    to make (`{ only, service }`), new pictures, videos or motion design
    for its clips (`runs`, runsOf), which cost money and are asked first, and
    pauses or filler words to remove (`tighten`, the command), which the
    editor's Tighten lists to check first, and HTML scenes to open as layers
    (`layers`, their ids), which the editor opens. */
export function applyReply(
  edit,
  v,
  { item = () => null, items = () => [] } = {},
) {
  let e = edit;
  const adding = (v.ids || []).length ? items(v.ids) : [];
  if (adding.length) [e] = E.addItems(e, adding);
  const track = C.trackFor(e);
  const tighten =
    (v.commands || []).find((c) => TIGHTEN_OPS.includes(c?.op)) || null;
  const out = applyOps(
    e,
    (v.commands || []).filter((c) => !TIGHTEN_OPS.includes(c?.op)),
    { item, track },
  );
  let next = out.edit;
  if (out.track && out.track !== track) {
    const kept = C.normTrack(out.track);
    const cap = C.capOf(next);
    if (kept && cap) {
      const file = C.keepTrack(kept);
      if (file !== cap.file)
        next = { ...next, cap: { ...cap, file, n: C.wordCount(kept) } };
    }
  }
  const made = out.results.filter((r) => r.ok);
  const asked = made.find((r) => r.generate);
  const runs = runsOf(next, v.gen, out.results);
  return {
    edit: next,
    done: made.length + (adding.length ? 1 : 0),
    missed: [
      ...out.results
        .filter((r) => !r.ok)
        .map((r) => ({ op: r.op, error: r.error })),
      ...runs.missed,
    ],
    captions: asked
      ? {
          only: asked.generate,
          ...(asked.service ? { service: asked.service } : {}),
        }
      : null,
    runs: runs.list,
    tighten,
    // Scenes to open as layers (in the browser: the editor's Open as layers).
    layers: out.results.filter((r) => r.ok && r.layers).map((r) => r.layers),
  };
}

/** The new pictures, videos and motion design reply runs `gen` ask for,
    in edit `edit` as its commands left it (`results`, one for each, which
    say what each added): `{ list, missed }`, each run `{ clip, kind,
    prompt, name?, from }` for a picture or video clip there (motion design for a
    picture), the last asked when one clip is asked for twice. */
export function runsOf(edit, gen = [], results = []) {
  const list = [],
    missed = [];
  for (const g of gen || []) {
    // "new": the clip the command just before it added.
    const before = g.clip === 'new' ? results[g.after - 1] : null;
    const id =
      g.clip === 'new' ? (before?.ok ? before.clips?.at(-1) : null) : g.clip;
    const c = id && E.clipOf(edit, id);
    const word =
      g.kind === 'image'
        ? 'picture'
        : g.kind === 'video'
          ? 'video'
          : 'motion design';
    const error = !id
      ? `The clip to make a ${word} for wasn’t added.`
      : !c
        ? `There’s no clip ${id} in this video.`
        : !(c.kind === 'image' || c.kind === 'video')
          ? `Clip ${id} isn’t a picture or a video: only those can have a new one made.`
          : c.rec && !c.asset
            ? `Clip ${id} is waiting for a recording: record it instead.`
            : g.kind === 'motion' && c.kind !== 'image'
              ? `Motion design is made from a picture, and clip ${id} is a video.`
              : '';
    if (error) {
      missed.push({ op: 'generate', error });
      continue;
    }
    const at = list.findIndex((r) => r.clip === c.id);
    if (at >= 0) list.splice(at, 1);
    list.push({
      clip: c.id,
      kind: g.kind,
      prompt: String(g.prompt || ''),
      ...(g.name ? { name: String(g.name).slice(0, 40) } : {}),
      from: g.kind === 'motion' ? g.from !== false : !!g.from,
    });
  }
  return { list, missed };
}

/** What `runs` make, in words: "a picture", "2 videos", "a picture and
    motion design". */
export function runsText(runs = []) {
  const n = (k) => runs.filter((r) => r.kind === k).length;
  const part = (k, one, many) =>
    n(k) === 0 ? null : n(k) === 1 ? one : `${n(k)} ${many}`;
  const parts = [
    part('image', 'a picture', 'pictures'),
    part('video', 'a video', 'videos'),
    part('motion', 'motion design', 'motion designs'),
  ].filter(Boolean);
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
    : parts[0] || '';
}

// A run's ending, as its job says it, when it wasn't made.
const FAILED = ['failed', 'canceled', 'cancelled', 'nsfw', 'unknown'];

/** How run `run` (one a reply asked for, `job` once it's started) stands,
    followed through the editor's runs `making` (WorkspaceCanvas
    videoHost.making: { job, node, status, error, asset }) and the edit as
    it is (`edit`), `run` kept up to date: 'asked', 'starting', 'making',
    'going' (made, going in), 'in' (in its clip), 'bad' (`error` says why)
    or 'away' (on the canvas, its clip gone or given something else). */
export function followRun(run, making = [], edit) {
  if (['in', 'bad', 'no'].includes(run.state)) return run.state;
  if (!run.job) return (run.state ||= 'asked');
  const m = making.find((x) => x.job === run.job);
  if (m) {
    run.node = m.node;
    if (FAILED.includes(m.status)) {
      run.error =
        m.status === 'nsfw'
          ? 'Held back by the model’s safety check'
          : m.status.startsWith('cancel')
            ? 'Canceled'
            : m.error || 'It couldn’t be made';
      return (run.state = 'bad');
    }
    return (run.state = m.asset ? 'going' : 'making');
  }
  const c = E.clipOf(edit, run.clip);
  if (run.node && c?.node === run.node) return (run.state = 'in');
  // Its node not on the canvas yet; or made, and still going in (motion
  // design's page is read first).
  if (
    !run.node ||
    (run.state === 'going' && (c?.kind === 'image' || c?.kind === 'video'))
  )
    return run.state === 'going' ? 'going' : (run.state = 'starting');
  return (run.state = 'away');
}

/** How a reply made here stands, followed to edit `cur` and the editor's
    history `h` ({ past, future }), `rec` ({ before, after }: the edit
    before it and as it left it) kept up to date as it goes: 'undo' while
    it's the newest step, 'redo' once undone with nothing changed since,
    else 'kept' (built on, or past where Undo reaches). */
export function followReply(rec, cur, h) {
  if (!rec?.before || rec.gone) return 'kept';
  if (cur === rec.before) {
    // Undone: Redo brings back what's on top of the future.
    rec.redo = h.future.at(-1) || null;
    return rec.redo ? 'redo' : 'kept';
  }
  if (rec.redo) {
    // Redone, or something else done instead (its step is gone).
    if (cur !== rec.redo) return ((rec.gone = true), 'kept');
    rec.redo = null;
    rec.after = cur;
  }
  if (cur === rec.after) return h.past.at(-1) === rec.before ? 'undo' : 'kept';
  // Changed without a step of its own (a length learned, captions saved
  // under a new name): still the reply's step.
  if (h.past.at(-1) === rec.before && !h.future.length) {
    rec.after = cur;
    return 'undo';
  }
  return 'kept';
}

/** A few things to ask of edit `edit`, its clips named by `nameOf`. */
export function startersFor(edit, nameOf = (c) => c.name) {
  const scenes = edit.clips.filter(E.isScene).sort((a, b) => a.at - b.at);
  const heard = C.soundsOf(edit).length > 0;
  const out = [];
  if (scenes.length > 1 && heard)
    out.push('Tighten every scene to its voiceover');
  if (heard && !C.capOf(edit)?.file) out.push('Add captions and a title card');
  else if (scenes.length) out.push('Add a title card over the first scene');
  const video = scenes.find((c) => c.kind === 'video' && !c.html);
  if (video) out.push(`Put B-roll over ${nameOf(video) || 'the first video'}`);
  // Something new made for a clip: a stand-in shot made for real, else a
  // still brought to life.
  const stock = edit.clips.find(
    (c) =>
      c.ov &&
      (c.kind === 'image' || c.kind === 'video') &&
      c.fit !== 'contain' &&
      !c.html &&
      isKit(c.asset),
  );
  const still = scenes.find((c) => c.kind === 'image');
  if (stock)
    out.push(
      `Make ${nameOf(stock) || 'the B-roll'} a shot made for this video`,
    );
  else if (still)
    out.push(`Turn ${nameOf(still) || 'the first picture'} into a video`);
  if (scenes.length > 1) out.push('A quick dissolve between every scene');
  if (!scenes.length) out.push('Make a video of what’s on the canvas');
  return out.slice(0, 4);
}

/** Whether reply `m`'s video edit was made in this edit (`a`, the host's
    agent: its node and `applied`, the last 20 marked on it), or marked on
    the reply itself (`made.edit`, server/chat.js chatMade). */
export const madeHere = (m, a) =>
  a.applied.includes(m.id) || m.made?.edit === a.node;
