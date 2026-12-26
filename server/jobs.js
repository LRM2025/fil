// First, so text in SVGs is drawn in real fonts (svgPng).
import './fonts.js';
import {
  composeSystem,
  isSystemText,
  SYSTEM_MIME,
} from '../src/backend/designSystem.js';
import { composeData, DATA_MIMES } from '../src/backend/siteData.js';
import { pastedFrom, PASTED_MAX } from '../src/backend/pastedPage.js';
import { isReactText } from '../src/backend/reactApp.js';
import { packData } from './pagePack.js';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { limitedMedia } from './higgsfield.js';
import {
  MODEL_THUMB,
  MODEL_VIEW,
  MESHY_CREDIT_USD,
  rasterPath,
  SVG_MIME,
  SVG_PNG,
  MAX_CONTEXT,
  PAGE_WHOLE_MAX,
} from './models.js';
import { viewModel, fileModel, needsView } from './optimize.js';
import { sniffMedia } from './mediaFiles.js';
import { failureCause } from './runFailures.js';
import { redactError } from './keys.js';

/* Generation job storage shared by the API, the sync that runs by itself
   (server/local/upkeep.js) and background runs. Everything here uses the
   service role. */

export const take = ({ data, error }) => {
  if (error) throw error;
  return data;
};
/** Every canvas_items row a read finds (`query`: the select with its
    filters, made anew each time). A read answers 1,000 rows at most, with no
    word that there were more, and with no order which ones changes as rows
    are written. One that fits is kept as it came: a site's first page and a
    node's inputs go by that order, and ids would shuffle them. One that
    doesn't is read again by pages, oldest first (rows from before created_at
    was kept before the rest), where a new row only adds to the end. */
export async function allItems(query) {
  const first = take(await query());
  if (first.length < 1000) return first;
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const data = take(
      await query()
        .order('created_at', { nullsFirst: true })
        .order('id')
        .range(from, from + 999),
    );
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
export const uuid = (x) =>
  typeof x === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    x,
  );
/** PostgREST's error for a column it doesn't know. */
export const missingColumn = (e) =>
  /PGRST204|42703/.test(String(e?.code || '')) ||
  /column .* (does not exist|in the schema cache)/i.test(
    String(e?.message || ''),
  );
/** Adds a library row (with `select`, returning it). */
export async function insertAsset(admin, row, { select = null } = {}) {
  const q = admin.from('assets').insert(row);
  return await (select ? q.select(select).single() : q);
}
export const adminClient = () =>
  createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
/** Marks a run as costing nothing: its provider made nothing. */
export async function refundJob(admin, id) {
  const { error } = await admin.rpc('refund_generation', { job: id });
  if (error) console.warn('Could not clear the cost of', id, error.message);
}
/** `fields` as they're kept: an error without any key a provider quoted
    back (keys.js), and why a run that failed failed (runFailures.js), for
    the studio's Try with. */
const kept = (fields) => {
  const f =
    typeof fields.error === 'string'
      ? { ...fields, error: redactError(fields.error) }
      : fields;
  const failure = failureCause(f);
  return failure ? { ...f, failure } : f;
};
const writeJob = (admin, fields, where) =>
  where(
    admin
      .from('generation_jobs')
      .update({ ...kept(fields), updated_at: new Date().toISOString() }),
  );
/** Ends the cost of run `id`, now `status`. One that failed or was blocked
    costs nothing, unless its provider was paid all the same: `spent`, in
    cents, which is then recorded as any run's cost is (failedRuns.js); null
    when the provider doesn't say (settleCredits). */
async function endCost(admin, id, status, spent) {
  if (!['failed', 'nsfw'].includes(status)) return;
  if (spent === null || spent > 0) await settleCredits(admin, id, spent);
  else await refundJob(admin, id);
}
export async function updateJob(admin, id, fields, { spent = 0 } = {}) {
  const job = take(
    await writeJob(admin, fields, (q) => q.eq('id', id).select().single()),
  );
  await endCost(admin, id, fields.status, spent);
  return job;
}
/** Like updateJob, but only while the run is as `job` was read (its status
    and last write). When another worker moved it on meanwhile, nothing
    changes and this resolves to null, so a run ends, and its cost is
    settled, once. */
export async function moveJob(admin, job, fields, { spent = 0 } = {}) {
  const moved = take(
    await writeJob(admin, fields, (q) =>
      q
        .eq('id', job.id)
        .eq('status', job.status)
        .eq('updated_at', job.updated_at)
        .select()
        .maybeSingle(),
    ),
  );
  if (moved) await endCost(admin, job.id, fields.status, spent);
  return moved;
}
export const currentJob = async (admin, id) =>
  take(
    await admin.from('generation_jobs').select('*').eq('id', id).maybeSingle(),
  );

