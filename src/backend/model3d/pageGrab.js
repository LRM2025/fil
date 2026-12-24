/* A Three.js scene a page draws, taken out of the page so the 3D editor can
   open it (Open in 3D editor: pageScene.js makes it a model). It runs in
   the page's own frame, the Design tab's, through its bridge
   (design/bridge.js 'run3'), which already found the page's scene, camera
   and renderer, its copy of Three.js, and where in the page each object
   was made (`born`, for its name). What comes back is plain data:

   - nodes: the scene's groups and meshes as they stand (place, turn, size,
     shown, shadows), each with where it was made; an InstancedMesh with
     its instances' matrices
   - geos, mats, texs: their shapes (points, normals, UVs, colours, faces),
     materials and pictures (PNG bytes)
   - lights, camera, renderer and scene settings (tone, exposure,
     background, environment, fog)
   - baked: a material the page changed with a shader of its own (an
     onBeforeCompile, or a ShaderMaterial) has no place in a GLB, so its
     surface is drawn into a picture through that very shader, in the
     shapes' new UVs (chartUvs, packCharts): its colour and what it cuts
     away (a monstera's splits, holes and veins), unlit
   - motion: what the page's loop moves, read frame by frame on a clock
     of our own (no waiting: frames are run as fast as they draw)

   These functions run as their own source in the frame (pageScene.js
   grabCode), so they use nothing from outside themselves. */

/** The scene, read. `t` { scene, camera, renderer, lib, born }; `o` {
    seconds (of motion to read), fps, most (texture size) }. */
