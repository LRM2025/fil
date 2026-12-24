import * as E from './edit.js';

/* An HTML scene expanded into its layers right on the timeline (the
   twirl at the start of its clip, Timeline.jsx), as a precomp is twirled
   open, and collapsed back to the one clip. Expanded, it's Open as
   layers' group (sceneLayers.js withLayers) tied to its scene: the group
   names the scene (`of`), keeps what the scene was before (`was`: its
   `h`, and its place, size and animations, now the group's) and a print
   of its layers as they were read (`sig`). Collapsed while its layers are
   as they were read, it's the one scene again: the layers, their lanes
   and the group go, and the scene draws all of itself. Collapsed once one
   has been changed (moved, retimed, restyled, a word rewritten, one
   deleted), the changes are kept: the layers stay, drawing as they do,
   and the timeline folds them into one bar on the scene's lane (`shut`)
   until it's expanded again, or its changes are dropped (unfold). */

const r3 = (n) => Math.round(n * 1000) / 1000;

/** Scene clip `c`'s group of layers when it's expanded (or group `c`
    itself, when it's one), else null. */
export function tieOf(edit, c) {
  if (!c) return null;
  if (c.kind === 'group')
    return c.of && E.clipOf(edit, c.of)?.grp === c.id ? c : null;
  const g = c.grp ? E.groupOf(edit, c) : null;
  return g?.of === c.id ? g : null;
}

/** Whether clip `c` can be expanded into its layers: an HTML scene. */
export const canExpand = (c) =>
  !!(c && c.kind === 'video' && c.html && c.asset);

// A value as text, its keys in order, so the same clip reads the same.
const stable = (v) =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .filter((k) => v[k] !== undefined)
          .sort()
          .map((k) => JSON.stringify(k) + ':' + stable(v[k]))
          .join(',')}}`
      : JSON.stringify(v);
const hash = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};
const omit = (o, keys) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const LAYER_OWN = ['id', 'grp', 'at', 'track'],
  GROUP_OWN = [
    'id',
    'kind',
    'at',
    'dur',
    'track',
    'name',
    'of',
    'sig',
    'was',
    'shut',
  ];

/** A print of group `g`'s layers and its own place and moves, about its
    scene: the same while none has been changed. Read as the node keeps
    them (E.packClip), so it holds once saved and read again, times from
    the scene's start and lanes by their order, so a copy whose layers
    land on lanes in the same order prints the same. */
export function foldSig(edit, g) {
  const s = g && E.clipOf(edit, g.of);
  if (!s) return '';
  const S = E.packClip(s);
  const layers = E.membersOf(edit, g.id).filter((c) => c.id !== s.id);
  const ix = (id) => edit.tracks.findIndex((t) => t.id === id);
  const lanes = [...new Set(layers.map((c) => c.track))].sort(
    (a, b) => ix(a) - ix(b),
  );
  const rows = layers
    .map((c) => {
      const p = E.packClip(c);
      return stable([
        r3(p.at - S.at),
        lanes.indexOf(c.track),
        omit(p, LAYER_OWN),
      ]);
    })
    .sort();
  const G = E.packClip(g);
  return hash(
    stable([
      rows,
      r3(G.at - S.at),
      omit(G, GROUP_OWN),
      [S.dur, S.in ?? 0, S.speed ?? 1],
    ]),
  );
}

/** Edit `edit` with group `gid` tied to scene clip `scene`, which was
    `was` before it was expanded ({ h, pose }), printed as it is now. */
export function tie(edit, gid, scene, was) {
  const e = E.patchClip(edit, gid, {
    of: scene,
    ...(was?.h || was?.pose ? { was } : {}),
  });
  return E.patchClip(e, gid, { sig: foldSig(e, E.clipOf(e, gid)) });
}

/** Whether a layer of tied group `g` (or the group itself) has been
    changed since its scene was expanded. */
export const changed = (edit, g) => !g?.sig || foldSig(edit, g) !== g.sig;

/** Edit `edit` with tied group `gid` folded back into its scene: the
    layers, the group and the lanes left empty gone, the scene drawing all
    of itself again in its own place, size and animations (as `was` kept
    them). Its words, colours and fonts stay as they are now. */
export function unfold(edit, gid) {
  const g = E.clipOf(edit, gid);
  const s = g?.kind === 'group' && E.clipOf(edit, g.of);
  if (!s || s.grp !== g.id) return edit;
  // (Its layers, those of the groups made in it too.)
  const gone = new Set(E.withMembers(edit, [g.id]));
  gone.delete(s.id);
  const { grp: _g, ...scene } = s;
  const html = { ...(s.html || {}) };
  if (g.was?.h?.length) html.h = g.was.h;
  else delete html.h;
  Object.assign(scene, { html }, g.was?.pose || {});
  // (The lanes only they were on go with them, so the edit's own lanes are
  // as they were before.)
  const clips = edit.clips
    .filter((c) => !gone.has(c.id))
    .map((c) => (c.id === s.id ? scene : c));
  const used = new Set(clips.map((c) => c.track)),
    theirs = new Set(
      edit.clips.filter((c) => gone.has(c.id)).map((c) => c.track),
    );
  return E.tidyLanes({
    ...edit,
    tracks: edit.tracks.filter((t) => used.has(t.id) || !theirs.has(t.id)),
    clips,
  });
}

/** Edit `edit` with tied group `gid` folded on the timeline (`on`) or
    open. */
export function shut(edit, gid, on) {
  const g = E.clipOf(edit, gid);
  if (!g || !!g.shut === !!on) return edit;
  const { shut: _s, ...rest } = g;
  return {
    ...edit,
    clips: edit.clips.map((c) =>
      c.id === gid ? (on ? { ...rest, shut: true } : rest) : c,
    ),
  };
}

/** Collapsing tied group `gid`: back to its scene when nothing in it has
    been changed, else folded with its changes kept. { edit, kept }. */
export function collapse(edit, gid) {
  const g = E.clipOf(edit, gid);
  if (!tieOf(edit, g)) return { edit, kept: false };
  if (!changed(edit, g)) return { edit: unfold(edit, gid), kept: false };
  return { edit: shut(edit, gid, true), kept: true };
}

/** What the timeline folds away while `sel` is picked: `hidden`, the
    ids of clips it doesn't draw (a collapsed group and its layers, its
    scene too), and `bars`, each collapsed group drawn as its scene on the
    scene's lane (lane id → [{ g, s }]). One with any of its clips picked
    (on the frame) shows open while it is. */
export function foldsOf(edit, sel = []) {
  const hidden = new Set(),
    bars = new Map();
  if (!edit.clips.some((c) => c.shut)) return { hidden, bars };
  const picked = new Set(sel);
  for (const g of edit.clips) {
    if (g.kind !== 'group' || !g.shut || !tieOf(edit, g)) continue;
    const members = E.withMembers(edit, [g.id])
      .filter((id) => id !== g.id)
      .map((id) => E.clipOf(edit, id));
    if (members.some((c) => picked.has(c.id))) continue;
    const s = E.clipOf(edit, g.of);
    hidden.add(g.id);
    for (const c of members) hidden.add(c.id);
    bars.set(s.track, [...(bars.get(s.track) || []), { g, s }]);
  }
  return { hidden, bars };
}
