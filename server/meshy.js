/* Meshy (docs.meshy.ai, OpenAPI). Tasks are asynchronous: a create call
   returns {result: taskId} and GET on the task's own path reports progress
   and the GLB link. Each kind of task has its own path, so the stored request
   ID names it:

     t3d:<preview id>[:<2|4>]      text to 3D, untextured draft (texture 2K/4K)
     t3dr:<refine id>:<credits>    its texturing, with the draft's credits
     i3d:<id> / mi3d:<id>          one image, or two to four, to 3D
     mrig:<base64url JSON>         rigging, then any motions (see rigId)

   A text prompt takes two tasks: the draft, then a refine that textures it.
   Files are served from assets.meshy.ai for three days. */
import { keyFor } from './keys.js';
import { MAX_ACTIONS } from './models.js';
import { limitedMedia } from './higgsfield.js';
import { readGlb, writeGlb, mergeClips, inPlace, quarterTurn } from './glb.js';
import { fileModel } from './optimize.js';

const BASE = 'https://api.meshy.ai/openapi/';
const PATHS = {
  t3d: 'v2/text-to-3d',
  t3dr: 'v2/text-to-3d',
  i3d: 'v1/image-to-3d',
  mi3d: 'v1/multi-image-to-3d',
};
const TASK = /^[\w-]{6,80}$/;

export async function meshy(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${keyFor('meshy')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data.message === 'string' ? data.message.slice(0, 160) : '';
    const e = new Error(
      `Meshy rejected the request (${response.status})` +
        (detail ? `: ${detail}` : '.'),
    );
    e.status = response.status;
    throw e;
  }
  return data;
}

/* Meshy 6 and 7 leave the mesh unsimplified unless asked: an armchair came
   back at 4.7M triangles in a 141 MB file, past what storage takes. Every
   run asks for Meshy's remesh at its most faces instead, which the studio
   stores whole and shows at 150k. */
export const MESHY_FACES = 300000;
const remesh = { should_remesh: true, target_polycount: MESHY_FACES };

/** The request a run sends: which task to create, and its body. */
export function meshyRequest(model, { prompt, res, images }) {
  const texture = {
    enable_pbr: true,
    ...(res ? { texture_resolution: res } : {}),
    target_formats: ['glb'],
  };
  if (images.length > 1)
    return {
      kind: 'mi3d',
      body: {
        image_urls: images,
        ai_model: model.version,
        ...remesh,
        should_texture: true,
        ...texture,
      },
    };
  if (images.length === 1)
    return {
      kind: 'i3d',
      body: {
        image_url: images[0],
        ai_model: model.version,
        ...remesh,
        should_texture: true,
        ...texture,
      },
    };
  return {
    kind: 't3d',
    body: {
      mode: 'preview',
      prompt,
      ai_model: model.version,
      ...remesh,
      target_formats: ['glb'],
    },
    res,
  };
}
/** The texturing step for a finished draft. */
const refineBody = (preview, k) => ({
  mode: 'refine',
  preview_task_id: preview,
  enable_pbr: true,
  ...(k ? { texture_resolution: `${k}k` } : {}),
  target_formats: ['glb'],
});

/** Starts a run; returns the request ID to store. */
export async function meshySubmit(input) {
  const { kind, body, res } = input;
  const data = await meshy(PATHS[kind], 'POST', body);
  if (!TASK.test(data.result || '')) throw new Error('Meshy gave no task ID.');
  // A draft keeps its texture size for the refine (2 or 4, for 2K or 4K).
  const k = kind === 't3d' && /^[24]k$/.test(res || '') ? `:${res[0]}` : '';
  return `${kind}:${data.result}${k}`;
}

/** A stored request ID: its task kind and ID, and the number after it (a
    draft's texture size, or the credits a draft used before texturing). */
export function parseMeshyId(id) {
  const m = /^(t3d|t3dr|i3d|mi3d):([\w-]{6,80})(?::(\d{1,4}))?$/.exec(
    String(id || ''),
  );
  if (!m) return null;
  const n = Number(m[3] || 0);
  return {
    kind: m[1],
    task: m[2],
    texture: m[1] === 't3d' && [2, 4].includes(n) ? n : null,
    credits: m[1] === 't3dr' ? n : 0,
  };
}