// A worker holds a run it syncs for a minute: longer than a sync takes, so a
// hold is left behind only by a worker that was ended, and then not for long.
export const HOLD = 60;
/** Claims pending runs for `worker` (a UUID) for HOLD seconds, so no other
    worker syncs them meanwhile: `ids`, or the `limit` runs checked longest
    ago that haven't been checked since `before`. Resolves to the claimed
    runs as they are now; a run another worker holds, or that has ended, isn't
    among them. */
export async function holdJobs(
  admin,
  worker,
  { ids = null, limit = ids?.length || 1, before = null } = {},
) {
  return (
    take(
      await admin.rpc('claim_generation_syncs', {
        worker,
        job_ids: ids,
        batch_size: limit,
        hold_seconds: HOLD,
        synced_before: before,
      }),
    ) || []
  );
}
/** Lets go of a run `worker` held. An ended run's bookkeeping is removed. */
export async function letGo(admin, worker, id, ended = false) {
  const rows = admin.from('generation_syncs');
  const { error } = await (
    ended ? rows.delete() : rows.update({ holder: null, held_until: null })
  )
    .eq('job_id', id)
    .eq('holder', worker);
  if (error) console.warn('Could not release', id, error.message);
}

/** Settles a run at what its provider reported it cost, up to the most it was
    priced at. Without a report it stays at that. */
export async function settleCredits(admin, id, cents) {
  if (cents != null && (!Number.isFinite(cents) || cents < 0)) return;
  try {
    const { error } = await admin.rpc('settle_generation', {
      job: id,
      cost: cents == null ? null : Math.min(100000, Math.ceil(cents - 1e-6)),
    });
    if (error) console.warn('Could not settle the cost of', id, error.message);
  } catch (e) {
    // The run itself is done either way.
    console.warn('Could not settle the cost of', id, e?.message);
  }
}
/** A finished run's cost in cents, when its provider reported one: Tripo's
    credits (cents already), or a cost in USD. */
export const costCents = (provider, usage) =>
  provider === 'tripo'
    ? usage?.credits
    : provider === 'meshy' && usage?.meshyCredits != null
      ? usage.meshyCredits * MESHY_CREDIT_USD * 100
      : usage?.usd != null
        ? usage.usd * 100
        : null;

/** Stores a file a provider should read in the job's own storage folder and
    returns a signed link to it, valid for an hour. These files get no asset
    row, so they never show in the library. */
export const stashFor = (admin, job) => async (name, body, format) => {
  const path = `${job.workspace_id}/${job.id}/${name}`;
  take(
    await admin.storage.from('library').upload(path, body, {
      contentType: format === 'glb' ? 'model/gltf-binary' : `image/${format}`,
      upsert: true,
    }),
  );
  return take(await admin.storage.from('library').createSignedUrl(path, 3600))
    .signedUrl;
};

// The library bucket's file_size_limit.
export const STORE_MAX = 100 * 1024 * 1024;
// The largest model a background run downloads to save: one this
// size takes about half of its memory to simplify (see fileModel).
export const MODEL_MAX = 200 * 1024 * 1024;

/** An SVG drawn as a PNG `side` pixels on its longer side, at a density
    that renders it at that size rather than enlarging a small one. Its
    text is drawn in Inter on the server (server/fonts.js). */
export async function svgPng(svg, side = 2048) {
  const body = Buffer.from(svg, 'utf8');
  const { width = 0, height = 0 } = await sharp(body).metadata();
  const long = Math.max(width, height) || 300;
  const density = Math.min(4800, Math.max(72, Math.ceil((72 * side) / long)));
  return sharp(body, { density })
    .resize(side, side, { fit: 'inside' })
    .png()
    .toBuffer();
}

/** Stores a job's outputs as library assets. `files` hold a provider URL to
    download, image bytes (`data` and `mime`), for HTML the page text, or for
    an SVG illustration its markup (`svg`), kept as an image in code.
    `big` (a background run) reads models up to MODEL_MAX rather
    than 100 MB; `at` numbers them from there (one saved ahead of the rest,
    as a layer split saves each layer as it's placed). Safe to repeat: saved
    outputs are skipped. */
