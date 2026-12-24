import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
} from 'three';
import {
  normalParticles,
  particleCount,
  particleLongest,
} from './particleKinds.js';
import { columnsOf, createSim, STEP } from './particleSim.js';

/* Particles drawn (particleKinds.js says what they are, particleSim.js moves
   them). Each emitter is one mesh of quads drawn at once, beside the model
   and never in it: it isn't saved, picked, measured or restyled. It draws
   only as itself: the passes that draw the whole scene again in another
   material (depth, normals, a wireframe) skip it. */

const VERTEX = `
attribute vec3 iPos;
attribute vec4 iCol;
attribute vec3 iVel;
attribute vec3 iAux;
uniform float uStretch;
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
varying float vShade;
void main() {
  vUv = position.xy;
  vCol = iCol;
  vSeed = iAux.z;
  vShade = 1.0;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vec2 c = position.xy;
#ifdef FIL_LINE
  // Along the way it's flying, as seen: longer the faster.
  vec2 d = (modelViewMatrix * vec4(iVel, 0.0)).xy;
  float l = length(d);
  vec2 dir = l > 1e-5 ? d / l : vec2(0.0, 1.0);
  // (Never wider than a line, or a large one would draw a blurred square.)
  float len = max(iAux.x, l * uStretch / 60.0);
  mv.xy += dir * c.y * len + vec2(-dir.y, dir.x) * c.x * min(iAux.x, len * 0.22);
#elif defined(FIL_TUMBLE)
  // A flat piece turning in the air: two turns, one its own.
  float a = iAux.y;
  float b = iAux.y * 0.7 + iAux.z * 3.0;
  vec3 q = vec3(c.x, c.y * 0.6, 0.0);
  q = vec3(q.x, q.y * cos(a), q.y * sin(a));
  q = vec3(q.x * cos(b) + q.z * sin(b), q.y, q.z * cos(b) - q.x * sin(b));
  vShade = 0.55 + 0.45 * abs(cos(a) * cos(b));
  mv.xyz += q * iAux.x;
#else
  float s = sin(iAux.y);
  float k = cos(iAux.y);
  mv.xy += vec2(k * c.x - s * c.y, s * c.x + k * c.y) * iAux.x;
#endif
  gl_Position = projectionMatrix * mv;
}`;

const SHAPES = {
  soft: 'float a = max(0.0, 1.0 - r); a = a * a;',
  dot: 'float a = 1.0 - smoothstep(0.8, 1.0, r);',
  square:
    'float e = max(abs(vUv.x), abs(vUv.y)); float a = 1.0 - smoothstep(0.86, 1.0, e);',
  star: 'vec2 q = abs(vUv); float e = sqrt(q.x) + sqrt(q.y); float a = 1.0 - smoothstep(0.5, 1.0, e); a += max(0.0, 1.0 - r * 2.2) * 0.8;',
  ring: 'float a = 1.0 - smoothstep(0.1, 0.24, abs(r - 0.76));',
  spark:
    'float a = max(0.0, 1.0 - abs(vUv.x)) * (1.0 - smoothstep(0.1, 1.0, abs(vUv.y)));',
  drop: 'float a = max(0.0, 1.0 - abs(vUv.x) * abs(vUv.x)) * (1.0 - smoothstep(0.1, 1.0, abs(vUv.y)));',
  smoke: `vec2 q = vUv * 1.6 + vSeed * 3.0;
  float n = sin(q.x * 2.1 + sin(q.y * 1.7)) + sin(q.y * 2.6 + sin(q.x * 3.1 + vSeed)) * 0.6 + sin((q.x + q.y) * 4.3) * 0.25;
  float a = 1.0 - smoothstep(0.15, 1.0, r + n * 0.16); a = a * a;`,
  flake: `vec2 q = vUv;
  float d = min(abs(q.y), min(abs(q.x * 0.866 + q.y * 0.5), abs(q.x * 0.866 - q.y * 0.5)));
  float a = (1.0 - smoothstep(0.04, 0.16, d)) * (1.0 - smoothstep(0.5, 0.95, r)) * 0.5;
  a = max(a, 1.0 - smoothstep(0.08, 0.46, r));`,
  confetti: 'float a = 1.0;',
  bubble: `float a = smoothstep(0.7, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r)) * 0.8 + 0.05 * (1.0 - smoothstep(0.95, 1.0, r));
  a += (1.0 - smoothstep(0.0, 0.28, length(vUv - vec2(-0.36, 0.38)))) * 0.9;`,
};

