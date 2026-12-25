import {
  Box3,
  Matrix4,
  NoBlending,
  Raycaster,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import {
  CSS3DObject,
  CSS3DRenderer,
} from 'three/addons/renderers/CSS3DRenderer.js';
import {
  dress,
  faceOf,
  materialsOf,
  undress,
  videoMatrix,
} from './videoPlay.js';
import { showsLive, websOf } from './webKinds.js';

/* Web pages on parts, shown (fil.webs, webKinds.js). Each page's picture
   is drawn over its part's material as a video is (videoPlay.js's
   program, laid flat across the part's face, filling it), in the editor,
   Preview and renders. With `live` (its code), a page its site lets other sites
   show is there itself, live and clickable: a frame placed on the part's face
   by CSS 3D (three's CSS3DRenderer), in a layer behind the canvas, which the
   part's face cuts a hole in once the page has loaded, so what's in front of
   the screen still covers it. Over the page, the canvas lets the pointer
   through to it; off it, the scene has it again.

   createWebs(root, { resolve, live, host, canvas, camera }): `resolve`
   gives a picture's address from its src; `host` (the element the canvas
   is in), `canvas` and `camera` for the live pages. Call tick() each
   frame before drawing, render() after, size(w, h) as the canvas
   changes, away(true) while it's out of sight and away(false) once it's
   back, dispose() when done. */

const box = new Box3();
const pt = new Vector3();

/** The convex hull of points `ps` ([[x, y], …]), in turn (monotone chain). */
function hull(ps) {
  const p = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const x of p) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), x) <= 0)
      lower.pop();
    lower.push(x);
  }
  const upper = [];
  for (const x of p.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), x) <= 0)
      upper.pop();
    upper.push(x);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
/** Part `meshes`' outline on face `f` (its convex hull, 0–1 across and up). */
function outlineOf(meshes, f) {
  const ps = [];
  meshes.forEach((mesh, i) => {
    const pos = mesh.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let k = 0; k < pos.count; k += step) {
      pt.fromBufferAttribute(pos, k).applyMatrix4(f.at[i]);
      ps.push([pt.x, pt.y]);
    }
  });
  return hull(ps);
}
const world = new Matrix4();
const local = new Matrix4();
const ax = [new Vector3(), new Vector3(), new Vector3()];
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];

/** What a web page at `url` may do in its frame: run, take forms and open
    its links in new tabs. One on the address of the page it's in runs apart
    from it, so it can't reach into it. */
export function frameRules(url, here = globalThis.location?.origin) {
  let own = true;
  try {
    own = new URL(url).origin === here;
  } catch {
    // (No address to tell by: apart.)
  }
  return `allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox${own ? '' : ' allow-same-origin'}`;
}

