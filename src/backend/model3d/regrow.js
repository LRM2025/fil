import { Box3, PropertyBinding, Quaternion, Vector3 } from 'three';

/* Regrow (Scene › Source): a model opened from a Three.js scene grown again
   from its page with other settings (pageRun.js runs it), the new growth
   put in place of the old as one step to undo, with what was changed by
   hand kept on the parts that still exist.

   Each part a page grew knows its place in the growth (`userData.grown`:
   its name and its parents', as a GLB keeps them: "Plant/Stem_3/Leaf_3"),
   and the model keeps each one as it was grown (fil.source.base: place,
   turn, size, material, shape). A part that differs from that was changed
   by hand: moved, turned or sized (the change is kept, added to where the
   new growth puts it), recoloured or refinished (those settings kept),
   hidden, renamed, reshaped or repainted (its own shape kept), or deleted
   (it stays gone). Parts that weren't grown (added by hand) stay as they
   are. A part keeps its id, so its states, interactions, timeline keys and
   motions go on working.

   A part made by code (the agent's do "build", Add › Make with code) keeps
   its code and settings the same way (`userData.build`: code, settings,
   values and its pieces as built, each piece's place `userData.built`), and
   is built again in place (rebuildStep): its pieces swapped as a regrow
   swaps a page's, the part itself where it was put. */

const san = (n) => PropertyBinding.sanitizeNodeName(String(n || ''));
/** Part `o`'s place in the growth under `root`: its name and its parents',
    a name its siblings had before it counted (Leaf, Leaf~2). */
export function pathOf(o, root) {
  const names = [];
  for (let x = o; x && x !== root; x = x.parent) {
    const n = san(x.name);
    let k = 1;
    for (const s of x.parent?.children || []) {
      if (s === x) break;
      if (san(s.name) === n) k++;
    }
    names.unshift(k > 1 ? `${n}~${k}` : n);
  }
  return names.join('/');
}
/** Every part under `root` marked with its place in the growth (`key`:
    grown for a page's, built for code's). */
export function markGrown(root, key = 'grown') {
  root.traverse((o) => {
    if (o !== root) o.userData[key] = pathOf(o, root);
  });
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const firstMat = (m) => (Array.isArray(m) ? m[0] : m);
/** What a material is, as compared: colour, roughness, metalness, glow, opacity. */
function matOf(m) {
  m = firstMat(m);
  if (!m) return null;
  return {
    c: m.color ? m.color.getHexString() : null,
    r: typeof m.roughness === 'number' ? r4(m.roughness) : null,
    mt: typeof m.metalness === 'number' ? r4(m.metalness) : null,
    e: m.emissive ? m.emissive.getHexString() : null,
    ei:
      typeof m.emissiveIntensity === 'number' ? r4(m.emissiveIntensity) : null,
    o: r4(m.opacity ?? 1),
  };
}
/** A shape's fingerprint: its points and a sum over the first of them. */
function shapeOf(g) {
  const a = g?.attributes?.position;
  if (!a) return null;
  let h = 0;
  for (let i = 0, n = Math.min(a.count, 256); i < n; i++)
    h += Math.abs(a.getX(i)) + Math.abs(a.getY(i)) + Math.abs(a.getZ(i));
  return [a.count, r4(h)];
}
/** Each grown part under `root` as grown: { path: { n, p, q, s, m, g } };
    with `key` built, the part itself too when it's a mesh ('.': m, g). */
export function baseOf(root, key = 'grown') {
  const out = {};
  if (key === 'built' && root.isMesh)
    out['.'] = { m: matOf(root.material), g: shapeOf(root.geometry) };
  root.traverse((o) => {
    const path = o.userData?.[key];
    if (!path || !o.visible) return;
    out[path] = {
      n: san(o.name),
      p: o.position.toArray().map(r4),
      q: o.quaternion.toArray().map(r4),
      s: o.scale.toArray().map(r4),
      ...(o.isMesh ? { m: matOf(o.material), g: shapeOf(o.geometry) } : {}),
    };
  });
  return out;
}

const near = (a, b, e = 2e-3) =>
  Array.isArray(b) &&
  a.length === b.length &&
  a.every((v, i) => Math.abs(v - b[i]) <= e);
const hexNear = (a, b) =>
  a === b ||
  (typeof a === 'string' &&
    typeof b === 'string' &&
    [0, 2, 4].every(
      (i) =>
        Math.abs(
          parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16),
        ) <= 2,
    ));