const fragmentOf = (look) => `
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
varying float vShade;
void main() {
  float r = length(vUv);
  ${SHAPES[look] || SHAPES.soft}
  if (a * vCol.a <= 0.002) discard;
  float k = vCol.a * clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(vCol.rgb * vShade, k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#ifdef FIL_GLOW
  // Light added, what's behind it covered a little: it glows on a dark
  // background, and still shows its colour on a light one (added alone,
  // white). Faded after its colour's made ready for the screen, or the many
  // faint ones of a fire add up to far too much.
  gl_FragColor = vec4(gl_FragColor.rgb * k, k * 0.86);
#endif
}`;

/** Particles `spec`'s material: another look is another program. */
const materialOf = (spec) =>
  new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: fragmentOf(spec.look),
    uniforms: { uStretch: { value: spec.stretch } },
    transparent: true,
    depthWrite: false,
    // (A piece turning over, a line along the way it flies: either face.)
    side: DoubleSide,
    ...(spec.blend === 'add'
      ? {
          blending: CustomBlending,
          blendEquation: AddEquation,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
          blendSrcAlpha: OneFactor,
          blendDstAlpha: OneMinusSrcAlphaFactor,
        }
      : { blending: NormalBlending }),
    defines: {
      ...(spec.blend === 'add' ? { FIL_GLOW: 1 } : {}),
      ...(spec.look === 'spark' || spec.look === 'drop' ? { FIL_LINE: 1 } : {}),
      ...(spec.look === 'confetti' ? { FIL_TUMBLE: 1 } : {}),
    },
  });

// A quad, each corner -1 to 1.
const CORNERS = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
const FACES = [0, 1, 2, 0, 2, 3];

/** Where particles can leave a part's surface: its meshes' faces, each as
    likely as its share of the area. */
function surfaceOf(part) {
  const meshes = [];
  part.traverse((o) => {
    if (o.isMesh && o.geometry?.attributes?.position && !o.userData?.letterOf)
      meshes.push(o);
  });
  const faces = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let total = 0;
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const count = idx ? idx.count / 3 : pos.count / 3;
    // (A dense mesh: enough of its faces, evenly through it.)
    const by = Math.max(1, Math.floor(count / 4000));
    for (let f = 0; f < count; f += by) {
      const i0 = idx ? idx.getX(f * 3) : f * 3;
      const i1 = idx ? idx.getX(f * 3 + 1) : f * 3 + 1;
      const i2 = idx ? idx.getX(f * 3 + 2) : f * 3 + 2;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      const area = b.sub(a).cross(c.sub(a)).length();
      if (!(area > 0)) continue;
      total += area;
      faces.push({ m, i0, i1, i2, upTo: total });
    }
  }
  return faces.length ? { faces, total } : null;
}

/** The particles on model `root`'s parts: { tick(dt), start(), play(part,
    mode), set(list), at(t, { cues, timeline }), show(), stop(), away(on),
    dispose(), parts, emitters() }. `scale`: how many of them a device draws (a
    phone's half); `edit`: as the editor keeps them, a change played at once. */