/** A Meshy task in the studio's job vocabulary. `extra` adds credits a
    previous step used (the draft before texturing). */
export function meshyState(task, extra = 0) {
  if (task.status === 'SUCCEEDED') {
    const url = task.model_urls?.glb;
    const thumb = task.thumbnail_url;
    const credits = Number(task.consumed_credits);
    return {
      status: 'completed',
      files: url ? [{ url, ...(thumb ? { thumb } : {}) }] : [],
      ...(Number.isFinite(credits)
        ? { usage: { meshyCredits: credits + extra } }
        : {}),
    };
  }
  return unfinished(task, 'make this model');
}
/** A Meshy task that hasn't succeeded, in the studio's job vocabulary;
    `what` names what failed ("rig this model"). */
function unfinished(task, what) {
  switch (task.status) {
    case 'PENDING':
      return { status: 'queued' };
    case 'IN_PROGRESS':
      return { status: 'in_progress' };
    case 'CANCELED':
      return { status: 'canceled' };
    case 'FAILED': {
      const err = task.task_error || {};
      if (err.code === 'moderation_blocked') return { status: 'nsfw' };
      return {
        status: 'failed',
        error:
          typeof err.message === 'string' && err.message
            ? `Meshy couldn’t ${what}: ${err.message.slice(0, 160)}`
            : `Meshy couldn’t ${what}.`,
      };
    }
  }
  return { status: null };
}

/** Polls a run. A finished draft returns `next`, which starts its texturing
    and gives the new request ID; everything else returns `state`. */
export async function meshyPoll(id) {
  if (String(id).startsWith('mrig:')) return rigPoll(id);
  const p = parseMeshyId(id);
  if (!p) return { state: { status: 'failed', error: 'Unknown Meshy task.' } };
  const task = await meshy(
    `${PATHS[p.kind]}/${encodeURIComponent(p.task)}`,
    'GET',
    undefined,
    10000,
  );
  if (p.kind === 't3d' && task.status === 'SUCCEEDED') {
    const credits = Math.max(0, Math.round(Number(task.consumed_credits) || 0));
    return {
      next: async () => {
        const data = await meshy(
          PATHS.t3dr,
          'POST',
          refineBody(p.task, p.texture),
        );
        if (!TASK.test(data.result || ''))
          throw new Error('Meshy gave no task ID.');
        return `t3dr:${data.result}:${credits}`;
      },
    };
  }
  return { state: meshyState(task, p.credits) };
}

/* Rig and Animate run as one job of up to two tasks: the rig, then the
   motions on it. Progress lives in the request ID as mrig:<base64url JSON>:
   stage s (rig or anim), current task t, the rig task r while animating,
   goal go (rig or animate), the motions' action IDs m, Meshy credits used
   so far c, the rig's expiry u (ms), and a, the library file worked on.
   A motion from words (the 3D editor's, server/model3d.js) is goal motion:
   Meshy's Text to Motion task q, made beside a new rig (stage rig) or for
   a rig it already has (stage ttm), then put on the rig (stage anim). */
const RIG_PATHS = {
  rig: 'v1/rigging',
  anim: 'v1/animations',
  ttm: 'v1/text-to-motion',
};
const ASSET = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const rigId = (st) =>
  'mrig:' + Buffer.from(JSON.stringify(st)).toString('base64url');
export function parseRigId(id) {
  const m = /^mrig:([\w-]+)$/.exec(String(id || ''));
  if (!m) return null;
  try {
    const st = JSON.parse(Buffer.from(m[1], 'base64url').toString());
    if (
      !RIG_PATHS[st.s] ||
      !TASK.test(st.t || '') ||
      (st.s === 'anim' && !TASK.test(st.r || '')) ||
      !['rig', 'animate', 'motion'].includes(st.go) ||
      // A motion from words: its Text to Motion task, made beside the rig or
      // for one Meshy has (r).
      (st.go === 'motion' &&
        (st.m.length ||
          (st.s === 'rig' && !TASK.test(st.q || '')) ||
          (st.s === 'ttm' && !TASK.test(st.r || '')))) ||
      (st.go !== 'motion' && (st.s === 'ttm' || st.q != null)) ||
      !Array.isArray(st.m) ||
      st.m.length > MAX_ACTIONS ||
      !st.m.every((x) => Number.isInteger(x) && x >= 0 && x < 10000) ||
      !Number.isFinite(st.c) ||
      (st.u != null && !Number.isFinite(st.u)) ||
      (st.a != null && !ASSET.test(st.a))
    )
      return null;
    return st;
  } catch {
    return null;
  }
}

