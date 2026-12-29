/* Tripo 3D (developers.tripo3d.ai, API v3). Tasks are asynchronous: submit
   returns a task ID, and GET /tasks/{id} reports progress and the GLB link. */

const BASE = 'https://openapi.tripo3d.ai/v3/';
import { keyFor } from './keys.js';
import { chainId, parseChain, tripoFaces, tripoTexture } from './models.js';
import { limitedMedia } from './higgsfield.js';
import { readGlb, writeGlb, mergeClips, inPlace, quarterTurn } from './glb.js';
import { plan3d, cropTo } from './plan3d.js';
import { leanModel } from './optimize.js';
import { passModel } from './animatePass.js';
import { rigLean } from './rigLean.js';

export async function tripo(path, method = 'GET', body, timeout = 25000) {
  const form = body instanceof FormData;
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('tripo')}`,
      ...(form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.code !== 0) {
    // Tripo explains rejections (credits, input) in a short message.
    const detail =
      typeof data.message === 'string' ? data.message.slice(0, 160) : '';
    const e = new Error(
      `Tripo rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.ok ? 400 : response.status;
    throw e;
  }
  return data.data || {};
}

/** A Tripo task in the studio's job vocabulary. */
export function tripoState(task) {
  switch (task.status) {
    case 'success': {
      const out = task.output || {};
      const pick = (...list) =>
        list.map((x) => (typeof x === 'string' ? x : x?.url)).find(Boolean);
      const url = pick(
        out.model_url,
        out.pbr_model_url,
        out.model,
        out.pbr_model,
      );
      // Tripo's preview render: a transparent image of the model.
      const thumb = pick(out.rendered_image_url, out.rendered_image);
      const credits = Number(task.credits_consumed);
      return {
        status: 'completed',
        files: url ? [{ url, ...(thumb ? { thumb } : {}) }] : [],
        ...(Number.isFinite(credits) ? { usage: { credits } } : {}),
      };
    }
    case 'queued':
      return { status: 'queued' };
    case 'running':
      return { status: 'in_progress' };
    case 'cancelled':
      return { status: 'canceled' };
    case 'banned':
      return { status: 'nsfw' };
    case 'failed':
    case 'expired':
      return {
        status: 'failed',
        error:
          typeof task.error_message === 'string'
            ? `Tripo couldn’t make this model: ${task.error_message.slice(0, 160)}`
            : 'Tripo couldn’t make this model.',
      };
  }
  return { status: null };
}

/* Rigging and animation chain Tripo tasks into one job (see chainId in
   models.js): a generation or an imported file, then a rig check, the rig,
   and a retarget per preset motion (up to five), merged into one GLB. */
// Preset motions by skeleton. The v1.0 rig carries the full biped set (sit
// included); v2.5 rigs the other body types, each with one walk.
const OTHER_MOTION = {
  quadruped: 'preset:quadruped:walk',
  hexapod: 'preset:hexapod:walk',
  octopod: 'preset:octopod:walk',
  serpentine: 'preset:serpentine:march',
  aquatic: 'preset:aquatic:march',
};
export const presetsFor = (type, motions) =>
  type === 'biped'
    ? motions.map((m) => `preset:${m}`)
    : OTHER_MOTION[type]
      ? [OTHER_MOTION[type]]
      : [];
const RIG_VERSION = { biped: 'v1.0-20240301' };

// A retarget given several motions bakes only the last into its GLB, so each
// motion is its own task (at the same credits) and the clips merge at the end.
async function retarget(rigTask, type, motions) {
  const ts = [];
  for (const animation of presetsFor(type, motions))
    ts.push(
      (
        await tripo('animations/retarget', 'POST', {
          input: rigTask,
          animation,
          out_format: 'glb',
          bake_animation: true,
          export_with_geometry: true,
          // Motions loop on the spot, as the canvas preview shows them.
          animate_in_place: true,
        })
      ).task_id,
    );
  return { task_id: ts[0], ts };
}
/** The model a finished chain delivers, rebuilt on the server: each motion's
    clip merged and held in place, and a model turned for Tripo turned back.
    When it's being saved (`saving`), Tripo's rig of the lighter copy is
    rebuilt from the original it was made from (`original()`, rigLean.js:
    the face, hands and feet given more of the triangles, the original's 4K
    maps), then its motions go through Fil's motion pass (animatePass.js:
    shoes one piece, legs apart, nothing through the body or the floor).
    Either that fails leaves the model as it was. */
