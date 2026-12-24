import { Scene } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bridgeScript } from '../design/bridge.js';
import { threeSpec } from '../design/designDoc.js';
import { assetLinks } from '../pageAssets.js';
import { exportGlb } from './exports.js';
import { grabCode, sceneFromGrab } from './pageScene.js';
import { valuesOf, withSettings } from './sourceSettings.js';

/* Regrow's growing (Scene › Source; regrow.js puts the result in): the
   page a model came from, its settings set to the values asked for, run in
   a frame of its own with the Design tab's bridge in it (out of sight, but
   on screen, or the browser wouldn't draw it), its scene read the way Open
   in 3D editor reads it (pageGrab.js), made a model (pageScene.js) and
   written and read back as a GLB, so the parts come in exactly as a saved
   model's do. Loaded with the 3D editor (a chunk of its own). */

const ADDRESS =
  /facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Page `text` run in a frame unseen: { dump (what pageGrab.js read), html
    (the frame's document, for the names its code gave) }. */
export async function runPage(
  text,
  { workspaceId = null, seconds = 6, fade = 1, wait = 30000 } = {},
) {
  let page = String(text || '');
  const ids = [...new Set([...page.matchAll(ADDRESS)].map((m) => m[1]))];
  if (ids.length && workspaceId) {
    const links = await assetLinks(workspaceId, ids).catch(() => new Map());
    page = page.replace(ADDRESS, (m, id) => links.get(id) || m);
  }
  const token = crypto.randomUUID();
  const bridge =
    '<script data-fil-bridge>' +
    bridgeScript({ token, mode: 'html', threeSpec: threeSpec(page) }) +
    '</script>';
  const head = /<head[^>]*>/i.exec(page);
  const html = head
    ? page.slice(0, head.index + head[0].length) +
      bridge +
      page.slice(head.index + head[0].length)
    : bridge + page;
  const frame = document.createElement('iframe');
  frame.title = 'Regrowing';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '1280px',
    height: '800px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  const waits = new Map();
  let drawn = null;
  const drew = new Promise((ok) => (drawn = ok));
  const on = (ev) => {
    const m = ev.data;
    if (ev.source !== frame.contentWindow || !m || m.fil !== token) return;
    if (m.type === 'three') drawn();
    else if (m.type === 'reply' && waits.has(m.seq)) {
      waits.get(m.seq)(m);
      waits.delete(m.seq);
    }
  };
  addEventListener('message', on);
  frame.srcdoc = html;
  document.body.appendChild(frame);
  try {
    const timeout = (ms, why) =>
      sleep(ms).then(() => Promise.reject(new Error(why)));
    await Promise.race([
      drew,
      timeout(
        wait,
        'Its scene didn’t draw. Check the page still runs, then try again.',
      ),
    ]);
    // A moment for its pictures to load and its first frames to settle.
    await sleep(900);
    const seq = Math.random();
    const reply = new Promise((ok) => waits.set(seq, ok));
    frame.contentWindow.postMessage(
      {
        fil: token,
        type: 'run3',
        seq,
        code: grabCode(),
        opts: { seconds, fade },
      },
      '*',
    );
    const r = await Promise.race([
      reply,
      timeout(90000, 'Its scene took too long to read.'),
    ]);
    if (r.error) throw new Error(r.error);
    return { dump: r.out, html };
  } finally {
    removeEventListener('message', on);
    frame.remove();
  }
}

/** Model `source` (fil.source) grown again with `values`: { root (the new
    growth, as a saved model's parts come in), animations, source (its new
    fil.source: these values, each part as grown), facts }. `page`: the
    page's text. */
export async function growAgain(
  source,
  values,
  page,
  { workspaceId = null } = {},
) {
  const vals = valuesOf(source.settings || {}, values);
  const { dump, html } = await runPage(withSettings(page, vals), {
    workspaceId,
  });
  const made = await sceneFromGrab(dump, {
    html,
    name: source.name,
    asset: source.asset,
  });
  try {
    const glb = await exportGlb(made.root, made.animations);
    const gltf = await new GLTFLoader().parseAsync(glb, '');
    const root = new Scene();
    Object.assign(root.userData, gltf.scene.userData);
    for (const c of [...gltf.scene.children]) root.add(c);
    return {
      root,
      animations: gltf.animations || [],
      source: root.userData.fil?.source || null,
      facts: made.facts,
    };
  } finally {
    made.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [].concat(o.material)) m.dispose();
    });
  }
}