export async function grabScene(t, o, chartUvs, packCharts) {
  const { scene, camera, renderer } = t;
  const L = t.lib;
  const seconds = o.seconds ?? 6;
  const fade = o.fade ?? 1;
  const fps = o.fps ?? 30;
  const most = o.most ?? 2048;
  const left = {};
  const skip = (k, n = 1) => (left[k] = (left[k] || 0) + n);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* Time stands still: the page's frames wait for ours. */
  const realNow = performance.now.bind(performance);
  const realDate = Date.now;
  const realRaf = window.requestAnimationFrame;
  const realCaf = window.cancelAnimationFrame;
  const queue = new Map();
  let qid = 1e7;
  let vnow = realNow();
  const date0 = realDate();
  const now0 = vnow;
  performance.now = () => vnow;
  Date.now = () => Math.round(date0 + (vnow - now0));
  window.requestAnimationFrame = (cb) => {
    queue.set(++qid, cb);
    return qid;
  };
  window.cancelAnimationFrame = (id) => {
    if (!queue.delete(id)) realCaf.call(window, id);
  };
  const step = (dt) => {
    vnow += dt;
    const cbs = [...queue.values()];
    queue.clear();
    for (const cb of cbs)
      try {
        cb(vnow);
      } catch {
        /* the page's own trouble */
      }
    return cbs.length;
  };
  const release = () => {
    // Time goes on from where ours got to, so the page never steps back.
    const shift = vnow - realNow();
    performance.now = () => realNow() + shift;
    Date.now = () => realDate() + Math.round(shift);
    window.requestAnimationFrame = realRaf;
    window.cancelAnimationFrame = realCaf;
    for (const cb of queue.values())
      realRaf.call(window, (ts) => cb(ts + shift));
    queue.clear();
  };

  try {
    // The frame already asked for comes in, then waits with the rest.
    for (let waited = 0; !queue.size && waited < 1500; waited += 30)
      await sleep(30);
    scene.updateMatrixWorld(true);

    /* Where each object was made: the page's lines in its stack. */
    const page = location.href;
    const fromOf = (obj) => {
      const s = t.born && t.born.get(obj);
      if (!s) return null;
      const out = [];
      const lines = String(s).split('\n').slice(1);
      // (The first is the bridge's own, which noted it.)
      for (const ln of lines.slice(1)) {
        const m = /(?:\(|@|\s)([^\s()@]+):(\d+):(\d+)\)?\s*$/.exec(ln);
        if (m && m[1] === page) out.push([+m[2], +m[3]]);
        if (out.length >= 3) break;
      }
      return out.length ? out : null;
    };

    /* Pictures. */
    const texs = [];
    const texIds = new Map();
    const pending = [];
    const pictureOf = (img, w, h) => {
      const k = Math.min(1, 4096 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext('2d');
      if (img.data) {
        // A DataTexture: its numbers as pixels.
        const d = img.data;
        const n = img.width * img.height;
        const ch = Math.round(d.length / n);
        const float = !(
          d instanceof Uint8Array || d instanceof Uint8ClampedArray
        );
        let top = 1;
        if (float)
          for (let i = 0; i < d.length; i += 97) if (d[i] > top) top = d[i];
        const px = new ImageData(img.width, img.height);
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < 4; j++) {
            const v =
              j < ch ? d[i * ch + j] : j === 3 ? (float ? 1 : 255) : d[i * ch];
            px.data[i * 4 + j] = float
              ? Math.round((Math.min(top, Math.max(0, v)) / top) * 255)
              : v;
          }
        }
        const tmp = document.createElement('canvas');
        tmp.width = img.width;
        tmp.height = img.height;
        tmp.getContext('2d').putImageData(px, 0, 0);
        g.drawImage(tmp, 0, 0, c.width, c.height);
      } else g.drawImage(img, 0, 0, c.width, c.height);
      return new Promise((done) =>
        c.toBlob(
          (b) =>
            b
              ? b.arrayBuffer().then(
                  (a) => done(new Uint8Array(a)),
                  () => done(null),
                )
              : done(null),
          'image/png',
        ),
      );
    };
    const texId = (tx) => {
      if (!tx || !tx.isTexture) return -1;
      if (texIds.has(tx)) return texIds.get(tx);
      const img = tx.image;
      const w = img && (img.videoWidth || img.naturalWidth || img.width);
      const h = img && (img.videoHeight || img.naturalHeight || img.height);
      if (
        !img ||
        !w ||
        !h ||
        tx.isCubeTexture ||
        tx.isCompressedTexture ||
        tx.isData3DTexture ||
        tx.isDataArrayTexture ||
        Array.isArray(img)
      ) {
        texIds.set(tx, -1);
        skip('pictures');
        return -1;
      }
      const id = texs.length;
      const r = {
        id,
        png: null,
        flipY: !!tx.flipY,
        wrapS: tx.wrapS,
        wrapT: tx.wrapT,
        repeat: [tx.repeat.x, tx.repeat.y],
        offset: [tx.offset.x, tx.offset.y],
        rotation: tx.rotation || 0,
        center: [tx.center.x, tx.center.y],
        srgb: tx.colorSpace === 'srgb' || tx.encoding === 3001,
        nearest: tx.magFilter === 1003,
      };
      texs.push(r);
      texIds.set(tx, id);
      pending.push(
        pictureOf(img, w, h).then(
          (png) => {
            r.png = png;
            if (!png) skip('pictures');
          },
          () => skip('pictures'),
        ),
      );
      return id;
    };

    /* Materials. */
    const mats = [];
    const matIds = new Map();
    const MAPS = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'aoMap',
      'alphaMap',
    ];
    const matId = (m) => {
      if (!m || !m.isMaterial) return -1;
      if (matIds.has(m)) return matIds.get(m);
      const id = mats.length;
      const r = {
        id,
        type: m.type,
        name: m.name || '',
        custom: !!m.isShaderMaterial || has(m, 'onBeforeCompile'),
      };
      for (const k of [
        'color',
        'emissive',
        'specular',
        'sheenColor',
        'attenuationColor',
      ])
        if (m[k] && m[k].isColor) r[k] = m[k].getHex();
      for (const k of [
        'roughness',
        'metalness',
        'opacity',
        'alphaTest',
        'side',
        'emissiveIntensity',
        'shininess',
        'transmission',
        'thickness',
        'ior',
        'clearcoat',
        'clearcoatRoughness',
        'sheen',
        'sheenRoughness',
        'iridescence',
        'envMapIntensity',
        'aoMapIntensity',
        'reflectivity',
      ])
        if (typeof m[k] === 'number') r[k] = m[k];
      for (const k of [
        'transparent',
        'vertexColors',
        'flatShading',
        'wireframe',
        'depthWrite',
        'toneMapped',
      ])
        if (typeof m[k] === 'boolean') r[k] = m[k];
      if (m.normalScale) r.normalScale = [m.normalScale.x, m.normalScale.y];
      r.maps = {};
      for (const k of MAPS) if (m[k] && m[k].isTexture) r.maps[k] = texId(m[k]);
      mats.push(r);
      matIds.set(m, id);
      return id;
    };

    /* Shapes. */
    const geos = [];
    const geoIds = new Map();
    const attrOf = (a) => {
      if (!a) return null;
      const n = a.count;
      const k = a.itemSize;
      if (
        !a.isInterleavedBufferAttribute &&
        !a.normalized &&
        a.array instanceof Float32Array
      )
        return { k, a: a.array.slice(0, n * k) };
      const out = new Float32Array(n * k);
      const get = [a.getX, a.getY, a.getZ, a.getW];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < k; j++) out[i * k + j] = get[j].call(a, i);
      return { k, a: out };
    };
    const geoId = (g) => {
      if (!g || !g.isBufferGeometry || !g.attributes.position) return -1;
      if (geoIds.has(g)) return geoIds.get(g);
      const id = geos.length;
      const at = g.attributes;
      geos.push({
        id,
        kind: g.type,
        position: attrOf(at.position),
        normal: attrOf(at.normal),
        uv: attrOf(at.uv),
        color: attrOf(at.color),
        index: g.index
          ? Uint32Array.from(g.index.array.subarray(0, g.index.count))
          : null,
        groups: g.groups.map((x) => ({
          start: x.start,
          count: x.count,
          m: x.materialIndex || 0,
        })),
      });
      geoIds.set(g, id);
      return id;
    };

    /* Lights. */
    const lights = [];
    const targets = new Set();
    scene.traverse((x) => x.isLight && x.target && targets.add(x.target));
    const posOf = (x) => [
      x.matrixWorld.elements[12],
      x.matrixWorld.elements[13],
      x.matrixWorld.elements[14],
    ];
    const lightOf = (l) => {
      const r = {
        type: l.type,
        name: l.name || '',
        from: fromOf(l),
        color: l.color.getHex(),
        intensity: l.intensity,
        p: posOf(l),
        cast: !!l.castShadow,
        on: l.visible !== false,
      };
      if (l.target) r.target = posOf(l.target);
      if (l.groundColor) r.ground = l.groundColor.getHex();
      if (l.isSpotLight)
        Object.assign(r, { angle: l.angle, penumbra: l.penumbra });
      return r;
    };

    /* The scene's objects. */
    const nodes = [];
    const objs = [];
    const walk = (obj, parent) => {
      for (const c of obj.children) {
        if (c.isLight) {
          lights.push(lightOf(c));
          continue;
        }
        if (c.isCamera) continue;
        if (targets.has(c) && !c.children.length) continue;
        if (/Helper$/.test(c.type) || c.isTransformControls) {
          skip('helpers');
          continue;
        }
        if (c.isPoints || c.isLine || c.isSprite) {
          skip(c.isPoints ? 'points' : c.isLine ? 'lines' : 'sprites');
          continue;
        }
        const id = nodes.length;
        const n = {
          id,
          parent,
          type: c.isInstancedMesh ? 'inst' : c.isMesh ? 'mesh' : 'group',
          name: c.name || '',
          from: fromOf(c),
          p: c.position.toArray(),
          q: c.quaternion.toArray(),
          s: c.scale.toArray(),
          visible: c.visible !== false,
          cast: !!c.castShadow,
          receive: !!c.receiveShadow,
        };
        nodes.push(n);
        objs.push(c);
        if (c.isMesh) {
          n.geo = geoId(c.geometry);
          n.mat = Array.isArray(c.material)
            ? c.material.map(matId)
            : matId(c.material);
          if (c.isSkinnedMesh) skip('skins');
          if (c.isInstancedMesh) {
            n.count = c.count;
            n.matrices = c.instanceMatrix.array.slice(0, c.count * 16);
            if (c.instanceColor)
              n.colors = c.instanceColor.array.slice(0, c.count * 3);
          }
        }
        walk(c, id);
      }
    };
    walk(scene, -1);
    const motionBase = objs.map((c) => [
      ...c.position.toArray(),
      ...c.quaternion.toArray(),
      ...c.scale.toArray(),
    ]);

    /* Surfaces drawn by a shader of the page's own, baked. */
    const baked = [];
    const view = (() => {
      // Texels a scene unit: about what a big screen shows at the subject.
      let dist = 5;
      if (L) {
        const box = new L.Box3();
        for (const c of objs) if (c.isMesh) box.expandByObject(c);
        if (!box.isEmpty())
          dist = camera.position.distanceTo(box.getCenter(new L.Vector3()));
      }
      const fov = camera.isPerspectiveCamera ? camera.fov : 40;
      return (
        1400 / Math.max(1e-3, 2 * dist * Math.tan(((fov / 2) * Math.PI) / 180))
      );
    })();
    const byMat = new Map();
    objs.forEach((c, i) => {
      if (!c.isMesh || Array.isArray(c.material) || !c.material) return;
      const r = mats[matIds.get(c.material)];
      if (!r || !r.custom) return;
      if (!L || !L.WebGLRenderTarget) {
        skip('shaders');
        return;
      }
      if (!byMat.has(c.material)) byMat.set(c.material, []);
      byMat.get(c.material).push(i);
    });
    for (const [m, list] of byMat) {
      try {
        const out = bake(m, list);
        if (out) baked.push(out);
        else skip('shaders');
      } catch (e) {
        skip('shaders');
      }
    }
    function bake(m, list) {
      // One chart set per shape (instances share theirs).
      const uniq = [];
      const seen = new Map();
      for (const i of list) {
        const g = objs[i].geometry;
        if (seen.has(g)) {
          seen.get(g).nodes.push(i);
          continue;
        }
        const e = objs[i].matrixWorld.elements;
        const det = Math.abs(
          e[0] * (e[5] * e[10] - e[6] * e[9]) -
            e[4] * (e[1] * e[10] - e[2] * e[9]) +
            e[8] * (e[1] * e[6] - e[2] * e[5]),
        );
        const scale = Math.cbrt(det) || 1;
        const pos = attrOf(g.attributes.position).a;
        const idx = g.index
          ? Uint32Array.from(g.index.array.subarray(0, g.index.count))
          : null;
        const ch = chartUvs(pos, idx, scale);
        const rec = { g, nodes: [i], ch };
        seen.set(g, rec);
        uniq.push(rec);
      }
      const all = [];
      for (const u of uniq) for (const c of u.ch.charts) all.push(c);
      if (!all.length) return null;
      let area = 0;
      for (const c of all) area += c.w * c.h;
      let side = Math.sqrt(area) * 1.15;
      const size = Math.min(
        most,
        Math.max(256, 2 ** Math.ceil(Math.log2(Math.max(1, side * view)))),
      );
      const per = size / Math.max(side, 1e-6);
      const pad = 3 / Math.min(per, view);
      const pk = packCharts(all, pad);
      side = pk.size;
      let k = 0;
      for (const u of uniq) {
        const uv = new Float32Array(u.ch.uv.length);
        for (const c of u.ch.charts) {
          const at = pk.places[k++];
          for (let v = c.from; v < c.to; v++) {
            uv[v * 2] = (u.ch.uv[v * 2] + at[0]) / side;
            uv[v * 2 + 1] = (u.ch.uv[v * 2 + 1] + at[1]) / side;
          }
        }
        u.uv = uv;
      }

      /* Drawn in UV space, through the page's own material. */
      const rt = new L.WebGLRenderTarget(size, size, { depthBuffer: false });
      const cov = new L.WebGLRenderTarget(size, size, { depthBuffer: false });
      const vsTail =
        '\n  gl_Position = vec4(filBakeUv * 2.0 - 1.0, 0.0, 1.0);\n}';
      const glsl3 = m.glslVersion === '300 es';
      const decl = (glsl3 ? 'in' : 'attribute') + ' vec2 filBakeUv;\n';
      const srgb =
        'vec3 filSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }\n';
      const atMain = (s, add) =>
        s.replace(/void\s+main\s*\(/, add + 'void main(');
      let bm;
      if (m.isShaderMaterial) {
        bm = m.clone();
        bm.vertexShader = atMain(m.vertexShader, decl).replace(/}\s*$/, vsTail);
      } else {
        bm = m.clone();
        const theirs = m.onBeforeCompile;
        bm.onBeforeCompile = function (sh, r) {
          theirs.call(m, sh, r);
          sh.vertexShader = atMain(sh.vertexShader, decl).replace(
            /}\s*$/,
            vsTail,
          );
          const out =
            '\n  gl_FragColor = vec4(filSrgb(diffuseColor.rgb), clamp(diffuseColor.a, 0.0, 1.0));\n  return;\n';
          let f = atMain(sh.fragmentShader, srgb);
          const spot = [
            '#include <alphatest_fragment>',
            '#include <alphamap_fragment>',
            '#include <color_fragment>',
            '#include <map_fragment>',
          ].find((x) => f.includes(x));
          if (!spot) throw new Error('no surface');
          f = f.replace(spot, spot + out);
          sh.fragmentShader = f;
        };
        bm.customProgramCacheKey = () => 'filbake:' + m.customProgramCacheKey();
        if (bm.transmission) bm.transmission = 0;
      }
      Object.assign(bm, {
        side: L.DoubleSide,
        blending: L.NoBlending,
        transparent: false,
        depthTest: false,
        depthWrite: false,
        alphaToCoverage: false,
        fog: false,
      });
      const covMat = new L.ShaderMaterial({
        vertexShader: 'attribute vec2 filBakeUv;\nvoid main() {' + vsTail,
        fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
        side: L.DoubleSide,
        depthTest: false,
        depthWrite: false,
      });
      const holder = new L.Group();
      const made = [];
      for (const u of uniq) {
        const g = new L.BufferGeometry();
        for (const [name, a] of Object.entries(u.g.attributes)) {
          const src = attrOf(a);
          const dst = new Float32Array(u.ch.map.length * src.k);
          for (let v = 0; v < u.ch.map.length; v++)
            for (let j = 0; j < src.k; j++)
              dst[v * src.k + j] = src.a[u.ch.map[v] * src.k + j];
          g.setAttribute(name, new L.BufferAttribute(dst, src.k));
        }
        g.setAttribute('filBakeUv', new L.BufferAttribute(u.uv, 2));
        g.setIndex(new L.BufferAttribute(u.ch.index, 1));
        made.push(g);
      }
      const cam = new L.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const prev = {
        rt: renderer.getRenderTarget(),
        color: renderer.getClearColor(new L.Color()),
        alpha: renderer.getClearAlpha(),
        auto: renderer.autoClear,
      };
      const draw = (target, mat) => {
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        for (const g of made) {
          const mesh = new L.Mesh(g, mat);
          mesh.frustumCulled = false;
          holder.add(mesh);
          renderer.render(holder, cam);
          holder.remove(mesh);
        }
      };
      const px = new Uint8Array(size * size * 4);
      const cv = new Uint8Array(size * size * 4);
      try {
        renderer.autoClear = false;
        draw(cov, covMat);
        renderer.readRenderTargetPixels(cov, 0, 0, size, size, cv);
        draw(rt, bm);
        renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
      } finally {
        renderer.setRenderTarget(prev.rt);
        renderer.setClearColor(prev.color, prev.alpha);
        renderer.autoClear = prev.auto;
        rt.dispose();
        cov.dispose();
        bm.dispose();
        covMat.dispose();
        for (const g of made) g.dispose();
      }
      const n = size * size;
      let mask = new Uint8Array(n);
      let filled = 0;
      let cut = false;
      const whole = !m.isShaderMaterial || m.transparent;
      for (let i = 0; i < n; i++)
        if (cv[i * 4] > 0) {
          mask[i] = 1;
          filled++;
          if (!whole) px[i * 4 + 3] = 255;
          else if (px[i * 4 + 3] < 250) cut = true;
        }
      if (!filled) return null;
      // Past each chart's edge, its colours carried out a few texels, so
      // the edges don't bleed the background in.
      const sum = [0, 0, 0, 0];
      const take = (j) => {
        sum[0] += px[j * 4];
        sum[1] += px[j * 4 + 1];
        sum[2] += px[j * 4 + 2];
        sum[3] += px[j * 4 + 3];
        return 1;
      };
      for (let pass = 0; pass < 6; pass++) {
        const next = mask.slice();
        for (let i = 0; i < n; i++) {
          if (mask[i]) continue;
          const x = i % size;
          sum.fill(0);
          const c =
            (x > 0 && mask[i - 1] ? take(i - 1) : 0) +
            (x < size - 1 && mask[i + 1] ? take(i + 1) : 0) +
            (i >= size && mask[i - size] ? take(i - size) : 0) +
            (i + size < n && mask[i + size] ? take(i + size) : 0);
          if (!c) continue;
          for (let j = 0; j < 4; j++) px[i * 4 + j] = sum[j] / c;
          next[i] = 1;
        }
        mask = next;
      }
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').putImageData(
        new ImageData(new Uint8ClampedArray(px.buffer), size, size),
        0,
        0,
      );
      const tex = {
        id: texs.length,
        png: null,
        flipY: false,
        wrapS: 1001,
        wrapT: 1001,
        repeat: [1, 1],
        offset: [0, 0],
        rotation: 0,
        center: [0, 0],
        srgb: true,
        nearest: false,
      };
      texs.push(tex);
      pending.push(
        new Promise((done) =>
          c.toBlob(
            (b) =>
              b
                ? b
                    .arrayBuffer()
                    .then((a) => ((tex.png = new Uint8Array(a)), done()), done)
                : done(),
            'image/png',
          ),
        ),
      );
      // Each shape again, in its charts' points: the same places, the new UVs.
      const shapes = uniq.map((u) => {
        const pick = (a) => {
          if (!a) return null;
          const src = attrOf(a);
          const dst = new Float32Array(u.ch.map.length * src.k);
          for (let v = 0; v < u.ch.map.length; v++)
            for (let j = 0; j < src.k; j++)
              dst[v * src.k + j] = src.a[u.ch.map[v] * src.k + j];
          return { k: src.k, a: dst };
        };
        return {
          nodes: u.nodes,
          position: pick(u.g.attributes.position),
          normal: pick(u.g.attributes.normal),
          uv: { k: 2, a: u.uv },
          index: u.ch.index,
        };
      });
      return {
        mat: matIds.get(m),
        tex: tex.id,
        size,
        cut,
        unlit: !!m.isShaderMaterial,
        transparent: !!m.transparent && m.opacity < 1,
        shapes,
      };
    }

    /* What the page's loop moves, frame by frame. */
    let motion = null;
    const frames = Math.round((seconds + fade) * fps);
    if (seconds > 0 && queue.size) {
      const tracks = new Map();
      const stride = 10;
      const read = (c) => [
        ...c.position.toArray(),
        ...c.quaternion.toArray(),
        ...c.scale.toArray(),
      ];
      let ran = 0;
      for (let f = 1; f <= frames; f++) {
        if (!step(1000 / fps)) break;
        ran = f;
        for (let i = 0; i < objs.length; i++) {
          const now = read(objs[i]);
          const base = motionBase[i];
          let tr = tracks.get(i);
          if (!tr) {
            let moved = false;
            for (let j = 0; j < stride; j++)
              if (
                Math.abs(now[j] - base[j]) >
                1e-5 * Math.max(1, Math.abs(base[j]))
              )
                moved = true;
            if (!moved) continue;
            tr = new Float32Array((frames + 1) * stride);
            for (let ff = 0; ff < f; ff++) tr.set(base, ff * stride);
            tracks.set(i, tr);
          }
          tr.set(now, f * stride);
        }
        // Every so often a breath, so the page isn't stalled.
        if (f % 60 === 0) await sleep(0);
      }
      if (tracks.size && ran === frames)
        motion = {
          fps,
          seconds,
          fade,
          tracks: [...tracks].map(([i, a]) => ({ node: i, values: a })),
        };
    }
    // Back to where it stood: what the scene came as.
    objs.forEach((c, i) => {
      const b = motionBase[i];
      c.position.fromArray(b, 0);
      c.quaternion.fromArray(b, 3);
      c.scale.fromArray(b, 7);
    });

    await Promise.all(pending);
    const bg = scene.background;
    const clear =
      L && renderer.getClearColor
        ? renderer.getClearColor(new L.Color())
        : null;
    return {
      title: document.title || '',
      nodes,
      geos,
      mats,
      texs,
      lights,
      baked,
      motion,
      camera: camera
        ? {
            type: camera.type,
            p: posOf(camera),
            q: (L
              ? camera.getWorldQuaternion(new L.Quaternion())
              : camera.quaternion
            ).toArray(),
            fov: camera.fov || 40,
            aspect: camera.aspect || 1,
            from: fromOf(camera),
          }
        : null,
      renderer: {
        tone: renderer.toneMapping,
        exposure: renderer.toneMappingExposure,
        shadows: !!(renderer.shadowMap && renderer.shadowMap.enabled),
        clear: clear && clear.getHex ? clear.getHex() : null,
        clearAlpha: renderer.getClearAlpha ? renderer.getClearAlpha() : 1,
      },
      scene: {
        background:
          bg && bg.isColor
            ? bg.getHex()
            : bg && bg.isTexture
              ? 'texture'
              : null,
        environment: !!scene.environment,
        envIntensity:
          typeof scene.environmentIntensity === 'number'
            ? scene.environmentIntensity
            : 1,
        fog: scene.fog
          ? {
              color: scene.fog.color.getHex(),
              near: scene.fog.near,
              far: scene.fog.far,
              density: scene.fog.density,
            }
          : null,
      },
      left,
    };
  } finally {
    release();
  }
}