async function chainModel(
  st,
  tasks,
  { saving = false, original = async () => null } = {},
) {
  const files = [];
  for (const task of tasks) {
    const url = tripoState(task).files[0]?.url;
    if (!url) throw new Error('Tripo finished without a model.');
    files.push(readGlb((await limitedMedia(url, '3d')).body));
  }
  let from = null;
  if (saving)
    try {
      from = await original();
    } catch (e) {
      console.warn('No original to rebuild from:', e.message);
    }
  // Animating a model that's rigged already (its rig reused): the motions
  // go onto that model by bone name, so the mesh and maps it was saved with
  // stay (Tripo's retarget brings back the lighter copy it rigged).
  const base = st.s === 'anim' && from ? riggedLike(from, files[0]) : null;
  let glb = files[0];
  if (st.s === 'anim') {
    const names = presetsFor(st.k || 'biped', st.m).map((p) =>
      p.split(':').pop(),
    );
    // A run started before motions were split keeps its one clip's own name.
    const named = names.length === files.length ? names : [];
    glb = inPlace(
      base
        ? mergeClips(
            [base, ...files],
            [undefined, ...(named.length ? named : files.map(() => undefined))],
          )
        : mergeClips(files, named),
    );
  }
  let out = writeGlb(st.f && !base ? quarterTurn(glb, -1) : glb);
  if (!saving) return out;
  try {
    const lean = from && !base && (await rigLean(out, from));
    if (lean) out = lean.body;
  } catch (e) {
    console.warn('Rebuild from the original skipped:', e.message);
  }
  if (st.s !== 'anim') return out;
  try {
    return (await passModel(out)).body;
  } catch (e) {
    console.warn('Motion pass skipped:', e.message);
    return out;
  }
}
/** A saved model rigged with the same joints as Tripo's file (`file`), as a
    GLB with its own clips left out, or null. */
function riggedLike(bytes, file) {
  try {
    const glb = readGlb(bytes);
    const names = new Set((glb.json.nodes || []).map((n) => n.name));
    const joints = (file.json.skins?.[0]?.joints || []).map(
      (j) => file.json.nodes[j]?.name,
    );
    if (
      !glb.json.skins?.length ||
      !joints.length ||
      !joints.every((n) => names.has(n))
    )
      return null;
    return { json: { ...glb.json, animations: [] }, bin: glb.bin };
  } catch {
    return null;
  }
}

export const rejected = (message) =>
  Object.assign(new Error(message), { status: 400 });
/** A library file's bytes, from the signed link the server made for it. */
export async function libraryFile(url, max, what) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw rejected(`This ${what} could not be read.`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > max) throw rejected(`This ${what} is too large for Tripo.`);
  return body;
}
/** A file for Tripo to read: kept in the job's storage folder when the
    caller can store one (`stash`), a link that goes to Tripo as the file
    itself (server/outgoing.js), else uploaded to Tripo here. */
const sendable = (stash, body, name, format) =>
  stash
    ? stash(`tripo-${name}`, body, format)
    : tripoUpload(body, name, format);
/** Uploads a file to Tripo and returns its file token. Tripo takes files up
    to 60 MB directly, and larger ones by presigned PUT. */