/** What was changed by hand on part `o`, grown as `b`: { moved, named,
    hidden, mat: { c, r, … }, shaped }. */
export function editsOf(o, b) {
  const e = {};
  if (!b) return e;
  const q = o.quaternion.toArray();
  // (A turn and its opposite quaternion are one turn.)
  const turned =
    !near(q, b.q) &&
    !near(
      q.map((v) => -v),
      b.q,
    );
  if (
    !near(o.position.toArray(), b.p) ||
    turned ||
    !near(o.scale.toArray(), b.s)
  )
    e.moved = true;
  // (A GLB loaded gives a name another part had a count: Post_1.)
  const n = san(o.name);
  if (n !== b.n && n.replace(/_\d+$/, '') !== b.n) e.named = true;
  if (!o.visible) e.hidden = true;
  if (o.isMesh && b.m) {
    const now = matOf(o.material) || {};
    const mat = {};
    for (const k of Object.keys(b.m))
      if (
        k === 'c' || k === 'e'
          ? !hexNear(now[k], b.m[k])
          : Math.abs((now[k] ?? 0) - (b.m[k] ?? 0)) > 2e-3
      )
        mat[k] = true;
    if (Object.keys(mat).length) e.mat = mat;
  }
  if (o.isMesh && b.g) {
    const s = shapeOf(o.geometry);
    if (
      !s ||
      s[0] !== b.g[0] ||
      Math.abs(s[1] - b.g[1]) > 1e-3 * Math.max(1, b.g[1])
    )
      e.shaped = true;
  }
  return e;
}
/** Material `m` (the new growth's) with what was set by hand on `was` (keys
    of `edits`, as matOf names them). */
function keptMaterial(m, was, edits) {
  const src = firstMat(was);
  const out = m.clone();
  if (edits.c && src?.color && out.color) out.color.copy(src.color);
  if (edits.r && 'roughness' in src && 'roughness' in out)
    out.roughness = src.roughness;
  if (edits.mt && 'metalness' in src && 'metalness' in out)
    out.metalness = src.metalness;
  if (edits.e && src?.emissive && out.emissive) out.emissive.copy(src.emissive);
  if (edits.ei && 'emissiveIntensity' in src && 'emissiveIntensity' in out)
    out.emissiveIntensity = src.emissiveIntensity;
  if (edits.o) {
    out.opacity = src.opacity;
    out.transparent = src.transparent;
  }
  return out;
}

/** Each part under `holder` with a place in its growth (`key`), by place;
    another part made by code inside it keeps its own pieces. */
function growthOf(holder, key) {
  const out = new Map();
  const walk = (o) => {
    for (const c of o.children) {
      if (c.userData?.[key]) out.set(c.userData[key], c);
      if (!(key === 'built' && c.userData?.build)) walk(c);
    }
  };
  walk(holder);
  return out;
}
/** New fids, unused in `scene`, for `parts` (theirs were a new growth's own). */
function freshIds(scene, parts) {
  const mine = new Set(parts);
  const taken = new Set();
  scene.traverse(
    (o) => !mine.has(o) && o.userData?.fid && taken.add(o.userData.fid),
  );
  let k = 1;
  for (const o of parts) {
    while (taken.has('p' + k)) k++;
    o.userData.fid = 'p' + k;
    taken.add('p' + k);
  }
}

/** The new growth `fresh` swapped in for the old under `holder` (each part
    marked with its place by `key`, `base` each as it was grown), as redo
    and undo; `at` is where each place's part is now. */