/** What an edit of a picture was, kept on its run: its tool, its marks, and whether it fills new space. Null for anything else. */
export function editDetails(body) {
  const tool =
    typeof body.tool === 'string' && /^[a-z]{1,12}$/.test(body.tool)
      ? body.tool
      : null;
  if (!tool && !body.mask && !body.pad) return null;
  return {
    tool: tool || (body.pad ? 'outpaint' : 'inpaint'),
    ...(typeof body.mask === 'string' ? { mask: body.mask } : {}),
    ...(body.pad ? { padded: true } : {}),
  };
}
// With a Seedance draft's (what its final is priced from) and a final's
// (the draft's take it was made from), kept as the run is sent.
const EDIT_DETAILS = ['tool', 'mask', 'padded', 'draft', 'final'];
/** A finished run's usage, with what editDetails (and a draft or a final)
    kept on it. */
export function settledUsage(before, usage) {
  const kept = Object.fromEntries(
    EDIT_DETAILS.filter((k) => before?.[k] != null).map((k) => [k, before[k]]),
  );
  return Object.keys(kept).length ? { ...usage, ...kept } : usage || null;
}
export async function saveOutputs(
  admin,
  job,
  files,
  { big = false, at = 0 } = {},
) {
  for (let i = 0; i < files.length; i++) {
    // A supporting file (such as the image a 3D model was made from) keeps
    // its own kind and is named by its role, so it never counts as an output.
    const svg = typeof files[i].svg === 'string';
    const kind = svg ? 'image' : files[i].kind || job.medium;
    const path = `${job.workspace_id}/${job.id}/${files[i].role || 'output'}-${i + at}`;
    const existing = take(
      await admin
        .from('assets')
        .select('id,created_by')
        .eq('storage_path', path)
        .maybeSingle(),
    );
    // A row someone else put at this run's path isn't its output: it goes,
    // and the output is saved over its file.
    if (
      existing?.created_by &&
      job.created_by &&
      existing.created_by !== job.created_by
    )
      take(await admin.from('assets').delete().eq('id', existing.id));
    else if (existing) continue;
    const page = typeof files[i].text === 'string';
    // Pages arrive as text, GPT Image as bytes, everything else as a link.
    const media = page
      ? { body: Buffer.from(files[i].text, 'utf8') }
      : svg
        ? { body: Buffer.from(files[i].svg, 'utf8') }
        : files[i].data
          ? { body: files[i].data, mime: files[i].mime }
          : await limitedMedia(
              files[i].url,
              kind,
              big && kind === '3d' ? { limit: MODEL_MAX } : undefined,
            );
    // Pages are stored as plain text so the storage host never renders them;
    // the studio shows them in a sandboxed frame.
    const store = (body) =>
      admin.storage.from('library').upload(path, body, {
        contentType: page || svg ? 'text/plain' : media.mime,
        upsert: true,
      });
    // A model is stored as it came, and shown as its view version (see
    // server/optimize.js). One larger than storage takes (Meshy's unsimplified
    // meshes run to millions of triangles), or that storage refuses, is
    // stored at 150k triangles.
    let stored =
      kind === '3d' && media.body.length > STORE_MAX
        ? { error: new Error('Larger than storage takes.') }
        : await store(media.body);
    if (stored.error && kind === '3d') {
      console.warn('Storing the model at 150k triangles', path, stored.error);
      const lean = await fileModel(media.body).catch(() => null);
      if (lean && lean !== media.body) {
        media.body = lean;
        stored = await store(lean);
      }
    }
    take(stored);
    media.size = media.body.byteLength;
    // An SVG's PNG, for tiles and for what works in pixels (SVG_PNG).
    if (svg)
      take(
        await admin.storage
          .from('library')
          .upload(path + SVG_PNG, await svgPng(files[i].svg), {
            contentType: 'image/png',
            upsert: true,
          }),
      );
    // Before the asset appears, so tiles find its thumbnail and the viewer
    // its lighter version at once.
    if (files[i].thumb) await saveThumb(admin, path, files[i].thumb);
    // From the file as stored: lighter to work from when it was simplified.
    if (kind === '3d' && (await needsView(media.body).catch(() => false)))
      await saveView(admin, path, media.body, {
        satin: String(job.model || '').startsWith('tripo/'),
      });
    // A sound's length, read from the file.
    const length =
      kind === 'audio' || kind === 'video'
        ? sniffMedia(media.body)?.duration
        : null;
    const mime = page
      ? files[i].mime || 'text/html'
      : svg
        ? SVG_MIME
        : media.mime;
    const inserted = await insertAsset(admin, {
      workspace_id: job.workspace_id,
      project_id: job.project_id,
      created_by: job.created_by,
      name:
        files[i].role === 'prepared'
          ? 'Prepared for 3D'
          : files[i].name || job.prompt.slice(0, 120),
      kind,
      storage_path: path,
      mime_type: mime,
      size_bytes: media.size,
      prompt: job.prompt,
      model: job.model,
      ...(length ? { duration_ms: Math.round(length * 1000) } : {}),
    });
    if (inserted.error && inserted.error.code !== '23505') throw inserted.error;
  }
}