export async function tripoUpload(body, name, format) {
  if (body.length <= 60 * 1024 * 1024) {
    const form = new FormData();
    form.append('file', new Blob([body]), name);
    return (await tripo('files', 'POST', form, 60000)).file_token;
  }
  const up = await tripo('files/presign', 'POST', { format });
  const put = await fetch(up.presigned_url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  });
  if (!put.ok)
    throw rejected(`The ${format.toUpperCase()} could not be sent to Tripo.`);
  return up.file_token;
}
/** A library model as Tripo should see it: its lean version (at most 150k
    triangles, under 3 MB), turned to face Tripo's +X front when `turn` (a
    glTF facing +Z), and sent. Returns what Tripo's import takes. */
async function importable(url, stash, turn) {
  const body = await libraryFile(url, 150 * 1024 * 1024, 'model');
  try {
    readGlb(body);
  } catch (e) {
    throw rejected(e.message);
  }
  let lean = await leanModel(body).catch(() => {
    throw rejected('This model could not be prepared for Tripo.');
  });
  if (turn) lean = writeGlb(quarterTurn(readGlb(lean), 1));
  return sendable(stash, lean, 'model.glb', 'glb');
}

// The image model that redraws a reference for 3D (Banana Pro, 15 credits):
// of those tried, the one whose redraws gave Tripo the cleanest faces, at
// about 1536 × 2752 for a standing figure.
const PREP_MODEL = 'banana_pro';
// Tripo's own options for a generation, kept in the chain for a later step:
// the model, its texture quality and (u) Ultra geometry.
const genBody = (o, input) => ({
  model: o.m,
  texture: true,
  pbr: true,
  ...tripoTexture(o.m),
  ...tripoFaces(o.m, o.u),
  ...(o.q ? { texture_quality: o.q } : {}),
  ...(o.u ? { geometry_quality: 'detailed' } : {}),
  ...input,
});
/** Plans an image-to-3D run with Claude, then starts its first Tripo task:
    a multiview from a sheet's cropped views, a model from the cropped
    subject, or a redraw of the reference that a model is made from next.
    Returns the chain's request ID. The plan's cost joins the run's credits. */
export async function plannedSubmit(run, { stash } = {}) {
  const ref = run.input.input;
  const image = await libraryFile(ref, 20 * 1024 * 1024, 'image');
  let plan;
  try {
    plan = await plan3d({ image, prompt: run.prompt });
  } catch (e) {
    throw e.status
      ? e
      : rejected('Claude couldn’t look at this reference. Try again.');
  }
  const o = {
    m: run.input.model,
    q: run.input.texture_quality || null,
    ...(run.input.geometry_quality === 'detailed' ? { u: 1 } : {}),
  };
  const st = {
    go: run.chain?.go || 'model',
    m: run.chain?.motions || [],
    // Credits are cents: Claude's cost first, Tripo's added per task.
    c: plan.usage.usd * 100,
    g: 1,
    o,
    ...(plan.note ? { n: plan.note } : {}),
  };
  if (plan.route === 'views') {
    const inputs = [];
    for (const [view, box] of Object.entries(plan.views))
      inputs.push({
        [view]: await sendable(
          stash,
          await cropTo(image, box),
          `${view}.png`,
          'png',
        ),
      });
    const t = await tripo(
      'generation/multiview-to-model',
      'POST',
      genBody(o, { inputs }),
    );
    return chainId({ ...st, s: 'gen', t: t.task_id });
  }
  if (plan.route === 'prepare') {
    const t = await tripo('generation/image-to-image', 'POST', {
      input: ref,
      prompt: plan.prompt,
      model: PREP_MODEL,
      aspect_ratio: plan.ratio,
    });
    return chainId({ ...st, s: 'prep', t: t.task_id });
  }
  // One clean subject: cropped to it, unless it already fills the frame.
  const [w, h] = plan.size;
  const b = plan.box;
  const input =
    b && b.width * b.height < 0.8 * w * h
      ? await sendable(stash, await cropTo(image, b), 'subject.png', 'png')
      : ref;
  const t = await tripo(
    'generation/image-to-model',
    'POST',
    genBody(o, { input }),
  );
  return chainId({ ...st, s: 'gen', t: t.task_id });
}