function swapGrowth(holder, fresh, key, base) {
  const now = growthOf(holder, key);
  const list = [];
  fresh.traverse((o) => o !== fresh && o.userData?.[key] && list.push(o));
  const freshPaths = new Set(list.map((o) => o.userData[key]));

  // What each change does, to undo and redo.
  const kept = []; // [o, before, after]
  const added = []; // [o, parent]
  const removed = []; // [o, parent, index]
  const moved = []; // [o, from, to]: a hand-made part whose grown parent went
  const at = new Map(); // path → the part it is now
  const snap = (o) => ({
    geometry: o.geometry,
    material: o.material,
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
    visible: o.visible,
    name: o.name,
    parent: o.parent,
  });
  const put = (o, v) => {
    if (o.isMesh) {
      o.geometry = v.geometry;
      o.material = v.material;
    }
    o.position.copy(v.p);
    o.quaternion.copy(v.q);
    o.scale.copy(v.s);
    o.visible = v.visible;
    o.name = v.name;
    if (o.parent !== v.parent) v.parent.add(o);
  };
  let edited = 0;
  for (const n of list) {
    const path = n.userData[key];
    const parentPath = path.includes('/')
      ? path.slice(0, path.lastIndexOf('/'))
      : '';
    const parent = parentPath ? at.get(parentPath) : holder;
    const old = now.get(path);
    // Gone by hand (or its parent is): it stays gone.
    if (!parent || (!old && base[path])) continue;
    if (old && !!old.isMesh === !!n.isMesh) {
      const b = base[path];
      const e = editsOf(old, b);
      if (Object.keys(e).length) edited++;
      const before = snap(old);
      const after = { ...before, parent };
      if (old.isMesh && !e.shaped) {
        after.geometry = n.geometry;
        after.material = e.mat
          ? keptMaterial(n.material, old.material, e.mat)
          : n.material;
      }
      if (e.moved && b) {
        // The hand's change, on top of where the new growth puts it.
        const bq = new Quaternion().fromArray(b.q);
        after.p = n.position
          .clone()
          .add(old.position.clone().sub(new Vector3().fromArray(b.p)));
        after.q = n.quaternion
          .clone()
          .multiply(bq.invert().multiply(old.quaternion.clone()));
        after.s = n.scale
          .clone()
          .multiply(
            new Vector3(
              old.scale.x / (b.s[0] || 1),
              old.scale.y / (b.s[1] || 1),
              old.scale.z / (b.s[2] || 1),
            ),
          );
      } else {
        after.p = n.position.clone();
        after.q = n.quaternion.clone();
        after.s = n.scale.clone();
      }
      after.visible = e.hidden ? false : n.visible;
      after.name = e.named ? old.name : n.name;
      kept.push([old, before, after]);
      at.set(path, old);
      continue;
    }
    // New in this growth: put in, without its children (each comes on its own).
    for (const c of [...n.children]) n.remove(c);
    added.push([n, parent]);
    at.set(path, n);
  }
  // Old grown parts the new growth hasn't: taken out, hand-made parts in
  // them kept by the nearest part that stays.
  const stay = new Set(kept.map(([o]) => o));
  const going = new Set();
  for (const [path, o] of now)
    if (!freshPaths.has(path) || !stay.has(o)) going.add(o);
  const stays = (o) => {
    for (let p = o.parent; p; p = p.parent) if (!going.has(p)) return p;
    return holder;
  };
  holder.traverse((o) => {
    if (o === holder || o.userData?.[key] || !o.parent || !going.has(o.parent))
      return;
    moved.push([o, o.parent, stays(o)]);
  });
  for (const o of going)
    if (!going.has(o.parent))
      removed.push([o, o.parent, o.parent.children.indexOf(o)]);

  const redo = () => {
    for (const [o, , to] of moved) to.attach(o);
    for (const [o] of removed) o.parent?.remove(o);
    for (const [o, , after] of kept) put(o, after);
    for (const [o, parent] of added) parent.add(o);
  };
  const undo = () => {
    for (const [o] of [...added].reverse()) o.parent?.remove(o);
    for (const [o, before] of [...kept].reverse()) put(o, before);
    for (const [o, parent, index] of [...removed].reverse()) {
      parent.add(o);
      // Back where it was among its siblings.
      const list = parent.children;
      list.splice(list.indexOf(o), 1);
      list.splice(Math.min(index, list.length), 0, o);
    }
    for (const [o, from] of [...moved].reverse()) from.attach(o);
  };
  // Counted as pieces: a mesh named as the piece it's in is that piece.
  const piece = (o, parent = o.parent) =>
    !(o.isMesh && parent && san(parent.name) === san(o.name));
  const count = (list) =>
    list.filter(([o, p]) => piece(o, p?.isObject3D ? p : undefined)).length;
  return {
    redo,
    undo,
    at,
    added: added.map(([o]) => o),
    counts: {
      kept: count(kept.map(([o, b]) => [o, b.parent])),
      added: count(added),
      removed: count(removed),
      edited,
    },
  };
}
/** What a regrow did, in words. */
const grownWords = (c, what = 'Regrown') =>
  `${what}: ${c.kept + c.added} part${c.kept + c.added === 1 ? '' : 's'}${c.added ? `, ${c.added} new` : ''}${c.removed ? `, ${c.removed} gone` : ''}${c.edited ? `; what you changed on ${c.edited === 1 ? 'one' : c.edited} kept` : ''}`;