/** A 3D output's preview render, saved beside it as a transparent PNG of at
    most 512 px. Best effort: a model is never held up by its thumbnail.
    Returns whether it was saved. */
export async function saveThumb(admin, path, url) {
  try {
    const { body } = await limitedMedia(url, 'image');
    const png = await sharp(body)
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    take(
      await admin.storage.from('library').upload(path + MODEL_THUMB, png, {
        contentType: 'image/png',
        upsert: true,
      }),
    );
    return true;
  } catch (e) {
    console.warn('Could not save a thumbnail for', path, e?.message);
    return false;
  }
}

/** A large model's view version, saved beside it (see viewModel for
    `options`). Best effort: without it the original is shown. Returns
    whether it was saved. */
export async function saveView(admin, path, body, options) {
  try {
    take(
      await admin.storage
        .from('library')
        .upload(path + MODEL_VIEW, await viewModel(body, options), {
          contentType: 'model/gltf-binary',
          upsert: true,
        }),
    );
    return true;
  } catch (e) {
    console.warn('Could not save a view version of', path, e?.message);
    return false;
  }
}

/** View versions for 3D files without one (uploaded models, and ones
    stored before every large model had one), made in the background. Each
    is checked as it's read; one that can't be made is skipped. */
export async function makeViews(admin, ids) {
  const bucket = admin.storage.from('library');
  for (const id of ids) {
    try {
      const row = take(
        await admin
          .from('assets')
          .select('kind,storage_path,model,archived')
          .eq('id', id)
          .maybeSingle(),
      );
      if (!row || row.kind !== '3d' || row.archived) continue;
      const parts = row.storage_path.split('/'),
        name = parts.pop() + MODEL_VIEW;
      const { data: there } = await bucket.list(parts.join('/'), {
        search: name,
      });
      if (there?.some((f) => f.name === name)) continue;
      const file = take(await bucket.download(row.storage_path));
      const body = Buffer.from(await file.arrayBuffer());
      if (await needsView(body))
        await saveView(admin, row.storage_path, body, {
          satin: String(row.model || '').startsWith('tripo/'),
        });
    } catch (e) {
      console.warn('Could not make a view version of', id, e?.message);
    }
  }
}

// Pages to revise go to the model whole; a dropped site can be a few hundred KB.
export const PAGE_MAX = PAGE_WHOLE_MAX;
/** Signed links (and page text) for verified reference rows. Providers fetch
    each link at submission, so an hour is plenty. With `rebuild` (a Code
    node's run, not a Design-tab agent's edit), a page pasted from the web
    goes as what it shows, at any size (server/pastedPages.js): its outline,
    and pictures of it after the run's own images, as many as `room` more
    the model takes. With `excerpt` ({ id, part }: a Design-tab agent's
    edit of page `id`), that page goes with its long data: URLs packed
    (server/pagePack.js: `packs`, to put back what the edit writes), and,
    when it's too long to send whole, as the part of it the edit is about
    (server/pageExcerpt.js): `excerpt`, what the model reads, and
    `regions`, where in its text the edit may change it. */