/** Tripo's preview render of the model a finished job made, if Tripo still
    has it: the generation's or the rig's (retargets render none). */
export async function tripoRender(requestId) {
  const st = parseChain(requestId);
  const task = st
    ? st.s === 'anim'
      ? st.r
      : st.t
    : /^[\w-]{8,64}$/.test(requestId || '')
      ? requestId
      : null;
  if (!task) return null;
  const found = await tripo(
    `tasks/${encodeURIComponent(task)}`,
    'GET',
    undefined,
    10000,
  );
  return tripoState(found).files[0]?.thumb || null;
}

/** Starts a chain for `run` (from generationInput). Returns its request ID. */
export async function chainSubmit(run, { stash } = {}) {
  const { go, motions } = run.chain;
  const st = {
    go,
    m: motions,
    c: 0,
    ...(run.input.asset ? { a: run.input.asset } : {}),
  };
  if (run.path !== 'post') {
    // Generate first; the chain rigs the result.
    const t = await tripo(run.path, 'POST', run.input);
    return chainId({ ...st, s: 'gen', t: t.task_id, g: 1 });
  }
  const { url, rig, type, turned, front } = run.input;
  // Tripo already rigged this model's lean version: animate that rig, whose
  // results turn back if it was of a turned copy.
  if (go === 'animate' && rig) {
    const k = type || 'biped';
    const t = await retarget(rig, k, motions);
    return chainId({
      ...st,
      ...(turned ? { f: 1 } : {}),
      s: 'anim',
      t: t.task_id,
      ts: t.ts,
      r: rig,
      k,
      l: 1,
    });
  }
  // Tripo rigs the lean version, turned to face its front unless the model
  // already does.
  const t = await tripo('models/import', 'POST', {
    input: await importable(url, stash, !front),
  });
  return chainId({
    ...st,
    s: 'import',
    t: t.task_id,
    l: 1,
    ...(front ? {} : { f: 1 }),
  });
}

/** Polls a chain's current task. Returns the job state, or `next`, which
    starts the following task and returns the new request ID (the caller
    claims the job first so each step runs once). A generation that can't be
    rigged still delivers its model, with a note. `stash` stores a file for
    Tripo to read (see sendable); `saving` says the model it delivers is
    the one saved (the background save), so the work done only once runs
    then; `source` reads a library model by its asset ID (the original of
    a model rigged from the library). */
