import { imageTool, modelTool, modelsFor } from '../../server/models.js';
import { loadModelViewer } from '../modelViewer.js';

/* Turn to Image, Video, 3D or Code: any file can start a run in a Create
   view, attached to that view's prompt. Each view's models take some kinds
   of file as they are: an image everywhere, a video in Video, a 3D model in
   3D (to rig or animate it) and a page in Code (to revise it). A video or a
   3D model goes to the other views as a picture of it, the frame or view
   showing, which is added to the library when the run starts. A page has
   no picture, so it only feeds Code. */

export const MAKE_MEDIA = ['image', 'video', '3d', 'code'];

/** How many files of `kind` model `m` takes. */
export const takesOf = (m, kind) =>
  (m &&
    { image: m.images, video: m.videos, '3d': m.models, code: m.codes }[
      kind
    ]) ||
  0;

/** The models a Create view's prompt runs: its generators, or with a 3D
    model attached, the riggers, which rig or animate it. */
export const composerModels = (medium, rigging) =>
  modelsFor(medium).filter((m) =>
    // (Tripo's other tools and the 3D agent are canvas nodes, with their own settings.)
    rigging
      ? !!m.post && !modelTool(m) && m.post !== 'agent'
      : !imageTool(m) && !m.post && !m.retired,
  );

/** How `asset` feeds a run in `medium`: 'file' as it is, 'still' as a
    picture of it, or null when it can't. */
export function feedOf(asset, medium) {
  if (!MAKE_MEDIA.includes(asset?.kind) || !MAKE_MEDIA.includes(medium))
    return null;
  const list = composerModels(medium, asset.kind === '3d' && medium === '3d');
  if (list.some((m) => takesOf(m, asset.kind) > 0)) return 'file';
  if (asset.kind === 'video' || asset.kind === '3d')
    return composerModels(medium).some((m) => m.images > 0) ? 'still' : null;
  return null;
}

/** What a run in `medium` makes of `asset`, for its button or menu row.
    `live` says the file is showing (in the details or full view), so a
    picture is made of the frame or view showing there. */
export function feedHint(asset, medium, live) {
  const how = feedOf(asset, medium);
  if (!how)
    return asset?.kind === 'code' ? 'A page can only be revised in Code' : '';
  if (how === 'still')
    return asset.kind === 'video'
      ? live
        ? 'From the frame showing'
        : 'From its first frame'
      : live
        ? 'From the view showing'
        : 'From a picture of the model';
  if (asset.kind === 'video') return 'As a reference video';
  if (asset.kind === '3d') return 'To rig or animate it';
  if (asset.kind === 'code') return 'To revise the page';
  return {
    image: 'As a reference image',
    video: 'As the start frame',
    '3d': 'As the source image',
    code: 'As a visual reference',
  }[medium];
}

/** What's showing of a file inside `el`: the second its video is at, and
    its model's viewer, for stillOf. */
export function showing(el) {
  const video = el?.querySelector('video');
  return {
    time: video?.currentTime || 0,
    viewer: el?.querySelector('model-viewer') || undefined,
  };
}

const base = (name = '') => name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'file';

function draw(source, w, h, fill) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (fill) {
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(source, 0, 0, w, h);
  return c;
}
const blobOf = (canvas, type, quality) =>
  new Promise((ok, bad) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : bad(new Error('The picture couldn’t be made.'))),
      type,
      quality,
    ),
  );

/** A video's frame at `time` seconds, on a canvas at the video's own size. */
export async function frameCanvas(asset, time) {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  await new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error('The video didn’t load. Try again.')),
      20000,
    );
    v.onloadeddata = () => {
      // A frame just past the start: the very first can be blank.
      v.currentTime = Math.min(
        Math.max(time, 0.05),
        Math.max(0, (v.duration || 0) - 0.05),
      );
    };
    v.onseeked = () => {
      clearTimeout(timer);
      done();
    };
    v.onerror = () => {
      clearTimeout(timer);
      fail(new Error('The video didn’t load. Try again.'));
    };
    v.src = asset.url;
  });
  const canvas = draw(v, v.videoWidth, v.videoHeight);
  v.removeAttribute('src');
  v.load();
  return canvas;
}
/** That frame as a JPEG, with its size. */
async function frameAt(asset, time) {
  const canvas = await frameCanvas(asset, time);
  return {
    file: await blobOf(canvas, 'image/jpeg', 0.92),
    w: canvas.width,
    h: canvas.height,
  };
}