export function createWebs(
  root,
  {
    resolve = (src) => src,
    live = false,
    host = null,
    canvas = null,
    camera = null,
  } = {},
) {
  // part id → { p, tex, ready, src, wrap, frame, obj, shown, gone }
  const pages = new Map();
  let kept = null;
  const dressed = new Set();
  const loader = new TextureLoader().setCrossOrigin('anonymous');
  const css =
    live && host && camera && typeof document !== 'undefined'
      ? new CSS3DRenderer()
      : null;
  const cssScene = css ? new Scene() : null;
  if (css) {
    css.domElement.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    // (The canvas over the layer: both placed, in the page's order.)
    if (canvas && getComputedStyle(canvas).position === 'static')
      canvas.style.position = 'relative';
    host.insertBefore(
      css.domElement,
      canvas && canvas.parentNode === host ? canvas : host.firstChild,
    );
  }
  // The page the pointer is on (the canvas letting it through), if any.
  let active = null;
  const release = () => {
    active = null;
    if (canvas) canvas.style.pointerEvents = '';
  };

  function picture(P) {
    const src = P.p.picture;
    if (src === P.src) return;
    P.src = src;
    P.ready = false;
    P.tex?.dispose();
    P.tex = null;
    if (!src) return;
    Promise.resolve(resolve(src))
      .then((url) => {
        if (P.gone || P.src !== src || !url) return;
        loader.load(url, (t) => {
          if (P.gone || P.src !== src) return t.dispose();
          t.colorSpace = SRGBColorSpace;
          P.tex = t;
          P.ready = true;
        });
      })
      .catch(() => {});
  }
  function frameOf(P) {
    if (!css || !showsLive(P.p)) return;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'overflow:hidden;background:#fff;pointer-events:auto';
    const frame = document.createElement('iframe');
    // (Set before its address: it can't take the page it's on elsewhere.)
    frame.setAttribute('sandbox', frameRules(P.p.url));
    frame.src = P.p.url;
    frame.title = P.p.title || 'Web page';
    frame.setAttribute('allow', 'fullscreen; clipboard-write');
    frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.style.cssText = 'display:block;border:0;position:relative';
    frame.addEventListener('load', () => (P.shown = true));
    wrap.append(frame);
    wrap.addEventListener(
      'pointerleave',
      (e) => e.pointerType !== 'touch' && active === P && release(),
    );
    const obj = new CSS3DObject(wrap);
    obj.matrixAutoUpdate = false;
    cssScene.add(obj);
    Object.assign(P, { wrap, frame, obj, shown: false });
  }
  function unframe(P) {
    if (!P.obj) return;
    if (active === P) release();
    cssScene.remove(P.obj);
    P.wrap.remove();
    P.wrap = P.frame = P.obj = null;
    P.shown = false;
  }
  /** The pages as the file says (each made once, kept up to date). */
  function sync() {
    const raw = root?.userData?.fil?.webs;
    if (raw === kept) return;
    kept = raw;
    const want = websOf(root);
    for (const [id, P] of pages)
      if (!want[id]) {
        P.gone = true;
        unframe(P);
        P.tex?.dispose();
        pages.delete(id);
      }
    for (const [id, p] of Object.entries(want)) {
      let P = pages.get(id);
      const was = P?.p;
      if (!P)
        pages.set(
          id,
          (P = { id, p, tex: null, ready: false, src: undefined, gone: false }),
        );
      P.p = p;
      picture(P);
      // Another address, or live no more: its frame made again (or not).
      if (was && (was.url !== p.url || showsLive(was) !== showsLive(p)))
        unframe(P);
      if (!P.obj) frameOf(P);
    }
  }
  const partsOf = () => {
    const out = [];
    root?.traverse((o) => {
      const P = o.userData?.fid && pages.get(o.userData.fid);
      if (P) out.push([o, P]);
    });
    return out;
  };
  const shownIn = (o) => {
    for (let x = o; x; x = x.parent) if (!x.visible) return false;
    return true;
  };

  /** Each page's picture on its part (a hole where its live page shows),
      and its frame placed on the part's face. */
  function frame() {
    const touched = new Set();
    for (const [part, P] of partsOf()) {
      const meshes = [];
      part.traverse(
        (o) =>
          o.isMesh &&
          o.material &&
          o.geometry?.attributes?.position &&
          !o.userData?.helper &&
          meshes.push(o),
      );
      const f = meshes.length ? faceOf(part, meshes) : null;
      if (P.obj) P.obj.visible = !!f && shownIn(part);
      if (!f) continue;
      const hole = !!P.shown;
      const M = videoMatrix(
        { fit: 'cover', turn: 0, flip: false, w: P.p.w, h: P.p.h },
        f.W,
        f.H,
      );
      meshes.forEach((mesh, i) => {
        for (const m of materialsOf(mesh)) {
          const u = dress(m).uniforms;
          u.uFilVid.value = P.tex;
          u.uFilVidM.value.copy(M);
          u.uFilVidFlat.value = 1;
          u.uFilVidP.value.copy(f.at[i]);
          u.uFilVidOn.value = P.ready || hole ? 1 : 0;
          u.uFilVidGlow.value = 1;
          u.uFilVidHole.value = hole ? 1 : 0;
          // (See-through glass blends: a hole must replace what's there.)
          if (hole && m.transparent && m.userData.filBlend === undefined) {
            m.userData.filBlend = m.blending;
            m.blending = NoBlending;
            m.needsUpdate = true;
          }
          touched.add(m);
          dressed.add(m);
        }
      });
      if (P.obj) place(P, part, f, meshes);
    }
    for (const m of dressed)
      if (!touched.has(m)) {
        undress(m);
        if (m.userData.filBlend !== undefined) {
          m.blending = m.userData.filBlend;
          delete m.userData.filBlend;
          m.needsUpdate = true;
        }
        dressed.delete(m);
      }
  }
  /** Page `P`'s frame on part `part`'s face `f`: the page `w` wide, as
      tall as the face makes it, scrolled; its CSS pixels scaled to the
      face, which faces the way the part does; cut to the part's outline
      (a phone's rounded screen), so none of it shows past the part where
      the canvas is clear. */
  function place(P, part, f, meshes) {
    const { c, own, across, up, su, sv } = f.frame;
    const wpx = P.p.w;
    const hpx = Math.max(1, Math.round((wpx * f.H) / Math.max(1e-6, f.W)));
    const key = `${wpx}x${hpx}x${P.p.scroll}:${meshes.map((m) => m.geometry.uuid).join()}`;
    if (P.wrap.dataset.size !== key) {
      P.wrap.dataset.size = key;
      Object.assign(P.wrap.style, { width: wpx + 'px', height: hpx + 'px' });
      Object.assign(P.frame.style, {
        width: wpx + 'px',
        height: hpx + P.p.scroll + 'px',
        top: -P.p.scroll + 'px',
      });
      const line = outlineOf(meshes, f);
      P.wrap.style.clipPath =
        line.length >= 3
          ? `polygon(${line.map(([u, v]) => `${(u * wpx).toFixed(1)}px ${((1 - v) * hpx).toFixed(1)}px`).join(',')})`
          : '';
    }
    ax[0].copy(AXES[across]).multiplyScalar(su);
    ax[1].copy(AXES[up]).multiplyScalar(sv);
    ax[2].crossVectors(ax[0], ax[1]);
    const sx = own[across] / wpx;
    const sy = own[up] / hpx;
    local.makeBasis(
      ax[0].multiplyScalar(sx),
      ax[1].multiplyScalar(sy),
      ax[2].multiplyScalar(sx),
    );
    local.setPosition(c[0], c[1], c[2]);
    world.multiplyMatrices(part.matrixWorld, local);
    P.obj.matrix.copy(world);
    P.obj.matrixWorldNeedsUpdate = true;
  }

  /* The pointer over a live page: the canvas lets it through to the page
     until it leaves (a touch, until the next touch off it). */
  const ray = new Raycaster();
  const ndc = new Vector2();
  const pageAt = (e) => {
    const live = [...pages.values()].filter((P) => P.shown);
    if (!live.length || !canvas || !camera) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(ndc, camera);
    // Cheaply first: is a live page's part under it at all?
    const parts = partsOf().filter(
      ([o, P]) =>
        P.shown && shownIn(o) && ray.ray.intersectsBox(box.setFromObject(o)),
    );
    if (!parts.length) return null;
    const hit = ray
      .intersectObject(root, true)
      .find((h) => h.object.visible && !h.object.userData?.helper);
    if (!hit) return null;
    for (const [o, P] of parts)
      for (let x = hit.object; x; x = x.parent) if (x === o) return P;
    return null;
  };
  const move = (e) => {
    if (active || e.buttons) return;
    const P = pageAt(e);
    if (!P) return;
    active = P;
    canvas.style.pointerEvents = 'none';
  };
  const down = (e) => {
    if (e.pointerType !== 'touch') return;
    if (active && active.wrap?.contains(e.target)) return;
    if (active) release();
    const P = pageAt(e);
    if (P) {
      active = P;
      canvas.style.pointerEvents = 'none';
    }
  };
  if (css && canvas) {
    canvas.addEventListener('pointermove', move);
    host.addEventListener('pointerdown', down, true);
  }

  return {
    /** Before each frame: the pages as the file says, on their parts. */
    tick() {
      sync();
      frame();
    },
    /** After each frame: the live pages drawn where their parts are. */
    render() {
      if (css && pages.size) css.render(cssScene, camera);
    },
    size(w, h) {
      css?.setSize(w, h);
    },
    /** Out of sight (`on`): the live pages put away (not drawn, their
        own frames not run), as they were once it's back. Hidden, not
        taken out of the page: Safari (WebKit) stops a frame's own frames
        only while it's laid out, and runs one under display: none at full
        speed (content-visibility stops Chrome's even where it's in view). */
    away(on) {
      if (!css) return;
      if (on) release();
      css.domElement.style.visibility = css.domElement.style.contentVisibility =
        on ? 'hidden' : '';
    },
    /** The parts showing a page. */
    get parts() {
      sync();
      return [...pages.keys()];
    },
    /** Whether part `id`'s page is live now (loaded in its frame). */
    shown(id) {
      return !!pages.get(id)?.shown;
    },
    dispose() {
      if (css && canvas) {
        canvas.removeEventListener('pointermove', move);
        host.removeEventListener('pointerdown', down, true);
      }
      release();
      for (const P of pages.values()) {
        P.gone = true;
        unframe(P);
        P.tex?.dispose();
      }
      pages.clear();
      for (const m of dressed) undress(m);
      dressed.clear();
      css?.domElement.remove();
    },
  };
}