export async function chainPoll(id, { stash, saving = false, source } = {}) {
  const st = parseChain(id);
  if (!st)
    return {
      state: {
        status: 'failed',
        error: 'This run lost track of its progress. Try again.',
      },
    };
  const get = (task) =>
    tripo(`tasks/${encodeURIComponent(task)}`, 'GET', undefined, 10000);
  // Animating waits on every motion's retarget; a failed one fails the run.
  const tasks = await Promise.all(
    (st.s === 'anim' && st.ts ? st.ts : [st.t]).map(get),
  );
  const states = tasks.map(tripoState);
  const open =
    states.find(
      (x) => !['completed', 'queued', 'in_progress'].includes(x.status),
    ) || states.find((x) => x.status !== 'completed');
  if (open) return { state: open };
  const [task] = tasks;
  const c =
    st.c + tasks.reduce((n, x) => n + (Number(x.credits_consumed) || 0), 0);
  // The finished job records the rig it made and the file it rigged, so a
  // later Animate on that file reuses the rig.
  const rig = st.r || (st.s === 'rig' ? st.t : null);
  const finish = (from, note) => ({
    state: {
      ...tripoState(from),
      usage: {
        credits: Math.round(c * 100) / 100,
        ...(rig ? { rig, skeleton: st.k || 'biped' } : {}),
        ...(rig && st.a ? { source: st.a } : {}),
        // A rig of a turned copy, so a later run turns its results back.
        ...(rig && st.f ? { turned: true } : {}),
        // A rig of the lean version, which a later Animate can reuse.
        ...(rig && st.l ? { lean: true } : {}),
      },
      ...(note ? { note } : {}),
    },
  });
  const next = (fields, start) => ({
    next: async () => {
      const t = await start();
      return chainId({
        ...st,
        ...fields,
        c,
        t: t.task_id,
        ...(t.ts ? { ts: t.ts } : {}),
      });
    },
  });
  // A redraw made for 3D: the model is made from it.
  if (st.s === 'prep')
    return next({ s: 'gen', p: st.t }, () =>
      tripo(
        'generation/image-to-model',
        'POST',
        genBody(st.o, { input: st.t }),
      ),
    );
  // A redraw made for 3D shows beside the model, as what Tripo modelled.
  const withPrepared = async (done) => {
    if (!st.p) return done;
    const out = (await get(st.p)).output || {};
    const url = [out.generated_image_url, out.generated_image, out.image_url]
      .map((x) => (typeof x === 'string' ? x : x?.url))
      .find(Boolean);
    if (url) done.state.files.push({ url, role: 'prepared', kind: 'image' });
    return done;
  };
  if (st.s === 'gen' && st.go === 'model')
    return withPrepared(finish(task, st.n));
  // A generation to rig: Tripo rigs its lean version, which faces Tripo's
  // front already, and the generation is kept (v) in case it can't be.
  if (st.s === 'gen')
    return next({ s: 'import', v: st.t, l: 1 }, async () => {
      const url = tripoState(task).files[0]?.url;
      if (!url) throw new Error('Tripo finished without a model.');
      const lean = await leanModel((await limitedMedia(url, '3d')).body);
      return tripo('models/import', 'POST', {
        input: await sendable(stash, lean, 'model.glb', 'glb'),
      });
    });
  if (st.s === 'import')
    return next({ s: 'check', b: st.t }, () =>
      tripo('animations/rig-check', 'POST', { input: st.t }),
    );
  if (st.s === 'check') {
    const out = task.output || {};
    const type = out.riggable ? out.rig_type || 'biped' : null;
    const why = !type
      ? 'Tripo didn’t find a character to rig in this model.'
      : st.go === 'animate' && !presetsFor(type, st.m).length
        ? `Tripo can rig this ${type} model but has no motions for it yet.`
        : null;
    if (why)
      // A fresh generation still delivers its model.
      return st.g
        ? finish(await get(st.v || st.b), `Not rigged: ${why}`)
        : { state: { status: 'failed', error: why } };
    return next({ s: 'rig', k: type }, () =>
      tripo('animations/rig', 'POST', {
        input: st.b,
        model: RIG_VERSION[type] || 'v2.5-20260210',
        rig_type: type,
        out_format: 'glb',
      }),
    );
  }
  if (st.s === 'rig' && st.go === 'animate')
    return next({ s: 'anim', r: st.t }, () => retarget(st.t, st.k, st.m));
  const done = finish(task, st.n);
  // A rig being saved is rebuilt too (from its original), so it arrives as
  // bytes like an animated one.
  if (st.s === 'anim' || st.f || (saving && st.s === 'rig')) {
    // Retargets render no preview, so the rig's stands in.
    const thumb = tripoState(st.s === 'anim' ? await get(st.r) : task).files[0]
      ?.thumb;
    // What Tripo rigged a lighter copy of: the generation the chain made
    // (v), or the library model it was given (a).
    const original = async () => {
      if (st.v) {
        const url = tripoState(await get(st.v)).files[0]?.url;
        return url ? (await limitedMedia(url, '3d')).body : null;
      }
      return st.a && source ? source(st.a) : null;
    };
    done.state.files = [
      {
        data: await chainModel(st, tasks, { saving, original }),
        mime: 'model/gltf-binary',
        ...(thumb ? { thumb } : {}),
      },
    ];
  }
  return withPrepared(done);
}