export function createParticles(root, { scale = 1, edit = false } = {}) {
  const emitters = new Map();
  const holder = new Group();
  holder.name = 'Particles';
  const inverse = new Matrix4();
  const matrix = new Matrix4();
  const A = new Vector3();
  const B = new Vector3();
  const C = new Vector3();
  const N = new Vector3();
  let lastRaw;
  let idle = false;
  let parts = new Map();
  let floorY = null;
  let fresh = false;

  const attached = (o) => {
    for (let x = o; x; x = x.parent) if (x === root) return true;
    return false;
  };
  const shows = (o) => {
    for (let x = o; x && x !== root; x = x.parent) if (!x.visible) return false;
    return true;
  };
  /** The floor they land on: under everything drawn. */
  const floor = () => {
    if (floorY !== null) return floorY;
    let low = Infinity;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position || !o.visible) return;
      o.geometry.computeBoundingBox?.();
      const bb = o.geometry.boundingBox;
      if (!bb) return;
      o.updateWorldMatrix(true, false);
      low = Math.min(
        low,
        A.copy(bb.min).applyMatrix4(o.matrixWorld).y,
        A.copy(bb.max).applyMatrix4(o.matrixWorld).y,
      );
    });
    floorY = low === Infinity ? 0 : low;
    return floorY;
  };

  /* What particles that hit parts meet: every part drawn, as it stands (an
     emitter, a physics area and the particles themselves aside), in
     columns (columnsOf), made again when one moves, looked at once a second
     at most. */
  let solid = null;
  let solidAt = -Infinity;
  let solidKey = '';
  const solids = () => {
    const now =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (solid !== null && now - solidAt < 1000) return solid || null;
    solidAt = now;
    const areas = root.userData?.fil?.physics?.bodies || {};
    const meshes = [];
    const skip = (o) => {
      for (let x = o; x && x !== root; x = x.parent)
        if (
          x.userData?.emitter ||
          areas[x.userData?.fid]?.body === 'area' ||
          x.userData?.helper
        )
          return true;
      return false;
    };
    root.updateWorldMatrix(true, true);
    root.traverseVisible(
      (o) =>
        o.isMesh &&
        !o.isInstancedMesh &&
        o.geometry?.attributes?.position &&
        !skip(o) &&
        meshes.push(o),
    );
    holder.updateWorldMatrix(true, false);
    const key =
      meshes
        .map(
          (m) =>
            `${m.id}:${m.geometry.id}:${m.matrixWorld.elements.map((v) => v.toFixed(4)).join(',')}`,
        )
        .join('|') + `|${holder.matrixWorld.elements.join(',')}`;
    if (solid !== null && key === solidKey) return solid || null;
    solidKey = key;
    inverse.copy(holder.matrixWorld).invert();
    const tris = [];
    for (const m of meshes) {
      const pos = m.geometry.attributes.position;
      const idx = m.geometry.index;
      const count = Math.floor((idx ? idx.count : pos.count) / 3);
      matrix.multiplyMatrices(inverse, m.matrixWorld);
      for (let f = 0; f < count; f++)
        for (let k = 0; k < 3; k++) {
          m.getVertexPosition(idx ? idx.getX(f * 3 + k) : f * 3 + k, A);
          A.applyMatrix4(matrix);
          tris.push(A.x, A.y, A.z);
        }
    }
    solid = columnsOf(tris) || false;
    return solid || null;
  };

  const make = (id, part, spec) => {
    const material = materialOf(spec);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(CORNERS, 3));
    geometry.setIndex(FACES);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    // After what else is see-through (a backdrop's ground would draw over them).
    mesh.renderOrder = 20;
    mesh.raycast = () => {};
    mesh.name = `Particles ${id}`;
    const E = {
      id,
      part,
      spec,
      key: JSON.stringify(spec),
      look: spec.look,
      geometry,
      material,
      mesh,
      count: 0,
      acc: 0,
      wait: null,
      driven: false,
      surface: undefined,
      forceParts: [],
    };
    // Only as itself: another pass's material draws none of it.
    mesh.onBeforeRender = (r, s, c, g, used) => {
      g.instanceCount = used === E.material ? E.count : 0;
    };
    size(E);
    E.sim = createSim(
      spec,
      {
        matrix: () => {
          if (!E.part || !attached(E.part) || !shows(E.part)) return null;
          E.part.updateWorldMatrix(true, false);
          holder.updateWorldMatrix(true, false);
          inverse.copy(holder.matrixWorld).invert();
          return matrix.multiplyMatrices(inverse, E.part.matrixWorld).elements;
        },
        sample: (k, out, r) => {
          if (E.surface === undefined) E.surface = surfaceOf(E.part);
          const S = E.surface;
          if (!S) return false;
          // (Halving down the list to the face at that share of the area.)
          const want = ((k * 0.61803398875 + r) % 1) * S.total;
          let lo = 0;
          let hi = S.faces.length - 1;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (S.faces[mid].upTo < want) lo = mid + 1;
            else hi = mid;
          }
          const F = S.faces[lo];
          // As the mesh is posed now (a skinned one moves under its bones).
          F.m.getVertexPosition(F.i0, A);
          F.m.getVertexPosition(F.i1, B);
          F.m.getVertexPosition(F.i2, C);
          const u = (k * 0.7548776662 + r * 7.1) % 1;
          const v = (k * 0.569840291 + r * 3.3) % 1;
          const [s, t] = u + v > 1 ? [1 - u, 1 - v] : [u, v];
          N.copy(B).sub(A).cross(C.clone().sub(A));
          const px = A.x + (B.x - A.x) * s + (C.x - A.x) * t;
          const py = A.y + (B.y - A.y) * s + (C.y - A.y) * t;
          const pz = A.z + (B.z - A.z) * s + (C.z - A.z) * t;
          F.m.updateWorldMatrix(true, false);
          holder.updateWorldMatrix(true, false);
          inverse.copy(holder.matrixWorld).invert();
          matrix.multiplyMatrices(inverse, F.m.matrixWorld);
          A.set(px, py, pz).applyMatrix4(matrix);
          N.transformDirection(matrix);
          out.x = A.x;
          out.y = A.y;
          out.z = A.z;
          out.nx = N.x;
          out.ny = N.y;
          out.nz = N.z;
          return true;
        },
        force: (i, out) => {
          const F = E.spec.forces[i];
          const o = F?.part ? parts.get(F.part) : E.part;
          if (!o || !attached(o)) return false;
          o.updateWorldMatrix(true, false);
          holder.updateWorldMatrix(true, false);
          inverse.copy(holder.matrixWorld).invert();
          A.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inverse);
          out.x = A.x;
          out.y = A.y;
          out.z = A.z;
          return true;
        },
        floor,
        solids,
      },
      { scale },
    );
    holder.add(mesh);
    return E;
  };
  const size = (E) => {
    const cap = particleCount(E.spec, scale);
    if (E.capacity === cap) return;
    E.capacity = cap;
    const add = (name, n) => {
      const a = new InstancedBufferAttribute(new Float32Array(cap * n), n);
      a.setUsage(DynamicDrawUsage);
      E.geometry.setAttribute(name, a);
      return a;
    };
    E.pos = add('iPos', 3);
    E.col = add('iCol', 4);
    E.vel = add('iVel', 3);
    E.aux = add('iAux', 3);
  };
  const remove = (E) => {
    holder.remove(E.mesh);
    E.geometry.dispose();
    E.material.dispose();
    emitters.delete(E.id);
  };
  /** Its own cue, as the scene opens. */
  const ownCue = (E) =>
    E.spec.play === 'start'
      ? [[E.spec.warm ? -particleLongest(E.spec) : E.spec.delay, 'play']]
      : [];
  const begin = (E) => {
    E.acc = 0;
    E.driven = false;
    E.sim.reset();
    E.wait = null;
    if (E.spec.play !== 'start') return;
    if (E.spec.warm) E.sim.begin(true);
    else if (E.spec.delay > 0) E.wait = E.spec.delay;
    else E.sim.ask('play');
  };

  const sync = () => {
    if (root.parent && holder.parent !== root.parent) root.parent.add(holder);
    const raw = root.userData?.fil?.particles;
    if (raw === lastRaw) return;
    lastRaw = raw;
    parts = new Map();
    root.traverse((o) => {
      if (o.userData?.fid) parts.set(o.userData.fid, o);
    });
    floorY = null;
    solid = null;
    const all = normalParticles(raw);
    for (const E of [...emitters.values()])
      if (!all[E.id] || !parts.get(E.id)) remove(E);
    for (const [id, spec] of Object.entries(all)) {
      const part = parts.get(id);
      if (!part) continue;
      const E = emitters.get(id);
      if (!E) {
        const made = make(id, part, spec);
        emitters.set(id, made);
        // (A new one, once it's all under way.)
        if (fresh) begin(made);
        continue;
      }
      E.part = part;
      const key = JSON.stringify(spec);
      if (key === E.key) continue;
      const replay = edit && !E.driven && spec.run === 'once';
      if (spec.look !== E.look || spec.blend !== E.spec.blend) {
        E.material.dispose();
        E.material = materialOf(spec);
        E.mesh.material = E.material;
        E.look = spec.look;
      }
      E.material.uniforms.uStretch.value = spec.stretch;
      E.spec = spec;
      E.key = key;
      E.surface = undefined;
      size(E);
      E.sim.setSpec(spec);
      // A change you'd otherwise have to ask to see.
      if (replay) E.sim.begin(false);
      if (
        edit &&
        !E.driven &&
        spec.play === 'start' &&
        !E.sim.on &&
        spec.run !== 'once'
      )
        E.sim.ask('play');
    }
  };

  const draw = (E) => {
    // A part hidden or deleted shows none of them (undone: there they are).
    if (!attached(E.part) || !shows(E.part)) {
      E.count = 0;
      return;
    }
    const ahead = E.acc;
    let n = 0;
    const P = E.pos.array;
    const K = E.col.array;
    const V = E.vel.array;
    const X = E.aux.array;
    E.sim.each((i, x, y, z, vx, vy, vz, s, rot, r, g, b, alpha, seed) => {
      const a = n * 3;
      P[a] = x;
      P[a + 1] = y;
      P[a + 2] = z;
      V[a] = vx;
      V[a + 1] = vy;
      V[a + 2] = vz;
      X[a] = s;
      X[a + 1] = rot;
      X[a + 2] = seed;
      const c = n * 4;
      K[c] = r;
      K[c + 1] = g;
      K[c + 2] = b;
      K[c + 3] = alpha;
      n++;
    }, ahead);
    E.count = n;
    E.pos.needsUpdate =
      E.col.needsUpdate =
      E.vel.needsUpdate =
      E.aux.needsUpdate =
        true;
  };

  return {
    /** Moves them on `dt` seconds. */
    tick(dt = 0) {
      sync();
      if (idle) return;
      for (const E of emitters.values()) {
        if (!E.driven) {
          if (E.wait !== null) {
            E.wait -= dt;
            if (E.wait <= 0) {
              E.wait = null;
              E.sim.ask('play');
            }
          }
          E.acc += dt;
          // (Far behind, a tab asleep: it doesn't try to catch up.)
          const count = Math.min(6, Math.floor(E.acc / STEP));
          if (count) {
            E.sim.steps(count);
            E.acc = Math.min(E.acc - count * STEP, STEP);
          }
        }
        draw(E);
      }
    },
    /** As the scene opens: those that start, started; those that wait, none. */
    start() {
      fresh = true;
      sync();
      for (const E of emitters.values()) begin(E);
    },
    /** Those on part `id` started, stopped, paused or cleared. */
    play(id, mode = 'play') {
      sync();
      const E = emitters.get(id);
      if (!E) return;
      E.wait = null;
      E.driven = false;
      E.sim.ask(mode);
    },
    /** As timelines have them: [{ part, cues, t }]; null lets them go back to
        what they do on their own. */
    set(list) {
      sync();
      if (!list) {
        for (const E of emitters.values()) if (E.driven) begin(E);
        return;
      }
      for (const x of list) {
        const E = emitters.get(x.part);
        if (!E) continue;
        E.driven = true;
        E.wait = null;
        E.acc = 0;
        E.sim.at(x.t, x.cues);
        draw(E);
      }
    },
    /** A render's frame `t` seconds in: `cues` ({ part: [[at, mode], …] })
        what the interactions asked by then, `timeline` ({ part: { cues, t } })
        where a timeline has those it keys, in place of their own start. */
    at(t, { cues = {}, timeline = {} } = {}) {
      sync();
      for (const E of emitters.values()) {
        E.wait = null;
        E.acc = 0;
        const tl = timeline[E.id];
        if (tl) E.sim.at(tl.t, tl.cues);
        else
          E.sim.at(
            t,
            [...ownCue(E), ...(cues[E.id] || [])].sort((a, b) => a[0] - b[0]),
          );
        draw(E);
      }
    },
    /** Each in full flow, whenever it's asked to start, for a picture (the
        agent's check), but for those that wait to be set off: `waiting` (part
        ids) those of them to draw firing too. start() puts them back. */
    show(waiting = []) {
      sync();
      for (const E of emitters.values()) {
        E.acc = 0;
        E.wait = null;
        if (E.spec.play === 'wait' && !waiting.includes(E.id)) {
          E.sim.reset();
          E.count = 0;
        } else
          E.sim.at(Math.min(particleLongest(E.spec) * 0.45, 4), [[0, 'play']]);
        draw(E);
      }
    },
    /** All put out (a render's end, before start()). */
    stop() {
      for (const E of emitters.values()) {
        E.sim.reset();
        E.wait = null;
        E.count = 0;
      }
    },
    /** Out of sight: they wait where they are. */
    away(on) {
      idle = !!on;
    },
    /** Drawn or not. */
    hide(on) {
      holder.visible = !on;
    },
    /** The parts giving them off. */
    get parts() {
      sync();
      return [...emitters.keys()];
    },
    /** Each emitter: { id, part, spec }. */
    emitters() {
      sync();
      return [...emitters.values()]
        .filter((E) => attached(E.part))
        .map((E) => ({ id: E.id, part: E.part, spec: E.spec }));
    },
    /** How many are alive on part `id`. */
    alive(id) {
      return emitters.get(id)?.sim.live || 0;
    },
    /** Whether part `id`'s are going, or still in the air. */
    busy(id) {
      return !!emitters.get(id)?.sim.busy;
    },
    dispose() {
      for (const E of [...emitters.values()]) remove(E);
      holder.removeFromParent();
    },
  };
}