// A 3D model's picture is drawn on a plain light grey, as models are
// shown: some video models read a transparent start frame as black.
const GROUND = '#e4e4e4';
const PICTURE = 1280;

/** A 3D model drawn large, from the angle `viewer` (a model-viewer showing
    it) looks from, else from the front. */
async function modelPicture(asset, viewer) {
  await loadModelViewer();
  const mv = document.createElement('model-viewer');
  // In the viewport, so it renders, but unseen.
  mv.style.cssText = `position:fixed;left:0;top:0;width:${PICTURE / 2}px;height:${PICTURE / 2}px;opacity:0;pointer-events:none;z-index:-1`;
  mv.setAttribute('loading', 'eager');
  mv.setAttribute('environment-image', 'neutral');
  mv.setAttribute('shadow-intensity', '1');
  mv.setAttribute('interaction-prompt', 'none');
  const orbit = viewer?.getCameraOrbit?.();
  // The turntable turns the model, not the camera, so the camera goes the
  // other way round by as much.
  if (orbit)
    mv.setAttribute(
      'camera-orbit',
      `${orbit.theta - (viewer.turntableRotation || 0)}rad ${orbit.phi}rad ${orbit.radius}m`,
    );
  const fov = viewer?.getFieldOfView?.();
  if (fov) mv.setAttribute('field-of-view', `${fov}deg`);
  const target = viewer?.getCameraTarget?.();
  if (target)
    mv.setAttribute('camera-target', `${target.x}m ${target.y}m ${target.z}m`);
  mv.setAttribute('src', asset.view || asset.url);
  document.body.append(mv);
  try {
    await new Promise((done, fail) => {
      const timer = setTimeout(
        () => fail(new Error('The model didn’t load. Try again.')),
        30000,
      );
      mv.addEventListener('load', () => {
        clearTimeout(timer);
        done();
      });
      mv.addEventListener('error', () => {
        clearTimeout(timer);
        fail(new Error('The model didn’t load. Try again.'));
      });
    });
    // A frame or two, so the environment has lit it.
    await new Promise((r) => setTimeout(r, 400));
    const bmp = await createImageBitmap(
      await mv.toBlob({ mimeType: 'image/png' }),
    );
    return bmp;
  } finally {
    mv.remove();
  }
}

/** A 3D model's saved picture (its thumbnail). */
async function savedPicture(asset) {
  if (!asset.thumb) throw new Error('The model has no picture yet.');
  const r = await fetch(asset.thumb);
  if (!r.ok) throw new Error('The model’s picture didn’t load.');
  return createImageBitmap(await r.blob());
}

/** A picture of a video or 3D model, for a model that takes images: the
    video's frame at `time` seconds, or the model seen from where `viewer`
    looks (else from the front), else its saved picture. Returns
    { file, name, w, h }. */
export async function stillOf(asset, { time = 0, viewer } = {}) {
  if (asset.kind === 'video') {
    const at = Math.max(0, time);
    const { file, w, h } = await frameAt(asset, at);
    const name = `${base(asset.name)} frame ${at.toFixed(1)}s.jpg`;
    return { file, name, w, h };
  }
  let bmp;
  try {
    bmp = await modelPicture(asset, viewer);
  } catch (e) {
    bmp = await savedPicture(asset).catch(() => {
      throw e;
    });
  }
  const file = await blobOf(
    draw(bmp, bmp.width, bmp.height, GROUND),
    'image/png',
  );
  return {
    file,
    name: `${base(asset.name)} picture.png`,
    w: bmp.width,
    h: bmp.height,
  };
}