/** The regrow op: the new growth `ctx.models.get(op.key)` ({ root, animations,
    source }) in place of the old growth under `ctx.root`. */
export function regrowStep(ctx, op) {
  const { root } = ctx;
  const got = ctx.models?.get(op.key);
  if (!got?.root) throw new Error('The new growth isn’t ready.');
  const fil = root.userData.fil || {};
  const swap = swapGrowth(root, got.root, 'grown', fil.source?.base || {});
  const { at } = swap;

  // The new growth's motion, on the parts it moves now.
  const anims = ctx.anims;
  const clipsWas = anims ? anims.current : null;
  let clipsNow = clipsWas;
  if (anims) {
    const loop = (got.animations || []).find((c) => c.name === 'Loop');
    const others = (clipsWas || []).filter((c) => c.name !== 'Loop');
    if (loop) {
      const byName = new Map();
      got.root.traverse((o) => o.userData?.grown && byName.set(o.name, o));
      const tracks = [];
      for (const t of loop.tracks) {
        const dot = t.name.lastIndexOf('.');
        const src =
          byName.get(t.name.slice(0, dot)) ||
          got.root.getObjectByProperty('uuid', t.name.slice(0, dot));
        const to = src && at.get(src.userData.grown);
        if (!to) continue;
        const c = t.clone();
        c.name = to.uuid + t.name.slice(dot);
        tracks.push(c);
      }
      const clip = loop.clone();
      clip.tracks = tracks;
      clipsNow = tracks.length ? [...others, clip] : others;
    } else clipsNow = others;
  }
  const filWas = root.userData.fil;
  const filNow = {
    ...fil,
    source: { ...(fil.source || {}), ...(got.source || {}) },
  };

  const redo = () => {
    swap.redo();
    if (anims) anims.current = clipsNow;
    root.userData.fil = filNow;
  };
  const undo = () => {
    swap.undo();
    if (anims) anims.current = clipsWas;
    root.userData.fil = filWas;
  };
  redo();
  freshIds(root, swap.added);
  return {
    undo,
    redo,
    ids: [],
    regrown: swap.counts,
    fact: grownWords(swap.counts),
  };
}

/** The rebuild op: part `op.id`, made by code, built again from what
    `ctx.models.get(op.key)` holds ({ obj: what the code built, its pieces
    marked built; build: the part's new code, settings, values and base}),
    where it was put, at the size it was put at, its lowest point kept
    where it was when it stands in the scene. */
