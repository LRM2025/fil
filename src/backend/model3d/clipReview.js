import { Vector3 } from 'three';
import { boneRoles } from './bones.js';
import { poser } from './overlaps.js';
import { poseOf, setPose } from './pose.js';

/* Every clip played and looked at (Motion › Review every clip, the agent's
   review_clips): each clip held at a few fixed moments, drawn from one
   fixed camera beside its concept (ModelEditor's clipReview), with what
   goes wrong in it measured: where it goes through itself or the floor
   (overlaps.js) and where it stretches out of shape (here: cloth, hair or
   armour pulled long as a sit bends the hips). Artists play each clip in a
   review scene with the concept pinned, so drift shows at once. */

/** The moments of a clip each review shows, as shares of it: uneven, so a
    swing shows and a loop's two ends aren't one picture twice. */
export const REVIEW_AT = [0.06, 0.3, 0.5, 0.7, 0.92];
/** At most this many clips in one review picture. */
export const REVIEW_CLIPS_MOST = 6;
/** A part that stretches this much is said. */
export const STRETCH_SAY = 0.3;
/** At most this many of each kind of problem are said for a clip, the worst. */
export const SAY_MOST = 3;

const ROLE_WORDS = {
  hips: 'the hips',
  spine: 'the waist',
  chest: 'the chest',
  neck: 'the neck',
  head: 'the head',
};
/** A body role in words: "the left upper arm". */
export const roleWords = (role) =>
  ROLE_WORDS[role] ||
  (role === 'body'
    ? 'the body'
    : 'the ' + role.replace(/([A-Z])/g, ' $1').toLowerCase());

/** The edges of a character's skinned meshes measured for stretch, each
    under the body role of the bone that moves its first point most (a bone
    with no role, such as a cape's or a twist bone, counts as the nearest
    one above it that has one), at most `most` of them spread evenly:
    [{ mesh, a, b, role }]. */
export function stretchEdges(root, most = 8000) {
  const meshes = [];
  root.traverseVisible(
    (o) =>
      o.isSkinnedMesh &&
      o.skeleton &&
      o.geometry?.attributes?.skinIndex &&
      meshes.push(o),
  );
  if (!meshes.length) return [];
  const bones = [...new Set(meshes.flatMap((m) => m.skeleton.bones))];
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const roleOf = new Map(
    Object.entries(roles).map(([role, name]) => [name, role]),
  );
  const climb = (b) => {
    for (let x = b; x; x = x.parent)
      if (x.isBone && roleOf.has(x.name)) return roleOf.get(x.name);
    return 'body';
  };
  const tris = meshes.reduce(
    (n, m) =>
      n +
      (m.geometry.index
        ? m.geometry.index.count
        : m.geometry.attributes.position.count) /
        3,
    0,
  );
  const step = Math.max(1, Math.ceil((tris * 2) / most));
  const out = [];
  for (const m of meshes) {
    const g = m.geometry;
    const idx = g.index;
    const n = (idx ? idx.count : g.attributes.position.count) / 3;
    const si = g.attributes.skinIndex,
      sw = g.attributes.skinWeight;
    const strongest = (v) => {
      let best = 0,
        w = -1;
      for (let k = 0; k < 4; k++) {
        const x = sw.getComponent(v, k);
        if (x > w) ((w = x), (best = si.getComponent(v, k)));
      }
      return m.skeleton.bones[best];
    };
    for (let t = 0; t < n; t += step) {
      const v = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
      const role = climb(strongest(v[0]));
      out.push(
        { mesh: m, a: v[0], b: v[1], role },
        { mesh: m, a: v[1], b: v[2], role },
      );
    }
  }
  return out;
}

/** How far each of `edges` (stretchEdges') reaches as the model stands. */
function lengthsNow(edges) {
  const A = new Vector3(),
    B = new Vector3();
  return edges.map((e) =>
    e.mesh
      .getVertexPosition(e.a, A)
      .distanceTo(e.mesh.getVertexPosition(e.b, B)),
  );
}

/** Where `clip` pulls the model out of shape: for each body role, the
    95th percentile of how much its edges stretch or shrink against the
    model as it stands (|length ÷ standing − 1|), at the worst of `at`'s
    moments, those past STRETCH_SAY, the worst first: [{ role, stretch,
    at }] (seconds). The pose it stood in is put back. */