const rejected = (message) =>
  Object.assign(new Error(message), { status: 400 });
/** The model Meshy rigs, as a link it reads: at most 150k triangles (Meshy
    takes up to 300k faces) with its textures as they are, turned to face
    glTF's +Z, as Meshy needs, when it faces Tripo's +X (`turn`). Stored in
    the job's folder when the caller can (`stash`), else inlined. */
async function riggable(url, stash, turn) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw rejected('This model could not be read.');
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > 150 * 1024 * 1024)
    throw rejected('This model is too large for Meshy.');
  try {
    readGlb(body);
  } catch (e) {
    throw rejected(e.message);
  }
  let glb = await fileModel(body).catch(() => {
    throw rejected('This model could not be prepared for Meshy.');
  });
  if (turn) glb = writeGlb(quarterTurn(readGlb(glb), -1));
  return stash
    ? stash('meshy-model.glb', glb, 'glb')
    : `data:model/gltf-binary;base64,${glb.toString('base64')}`;
}
/** Starts the motions on a finished rig (library action IDs, or `motion`,
    a finished Text to Motion task); returns the task ID. */
async function animate(rig, actions, motion = null) {
  const data = await meshy(RIG_PATHS.anim, 'POST', {
    rig_task_id: rig,
    ...(motion ? { motion_task_id: motion } : { action_ids: actions }),
  });
  if (!TASK.test(data.result || '')) throw new Error('Meshy gave no task ID.');
  return data.result;
}

/** Starts a Rig or Animate run (from generationInput); returns the request
    ID. Animating a model Meshy rigged lately reuses that rig, unless Meshy
    no longer has it. */
export async function meshyRigSubmit(run, { stash } = {}) {
  const { go, actions = [] } = run.chain;
  const { url, rig, until, turn, asset } = run.input;
  const st = { go, m: go === 'animate' ? actions : [], c: 0 };
  if (asset && ASSET.test(asset)) st.a = asset;
  if (go === 'animate' && rig && TASK.test(rig))
    try {
      return rigId({
        ...st,
        s: 'anim',
        t: await animate(rig, st.m),
        r: rig,
        ...(Number.isFinite(until) ? { u: until } : {}),
      });
    } catch (e) {
      // Out of credits or busy: rigging again wouldn't help.
      if (
        !(e.status >= 400 && e.status < 500) ||
        [401, 402, 429].includes(e.status)
      )
        throw e;
    }
  const data = await meshy(RIG_PATHS.rig, 'POST', {
    model_url: await riggable(url, stash, turn),
  });
  if (!TASK.test(data.result || '')) throw new Error('Meshy gave no task ID.');
  return rigId({ ...st, s: 'rig', t: data.result });
}

/** Starts a motion from words (`prompt`, `seconds` long) for the 3D
    editor: Meshy's Text to Motion, put on rig `rig` when Meshy still has
    one for this character, else on a new rig of the model at `url` made
    meanwhile. Returns the request ID. */
export async function meshyMotionSubmit(
  { prompt, seconds, rig, until, url, turn = false, asset },
  { stash } = {},
) {
  const made = await meshy(RIG_PATHS.ttm, 'POST', {
    prompt,
    mode: 'prime',
    duration: seconds,
  });
  if (!TASK.test(made.result || '')) throw new Error('Meshy gave no task ID.');
  const st = {
    go: 'motion',
    m: [],
    c: 0,
    ...(asset && ASSET.test(asset) ? { a: asset } : {}),
  };
  if (rig && TASK.test(rig))
    return rigId({
      ...st,
      s: 'ttm',
      t: made.result,
      r: rig,
      ...(Number.isFinite(until) ? { u: until } : {}),
    });
  const data = await meshy(RIG_PATHS.rig, 'POST', {
    model_url: await riggable(url, stash, turn),
  });
  if (!TASK.test(data.result || '')) throw new Error('Meshy gave no task ID.');
  return rigId({ ...st, s: 'rig', t: data.result, q: made.result });
}