export function rebuildStep(ctx, op) {
  const { root } = ctx;
  const got = ctx.models?.get(op.key);
  if (!got?.obj || !got.build) throw new Error('The new build isn’t ready.');
  let part = null;
  root.traverse((o) => !part && o.userData?.fid === op.id && (part = o));
  if (!part) throw new Error(`There’s no part ${op.id}.`);
  const was = part.userData.build;
  if (!was) throw new Error(`${part.name || op.id} wasn’t made by code.`);
  const fresh = got.obj;
  const parent = part.parent;
  const standing = parent === root;
  const lowest = (o) => {
    root.updateMatrixWorld(true);
    const b = new Box3().setFromObject(o);
    return b.isEmpty() ? null : b.min.y;
  };
  const from = lowest(part);
  let swap;
  let self = part;
  if (!!part.isMesh !== !!fresh.isMesh) {
    // One mesh then and pieces now (or the other way): the part itself
    // made anew, keeping its id, place, name and the parts put in it.
    const index = parent.children.indexOf(part);
    fresh.position.copy(part.position);
    fresh.quaternion.copy(part.quaternion);
    fresh.scale.copy(part.scale);
    fresh.name = part.name;
    fresh.visible = part.visible;
    fresh.userData = {
      ...part.userData,
      ...fresh.userData,
      fid: part.userData.fid,
    };
    const own = part.children.filter((c) => !c.userData?.built);
    self = fresh;
    swap = {
      redo: () => {
        parent.remove(part);
        parent.add(fresh);
        const list = parent.children;
        list.splice(list.indexOf(fresh), 1);
        list.splice(Math.min(index, list.length), 0, fresh);
        for (const c of own) fresh.attach(c);
      },
      undo: () => {
        for (const c of own) part.attach(c);
        parent.remove(fresh);
        parent.add(part);
        const list = parent.children;
        list.splice(list.indexOf(part), 1);
        list.splice(Math.min(index, list.length), 0, part);
      },
      added: [],
      counts: { kept: 0, added: 1, removed: 1, edited: 0 },
    };
    const inside = [];
    fresh.traverse((o) => o !== fresh && o.userData?.built && inside.push(o));
    swap.added = inside;
  } else {
    swap = swapGrowth(part, fresh, 'built', was.base || {});
    if (part.isMesh) {
      // The part's own surface, as its pieces' are.
      const e = editsOf(part, {
        ...(was.base?.['.'] || {}),
        n: san(part.name),
        p: part.position.toArray(),
        q: part.quaternion.toArray(),
        s: part.scale.toArray(),
      });
      const before = { geometry: part.geometry, material: part.material };
      const after = {
        geometry: e.shaped ? part.geometry : fresh.geometry,
        material: e.mat
          ? keptMaterial(fresh.material, part.material, e.mat)
          : fresh.material,
      };
      const inner = swap;
      swap = {
        ...inner,
        redo: () => {
          inner.redo();
          part.geometry = after.geometry;
          part.material = after.material;
        },
        undo: () => {
          part.geometry = before.geometry;
          part.material = before.material;
          inner.undo();
        },
        counts: {
          ...inner.counts,
          edited: inner.counts.edited + (Object.keys(e).length ? 1 : 0),
        },
      };
    }
  }
  const buildWas = was;
  const buildNow = got.build;
  const yWas = self === part ? part.position.y : fresh.position.y;
  let yNow = yWas;
  const redo = () => {
    swap.redo();
    self.userData.build = buildNow;
    self.position.y = yNow;
  };
  const undo = () => {
    self.position.y = yWas;
    self.userData.build = buildWas;
    swap.undo();
  };
  redo();
  // Standing on something, it stays standing there as it grows or shrinks.
  const to = lowest(self);
  if (standing && from !== null && to !== null && Math.abs(to - from) > 1e-6) {
    const s = parent.getWorldScale(new Vector3()).y || 1;
    yNow = yWas + (from - to) / s;
    self.position.y = yNow;
  }
  freshIds(root, swap.added);
  return {
    undo,
    redo,
    ids: [self.userData.fid],
    rebuilt: swap.counts,
    fact: grownWords(swap.counts, `${self.name || 'It'} built again`),
  };
}