export function clipStretch(
  root,
  clip,
  { edges = stretchEdges(root), at = REVIEW_AT } = {},
) {
  if (!edges.length || !clip) return [];
  const pose = poseOf(root);
  root.updateMatrixWorld(true);
  const rest = lengthsNow(edges);
  // Slivers (an edge far shorter than most) turn a tiny move into a big
  // share: left out.
  const sorted = rest.filter((x) => x > 0).sort((a, b) => a - b);
  const least = (sorted[sorted.length >> 1] || 0) * 0.3;
  const play = poser(root, clip);
  const worst = {};
  try {
    for (const share of at) {
      const t = clip.duration * share;
      play.at(t);
      const now = lengthsNow(edges);
      const by = {};
      edges.forEach((e, i) => {
        if (rest[i] < 1e-7 || rest[i] < least) return;
        (by[e.role] ||= []).push(Math.abs(now[i] / rest[i] - 1));
      });
      for (const [role, list] of Object.entries(by)) {
        if (list.length < 12) continue;
        list.sort((x, y) => x - y);
        const p95 =
          list[Math.min(list.length - 1, Math.floor(list.length * 0.95))];
        if (!worst[role] || p95 > worst[role].stretch)
          worst[role] = { role, stretch: p95, at: t };
      }
    }
  } finally {
    play.stop();
    setPose(root, pose);
    root.updateMatrixWorld(true);
  }
  return Object.values(worst)
    .filter((w) => w.stretch >= STRETCH_SAY)
    .map((w) => ({
      role: w.role,
      stretch: Math.round(w.stretch * 100) / 100,
      at: Math.round(w.at * 100) / 100,
    }))
    .sort((a, b) => b.stretch - a.stretch)
    .slice(0, SAY_MOST);
}

/** A stretch in words: "what moves with the hips stretches 52% out of shape at 1.2 s". */
export const stretchWords = (s) =>
  `what moves with ${roleWords(s.role)} stretches ${Math.round(s.stretch * 100)}% out of shape at ${s.at} s`;

/** Whether a moment `t` (seconds) of a clip `dur` long is near one of its
    problems (an overlap's span or a stretch's moment): its frame is marked. */
export function frameMarked(t, dur, { overlaps = [], stretch = [] } = {}) {
  const near = Math.max(0.08, dur * 0.08);
  return (
    overlaps.some((o) => t >= o.from - near && t <= o.to + near) ||
    stretch.some((s) => Math.abs(t - s.at) <= near)
  );
}

/** The review picture (in the page): `rows` ({ name, seconds, frames:
    [{ t, img, marked }], issues }) of frames from one fixed camera, the
    concept's view from that side (`concept`, an image or null) at the
    left. A JPEG, `width` wide. */
export async function clipSheet(
  rows,
  concept = null,
  { width = 1280, label = 'Concept' } = {},
) {
  const left = concept ? 220 : 0;
  const per = REVIEW_AT.length;
  const cell = Math.floor((width - left - 16) / per);
  const head = 26;
  const rowH = head + cell;
  const height = Math.max(rows.length * rowH + 12, concept ? 320 : 0);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e8e6';
  g.fillRect(0, 0, width, height);
  g.textBaseline = 'middle';
  if (concept) {
    const h = Math.min(height - 48, 520);
    const k = Math.min((left - 24) / concept.width, h / concept.height);
    const w = concept.width * k;
    g.drawImage(concept, (left - w) / 2, 14, w, concept.height * k);
    g.fillStyle = '#1d1d1f';
    g.font = '600 14px -apple-system, "SF Pro Text", system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(label, left / 2, 14 + concept.height * k + 16);
    g.fillStyle = 'rgba(0,0,0,0.1)';
    g.fillRect(left - 1, 0, 1, height);
  }
  rows.forEach((r, i) => {
    const y = 6 + i * rowH;
    g.textAlign = 'left';
    g.fillStyle = '#1d1d1f';
    g.font = '600 14px -apple-system, "SF Pro Text", system-ui, sans-serif';
    g.fillText(`${r.name} · ${i + 1}/${rows.length}`, left + 12, y + head / 2);
    g.font = '500 12px -apple-system, "SF Pro Text", system-ui, sans-serif';
    g.fillStyle = r.issues ? '#c4302b' : '#3a7d44';
    g.textAlign = 'right';
    g.fillText(
      r.issues ? `${r.issues} found` : 'Nothing found',
      width - 12,
      y + head / 2,
    );
    r.frames.forEach((f, j) => {
      const x = left + 8 + j * cell;
      if (f.img) g.drawImage(f.img, x + 2, y + head, cell - 4, cell - 4);
      if (f.marked) {
        g.strokeStyle = '#e5484d';
        g.lineWidth = 3;
        g.strokeRect(x + 3.5, y + head + 1.5, cell - 7, cell - 7);
      }
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.font = '500 11px -apple-system, "SF Pro Text", system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(`${f.t.toFixed(2)} s`, x + 8, y + head + cell - 14);
    });
  });
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.84));
}