/** New UVs for a shape that has none fit for a picture of its own: its
    faces gathered into charts that face one way (each within ~55° of their
    average), each laid flat along that way and turned to its own length.
    `pos` points (xyz…), `idx` faces (or none: every three points one),
    `scale` the shape's size in the scene. { map (each new point's old
    one), index (faces, in new points), uv (each new point's place in its
    chart, in scene units, from its chart's corner), charts [{ from, to,
    w, h }] (each chart's new points, contiguous, and its size) }. */
export function chartUvs(pos, idx, scale = 1) {
  const nPts = pos.length / 3;
  const tri = idx || Uint32Array.from({ length: nPts }, (_, i) => i);
  const T = Math.floor(tri.length / 3);
  // Points at one place are one, for which faces touch.
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < pos.length; i++) {
    if (pos[i] < lo) lo = pos[i];
    if (pos[i] > hi) hi = pos[i];
  }
  const q = Math.max(hi - lo, 1e-9) * 1e-6;
  const weld = new Uint32Array(nPts);
  const keys = new Map();
  for (let i = 0; i < nPts; i++) {
    const k =
      Math.round(pos[i * 3] / q) +
      ',' +
      Math.round(pos[i * 3 + 1] / q) +
      ',' +
      Math.round(pos[i * 3 + 2] / q);
    let w = keys.get(k);
    if (w === undefined) keys.set(k, (w = i));
    weld[i] = w;
  }
  const nrm = new Float32Array(T * 3);
  const area = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const a = tri[t * 3] * 3,
      b = tri[t * 3 + 1] * 3,
      c = tri[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    area[t] = l / 2;
    if (l > 0) {
      nrm[t * 3] = x / l;
      nrm[t * 3 + 1] = y / l;
      nrm[t * 3 + 2] = z / l;
    } else nrm[t * 3 + 1] = 1;
  }
  // Faces that share an edge.
  const edges = new Map();
  const nb = Array.from({ length: T }, () => []);
  for (let t = 0; t < T; t++)
    for (let e = 0; e < 3; e++) {
      const a = weld[tri[t * 3 + e]],
        b = weld[tri[t * 3 + ((e + 1) % 3)]];
      const k = a < b ? a + '_' + b : b + '_' + a;
      const other = edges.get(k);
      if (other === undefined) edges.set(k, [t]);
      else {
        for (const o of other) {
          nb[t].push(o);
          nb[o].push(t);
        }
        other.push(t);
      }
    }
  const COS = Math.cos((55 * Math.PI) / 180);
  const chartOf = new Int32Array(T).fill(-1);
  const order = Array.from({ length: T }, (_, i) => i).sort(
    (a, b) => area[b] - area[a],
  );
  const groups = [];
  for (const seed of order) {
    if (chartOf[seed] >= 0) continue;
    const id = groups.length;
    const faces = [seed];
    chartOf[seed] = id;
    let nx = nrm[seed * 3] * (area[seed] || 1e-9),
      ny = nrm[seed * 3 + 1] * (area[seed] || 1e-9),
      nz = nrm[seed * 3 + 2] * (area[seed] || 1e-9);
    for (let i = 0; i < faces.length; i++) {
      const l = Math.hypot(nx, ny, nz) || 1;
      for (const o of nb[faces[i]]) {
        if (chartOf[o] >= 0) continue;
        if (
          (nrm[o * 3] * nx + nrm[o * 3 + 1] * ny + nrm[o * 3 + 2] * nz) / l <
          COS
        )
          continue;
        chartOf[o] = id;
        faces.push(o);
        const w = area[o] || 1e-9;
        nx += nrm[o * 3] * w;
        ny += nrm[o * 3 + 1] * w;
        nz += nrm[o * 3 + 2] * w;
      }
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    groups.push({ faces, n: [nx / l, ny / l, nz / l] });
  }
  // Each chart flat, along its way.
  const map = [];
  const uvs = [];
  const index = new Uint32Array(T * 3);
  const charts = [];
  for (const g of groups) {
    const [nx, ny, nz] = g.n;
    // Two ways across it.
    let ax = Math.abs(nx) < 0.9 ? 1 : 0,
      ay = Math.abs(nx) < 0.9 ? 0 : 1,
      az = 0;
    let ux = ay * nz - az * ny,
      uy = az * nx - ax * nz,
      uz = ax * ny - ay * nx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = ny * uz - nz * uy,
      vy = nz * ux - nx * uz,
      vz = nx * uy - ny * ux;
    const from = map.length;
    const local = new Map();
    for (const t of g.faces)
      for (let e = 0; e < 3; e++) {
        const old = tri[t * 3 + e];
        let v = local.get(old);
        if (v === undefined) {
          v = map.length;
          local.set(old, v);
          map.push(old);
          const p = old * 3;
          uvs.push(
            (pos[p] * ux + pos[p + 1] * uy + pos[p + 2] * uz) * scale,
            (pos[p] * vx + pos[p + 1] * vy + pos[p + 2] * vz) * scale,
          );
        }
        index[t * 3 + e] = v;
      }
    const to = map.length;
    // Turned to its own length (its points' main line along u).
    let mx = 0,
      my = 0;
    for (let v = from; v < to; v++) {
      mx += uvs[v * 2];
      my += uvs[v * 2 + 1];
    }
    mx /= to - from;
    my /= to - from;
    let cxx = 0,
      cyy = 0,
      cxy = 0;
    for (let v = from; v < to; v++) {
      const dx = uvs[v * 2] - mx,
        dy = uvs[v * 2 + 1] - my;
      cxx += dx * dx;
      cyy += dy * dy;
      cxy += dx * dy;
    }
    const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    const c = Math.cos(-th),
      s = Math.sin(-th);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let v = from; v < to; v++) {
      const dx = uvs[v * 2] - mx,
        dy = uvs[v * 2 + 1] - my;
      const x = dx * c - dy * s,
        y = dx * s + dy * c;
      uvs[v * 2] = x;
      uvs[v * 2 + 1] = y;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
    for (let v = from; v < to; v++) {
      uvs[v * 2] -= x0;
      uvs[v * 2 + 1] -= y0;
    }
    charts.push({
      from,
      to,
      w: Math.max(x1 - x0, 1e-6),
      h: Math.max(y1 - y0, 1e-6),
    });
  }
  return {
    map: Uint32Array.from(map),
    index,
    uv: Float32Array.from(uvs),
    charts,
  };
}

/** Rectangles `list` [{ w, h }] packed into one square, `pad` apart, in
    shelves from the tallest: { places [[x, y]] in list's order, size (its
    side) }. */
export function packCharts(list, pad = 0) {
  const order = list.map((c, i) => i).sort((a, b) => list[b].h - list[a].h);
  let area = 0,
    widest = 0;
  for (const c of list) {
    area += (c.w + pad) * (c.h + pad);
    widest = Math.max(widest, c.w + pad * 2);
  }
  let side = Math.max(Math.sqrt(area) * 1.05, widest);
  for (let tries = 0; tries < 60; tries++) {
    const places = new Array(list.length);
    let x = pad,
      y = pad,
      row = 0;
    for (const i of order) {
      const c = list[i];
      if (x + c.w + pad > side && x > pad) {
        x = pad;
        y += row + pad;
        row = 0;
      }
      places[i] = [x, y];
      x += c.w + pad;
      row = Math.max(row, c.h);
    }
    const height = y + row + pad;
    if (height <= side) return { places, size: side };
    side *= 1.06;
  }
  // (Never: a side that grows reaches a fit.)
  return { places: list.map(() => [0, 0]), size: side };
}