const GLB = 'model/gltf-binary';
const download = async (url) => readGlb((await limitedMedia(url, '3d')).body);
/** A finished rig's model: the rigged character with Meshy's walk and run,
    held in place. Should those not merge, the character alone. */
async function riggedModel(result = {}) {
  const url = result.rigged_character_glb_url;
  if (!url) throw new Error('Meshy finished without a model.');
  const base = await download(url);
  const basics = result.basic_animations || {};
  const files = [base],
    names = [null];
  for (const [key, name] of [
    ['walking_glb_url', 'walk'],
    ['running_glb_url', 'run'],
  ]) {
    if (!basics[key]) continue;
    try {
      files.push(await download(basics[key]));
      names.push(name);
    } catch {
      // The character still comes back without that motion.
    }
  }
  try {
    return { data: writeGlb(inPlace(mergeClips(files, names))), mime: GLB };
  } catch {
    return { data: writeGlb(base), mime: GLB };
  }
}
/** A finished animation's model, its motions held in place. A file of
    motions alone, without the character, goes onto the rigged character. */
async function animatedModel(result = {}, rig) {
  const url = result.animation_glb_url;
  if (!url) throw new Error('Meshy finished without a model.');
  let glb = await download(url);
  if (!glb.json.meshes?.length) {
    const task = await meshy(
      `${RIG_PATHS.rig}/${encodeURIComponent(rig)}`,
      'GET',
      undefined,
      10000,
    );
    const base = task.result?.rigged_character_glb_url;
    if (!base) throw new Error('Meshy finished without the character.');
    glb = mergeClips([await download(base), glb], [], { all: true });
  }
  return { data: writeGlb(inPlace(glb)), mime: GLB };
}

/** Polls a Rig or Animate run. A rig with motions to add returns `next`,
    which starts them and gives the new request ID; everything else returns
    `state`. A finished run records its rig, how long Meshy keeps it and the
    file it rigged, so a later Animate can reuse the rig. */
async function rigPoll(id) {
  const st = parseRigId(id);
  if (!st)
    return {
      state: {
        status: 'failed',
        error: 'This run lost track of its progress. Try again.',
      },
    };
  const task = await meshy(
    `${RIG_PATHS[st.s]}/${encodeURIComponent(st.t)}`,
    'GET',
    undefined,
    10000,
  );
  if (task.status !== 'SUCCEEDED')
    return {
      state: unfinished(
        task,
        {
          rig: 'rig this model',
          ttm: 'make this motion',
          anim: 'animate this model',
        }[st.s],
      ),
    };
  const c = st.c + Math.max(0, Number(task.consumed_credits) || 0);
  const until = st.s === 'rig' ? Number(task.expires_at) || null : st.u;
  // A motion from words goes on the rig once both are made.
  if (st.go === 'motion' && st.s !== 'anim') {
    const rig = st.s === 'rig' ? st.t : st.r;
    let motion = task,
      used = c;
    if (st.s === 'rig') {
      motion = await meshy(
        `${RIG_PATHS.ttm}/${encodeURIComponent(st.q)}`,
        'GET',
        undefined,
        10000,
      );
      if (motion.status !== 'SUCCEEDED')
        return { state: unfinished(motion, 'make this motion') };
      used += Math.max(0, Number(motion.consumed_credits) || 0);
    }
    const id = st.s === 'rig' ? st.q : st.t;
    return {
      next: async () =>
        rigId({
          ...st,
          s: 'anim',
          t: await animate(rig, [], id),
          r: rig,
          c: used,
          ...(until ? { u: until } : {}),
        }),
    };
  }
  if (st.s === 'rig' && st.go === 'animate')
    return {
      next: async () =>
        rigId({
          ...st,
          s: 'anim',
          t: await animate(st.t, st.m),
          r: st.t,
          c,
          ...(until ? { u: until } : {}),
        }),
    };
  const file =
    st.s === 'rig'
      ? await riggedModel(task.result)
      : await animatedModel(task.result, st.r);
  return {
    state: {
      status: 'completed',
      files: [file],
      usage: {
        meshyCredits: c,
        meshyRig: st.s === 'rig' ? st.t : st.r,
        ...(until ? { meshyRigUntil: until } : {}),
        ...(st.a ? { source: st.a } : {}),
      },
    },
  };
}