export async function prepareRefs(
  admin,
  rows,
  { rebuild = false, room = 0, excerpt = null } = {},
) {
  if (!rows.length) return {};
  const media = rows.filter((r) => r.kind !== 'code');
  const signed = media.length
    ? take(
        // An SVG goes to models as its PNG.
        await admin.storage.from('library').createSignedUrls(
          media.map((r) => rasterPath(r)),
          3600,
        ),
      )
    : [];
  if (signed.some((x) => !x.signedUrl))
    throw new Error('A reference file could not be prepared.');
  const url = new Map(media.map((r, i) => [r.id, signed[i].signedUrl]));
  const codes = [],
    pictures = [];
  for (const r of rows.filter((x) => x.kind === 'code')) {
    const agent = excerpt?.id === r.id;
    const part = agent && r.size_bytes > PAGE_MAX;
    const packs = new Map();
    const packed = (code) => (packs.size ? { ...code, packs } : code);
    if (r.size_bytes > (rebuild || part ? PASTED_MAX : PAGE_MAX))
      throw new Error('HTML references must be under 400 KB.');
    const file = take(
      await admin.storage.from('library').download(r.storage_path),
    );
    const text = await file.text();
    const from = rebuild && pastedFrom(text);
    if (from) {
      const { pastedRef } = await import('./pastedPages.js');
      const got = await pastedRef(admin, r, text, from, room - pictures.length);
      codes.push(got.code);
      pictures.push(...got.images);
      continue;
    }
    if (part && !isReactText(text)) {
      const { pageExcerpt } = await import('./pageExcerpt.js');
      const whole = packData(text.replace(/\r\n?/g, '\n'), packs);
      const got = pageExcerpt(whole, excerpt.part, {
        name: r.name,
        mime: r.mime_type,
      });
      codes.push(
        packed({
          name: r.name,
          mime: r.mime_type,
          text: whole,
          excerpt: got.text,
          regions: got.regions,
        }),
      );
      continue;
    }
    if (r.size_bytes > PAGE_MAX)
      throw new Error('HTML references must be under 400 KB.');
    const page = text.slice(0, PAGE_MAX);
    codes.push(
      packed({
        name: r.name,
        mime: r.mime_type,
        text: agent ? packData(page, packs) : page,
      }),
    );
  }
  const of = (kind) =>
    rows.flatMap((r) => (r.kind === kind ? [url.get(r.id)] : []));
  return {
    images: [...of('image'), ...pictures],
    videos: of('video'),
    models: of('3d'),
    codes,
    audios: of('audio'),
  };
}
/** `prepared` (prepareRefs) for a run of `format`: a design system among
    its files becomes the run's system (as the model reads it,
    composeSystem), so the pages are its only current files, and a page
    revision still edits the one page. A design system run keeps it as its
    file. */
export function splitCodes(prepared, format) {
  if (!prepared?.codes?.length) return prepared;
  // Site data feeding a page is what it shows (composeData); a data run
  // keeps it as its file.
  const datas =
    format === 'data'
      ? []
      : prepared.codes.filter((c) =>
          Object.values(DATA_MIMES).includes(c.mime),
        );
  const systems =
    format === 'system'
      ? []
      : prepared.codes.filter(
          (c) => c.mime === SYSTEM_MIME || isSystemText(c.text),
        );
  if (!systems.length && !datas.length) return prepared;
  return {
    ...prepared,
    codes: prepared.codes.filter(
      (c) => !systems.includes(c) && !datas.includes(c),
    ),
    // As the model reads it, and whole, for what it makes to be kept to
    // (code.js inSystem).
    ...(systems.length
      ? {
          system: composeSystem(systems[0].text, MAX_CONTEXT),
          systemText: systems[0].text,
        }
      : {}),
    ...(datas.length ? { data: composeData(datas, MAX_CONTEXT) } : {}),
  };
}
/** Whether `path` is a mask the image editor uploaded for an edit in
    `workspaceId`: a PNG in the workspace's masks folder, named by a UUID. */
export function isMaskPath(workspaceId, path) {
  const folder = `${workspaceId}/masks/`;
  return (
    typeof path === 'string' &&
    path.startsWith(folder) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/.test(
      path.slice(folder.length),
    )
  );
}
/** A signed link to an edit's mask, for the provider to read. */
export async function maskUrl(admin, path) {
  const { data, error } = await admin.storage
    .from('library')
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl)
    throw new Error('The marked area could not be read. Mark it again.');
  return data.signedUrl;
}
export const REF_COLUMNS =
  'id,kind,name,size_bytes,storage_path,mime_type,workspace_id,archived';
// (A sound goes only to a model that says it: models.js `audios`.)
export const REF_KINDS = ['image', 'video', '3d', 'code', 'audio'];
/** Rows for `ids` in their given order, or an error if any isn't a usable file. */
export function orderedRefs(rows, ids, workspaceId) {
  const list = ids.map((id) => rows.find((r) => r.id === id));
  if (
    list.some(
      (r) =>
        !r ||
        r.workspace_id !== workspaceId ||
        r.archived ||
        !REF_KINDS.includes(r.kind),
    )
  )
    throw new Error(
      'References must be images, videos, 3D models, pages or sounds in this workspace.',
    );
  return list;
}
/** The rows a run sends to the model: with `look` (a Design agent edit's:
    the ids of the images it looks at), only those of its images, the rest
    named by address alone (addressText); every row without it. */
export const seenRefs = (rows, look) =>
  Array.isArray(look)
    ? rows.filter((r) => r.kind !== 'image' || look.includes(r.id))
    : rows;
