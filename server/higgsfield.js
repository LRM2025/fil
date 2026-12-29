import { keyFor } from './keys.js';
import {
  modelFor,
  modelsFor,
  providerOf,
  settingsFor,
  motionsOf,
  MAX_ACTIONS,
  tripoFaces,
  tripoTexture,
  imageTool,
  MAX_CONTEXT,
  MAX_FOCUS,
  validPart,
  validReads,
  MAX_MAKING,
  MAX_SITE,
  MAX_ASKED,
  MAX_HISTORY,
  MAX_HISTORY_ITEM,
  asksTransparent,
  validPad,
  LAYERS_PROMPT,
  modelTool,
  toolPrompt,
  FINAL_RES,
} from './models.js';
import { videoRequest } from './xai.js';
import { validTaste } from '../src/backend/taste.js';
import { minimaxRequest } from './minimax.js';
import { klingRequest } from './kling.js';
import {
  seedanceRequest,
  seedanceFinalRequest,
  seedreamRequest,
} from './byteplus.js';
import { fluxImageRequest, fluxVideoRequest } from './bfl.js';
import { heygenVideoRequest } from './heygen.js';
import { museImageRequest, museVideoRequest } from './meta.js';
import { meshyRequest } from './meshy.js';
import { IDEOGRAM_SIZES } from './ideogram.js';

/** The instruction for a GPT Image cutout; `about` is the image's own
    prompt, so the model knows what the subject is. */
export const cutoutPrompt = (about) =>
  'Remove the background from this image. Keep the subject exactly as it is: its shape, proportions, colours, lighting, texture and fine detail such as hair, in the same position and framing. Leave only the subject on a fully transparent background, with no backdrop, shadow or anything new.' +
  (about ? ` The image shows: ${about.slice(0, 1500)}` : '');

/** Builds a provider request for a whitelisted model. `refs` holds signed URLs of
    workspace files (and the text of earlier HTML pages) the server has already
    verified. Returns the provider, the stored endpoint, the prompt and its input. */
export function generationInput(body, refs = {}) {
  if (!modelsFor(body.medium).length)
    throw new Error('This medium is not available.');
  if (
    typeof body.prompt !== 'string' ||
    !body.prompt.trim() ||
    body.prompt.length > 4000
  )
    throw new Error('Enter a prompt between 1 and 4,000 characters.');
  if (
    body.motions != null &&
    (!Array.isArray(body.motions) ||
      body.motions.length > 12 ||
      !body.motions.every((x) => typeof x === 'string'))
  )
    throw new Error('Choose up to five motions.');
  if (
    body.actions != null &&
    (!Array.isArray(body.actions) ||
      body.actions.length > MAX_ACTIONS ||
      !body.actions.every((x) => Number.isInteger(x) && x >= 0 && x < 10000))
  )
    throw new Error(`Choose up to ${MAX_ACTIONS} motions.`);
  if (
    body.context != null &&
    (typeof body.context !== 'string' || body.context.length > MAX_CONTEXT)
  )
    throw new Error('The flow is too long to send with this prompt.');
  if (
    body.focus != null &&
    (body.medium !== 'code' ||
      typeof body.focus !== 'string' ||
      body.focus.length > MAX_FOCUS)
  )
    throw new Error('The selected layer is too big to send with this prompt.');
  if (
    body.making != null &&
    (body.medium !== 'code' ||
      typeof body.making !== 'string' ||
      body.making.length > MAX_MAKING)
  )
    throw new Error('What it makes is too long to send with this prompt.');
  if (
    body.site != null &&
    (body.medium !== 'code' ||
      typeof body.site !== 'string' ||
      body.site.length > MAX_SITE)
  )
    throw new Error('The site’s pages are too many to send with this prompt.');
  if (
    body.asked != null &&
    (body.medium !== 'code' ||
      typeof body.asked !== 'string' ||
      body.asked.length > MAX_ASKED)
  )
    throw new Error('What you asked is too long to send with this prompt.');
  if (
    body.history != null &&
    (body.medium !== 'code' ||
      !Array.isArray(body.history) ||
      body.history.length > MAX_HISTORY ||
      !body.history.every(
        (x) =>
          typeof x === 'string' && x.trim() && x.length <= MAX_HISTORY_ITEM,
      ))
  )
    throw new Error(
      'The earlier requests are too long to send with this prompt.',
    );
  if (
    body.fresh != null &&
    (body.medium !== 'code' || typeof body.fresh !== 'boolean')
  )
    throw new Error('That run can’t be made.');
  if (
    body.material != null &&
    (body.medium !== 'code' || typeof body.material !== 'boolean')
  )
    throw new Error('That run can’t be made.');
  // What a Design agent read for the request (server/agentMedia.js).
  if (body.reads != null && (body.medium !== 'code' || !validReads(body.reads)))
    throw new Error(
      'What the agent read is too long to send with this prompt.',
    );
  // The part of a page too long to send whole an agent edit is about
  // (server/pageExcerpt.js).
  if (body.part != null && (body.medium !== 'code' || !validPart(body.part)))
    throw new Error(
      'The selected part isn’t one the agent can read. Select it again.',
    );
  // A model its maker switched off runs on the one that took its place.
  const asked = modelFor(body.medium, body.model);
  const runsAs = asked.runsAs;
  const model = runsAs ? modelFor(body.medium, runsAs.model) : asked;
  // A transparent PNG (a page's cutout picture): GPT Image, Seedream 5.5 and
  // Nano Banana 3.0 draw it on a clear background; no other model can.
  if (
    body.background != null &&
    (body.background !== 'transparent' ||
      body.medium !== 'image' ||
      !model.transparent ||
      imageTool(model))
  )
    throw new Error(`${model.name} can’t make a transparent background.`);
  const prompt = body.prompt.trim();
  const {
    ar,
    res,
    dur,
    quality,
    n,
    rigging,
    voice,
    actions,
    effort,
    format,
    loop,
    influence,
    sound,
    draft,
  } = settingsFor(model, runsAs ? { ...body, ...runsAs.set } : body);
  const images = refs.images || [],
    videos = refs.videos || [],
    models = refs.models || [],
    codes = refs.codes || [],
    audios = refs.audios || [];
  for (const [list, max, noun] of [
    [images, model.images || 0, 'reference images'],
    [videos, model.videos || 0, 'reference videos'],
    [models, model.models || 0, '3D models'],
    [codes, model.codes || 0, 'HTML references'],
    [audios, model.audios || 0, 'sounds'],
  ])
    if (list.length > max)
      throw new Error(
        max
          ? `${model.name} takes up to ${max} ${noun}.`
          : `${model.name} can't use ${noun}.`,
      );
  const out = (endpoint, input, path) => ({
    provider: model.provider || 'higgsfield',
    model: endpoint,
    prompt,
    input,
    path,
    // The effort it runs at, kept with the finished run (runBackgroundJob).
    ...(effort ? { effort } : {}),
  });
  // Audio: a voice reads the prompt; sound and music models take it as a
  // description. It runs in the background (server/audio.js).
  if (model.audio) {
    if (prompt.length > model.maxPrompt)
      throw new Error(
        `${model.name} takes prompts up to ${model.maxPrompt.toLocaleString('en-US')} characters.`,
      );
    return out(model.endpoint, {
      model: model.version,
      kind: model.audio,
      prompt,
      ...(model.audio === 'voice' ? { voice } : {}),
      ...(dur ? { dur } : {}),
      ...(model.loop ? { loop } : {}),
      ...(model.influence ? { influence } : {}),
    });
  }
  // The 3D agent runs in the asker's open tab (src/backend/model3d/agentRuns.js).
  if (model.post === 'agent')
    throw new Error('The 3D agent runs from its node on the canvas.');
  if (modelTool(model)) {
    // One of Tripo's tools on a wired model, as the 3D editor runs it: its
    // settings are ones it lists or it's refused, never priced as another.
    if (!refs.draft && models.length !== 1)
      throw new Error(`${model.label} needs one 3D model.`);
    if (
      (body.mesh != null && !model.mesh?.includes(body.mesh)) ||
      (body.faces != null && !model.faces?.includes(String(body.faces))) ||
      (body.texture != null && !model.texture?.includes(body.texture)) ||
      (body.preset != null && !model.preset?.includes(body.preset))
    )
      throw new Error(`${model.label} can’t be run with those settings.`);
    const set = settingsFor(model, body);
    if (body.faces != null && set.faces !== String(body.faces))
      throw new Error(
        'Quads go up to 10,000 faces. Choose fewer, or triangles.',
      );
    if (model.words && prompt.length > model.maxPrompt)
      throw new Error(
        `${model.label} takes prompts up to ${model.maxPrompt.toLocaleString('en-US')} characters.`,
      );
    const src = refs.source || {};
    return {
      ...out(
        model.endpoint,
        {
          url: models[0],
          kind: model.post === 'retexture' ? 'texture' : model.post,
          ...(model.words ? { prompt } : {}),
          ...(set.mesh ? { quad: set.mesh === 'quad' } : {}),
          ...(model.faces
            ? { faces: set.faces === 'auto' ? null : Number(set.faces) }
            : {}),
          ...(set.texture ? { quality: set.texture } : {}),
          ...(set.preset ? { preset: set.preset } : {}),
          // Which way the file faces, for an upscale's views.
          front: !!src.front,
        },
        'tool',
      ),
      prompt: toolPrompt(model, body, src.name, prompt),
      tool: true,
    };
  }
  if (model.post) {
    // Rig or animate an existing model. The first pass (before references
    // are looked up) can't count models. `refs.source` says whether the file
    // faces Tripo's front, and names a rig Tripo already made of it.
    if (!refs.draft && models.length !== 1)
      throw new Error(`${model.name} needs one 3D model.`);
    const src = refs.source || {};
    // Named for the model it's run on, so the next node's file is too.
    const named = src.name
      ? `${String(src.name)
          .split(' · ')[0]
          .replace(/\.glb$/i, '')
          .trim()
          .slice(0, 60)} · ${prompt}`
      : prompt;
    // Meshy's: `src.turn` when the file faces Tripo's front rather than
    // glTF's, and a live rig Meshy already made of it (until when).
    if (model.provider === 'meshy')
      return {
        ...out(
          model.endpoint,
          {
            url: models[0],
            rig: src.rig || null,
            until: src.until || null,
            turn: !!src.turn,
            asset: src.asset || null,
          },
          'post',
        ),
        prompt: named,
        chain: { go: model.post, actions: actions || [] },
      };
    return {
      ...out(
        model.endpoint,
        {
          url: models[0],
          rig: src.rig || null,
          type: src.type || null,
          asset: src.asset || null,
          turned: !!src.turned,
          front: !!src.front,
        },
        'post',
      ),
      prompt: named,
      chain: { go: model.post, motions: motionsOf(body) },
    };
  }
  // A page, from any page model: Claude, GPT, Gemini, Grok, Kimi or MiniMax.
  if (body.medium === 'code')
    return out(model.endpoint, {
      model: model.id,
      prompt,
      images,
      codes,
      ...(effort ? { effort } : {}),
      ...(format ? { format } : {}),
      // A skill is written from the canvas flow before it; any other page
      // reads the documents feeding it (a calendar or task list keeps from them).
      ...(body.context ? { context: body.context } : {}),
      // The design system the page is made or edited with, and the site
      // data it shows (splitCodes).
      ...(refs.system ? { system: refs.system } : {}),
      ...(refs.data ? { data: refs.data } : {}),
      // Its attached videos' storyboards, the last of its images, by name
      // (server/videoSheet.js withBoards).
      ...(refs.boards?.length ? { boards: refs.boards } : {}),
      // A Design-tab agent edit: the layer it points at, and what was
      // asked before on this page.
      ...(body.focus?.trim() ? { focus: body.focus.trim() } : {}),
      // The pictures and videos made alongside it, and where each goes.
      ...(body.making?.trim() ? { making: body.making.trim() } : {}),
      // …and the plan it follows, or the direction it takes.
      ...(body.brief?.trim() ? { brief: body.brief.trim() } : {}),
      // …and the pages of the site it's a page of.
      ...(body.site?.trim() ? { site: body.site.trim() } : {}),
      // What the person typed, when a review rewrote it into this prompt.
      ...(body.asked?.trim() ? { asked: body.asked.trim() } : {}),
      ...(body.history?.length
        ? { history: body.history.map((x) => x.trim()) }
        : {}),
      // …and the skills and pages it read for the request first.
      ...(body.reads?.length ? { reads: body.reads } : {}),
      // A new site's look, picked before its first run (taste.js).
      ...(validTaste(body.taste) ? { taste: body.taste } : {}),
      // A new page made to match the page it's given, not an edit of it
      // (the Design tab's Pages).
      ...(body.fresh === true ? { fresh: true } : {}),
      // A page made as another kind of file (a table page wired into
      // slides), read for what it says and written from whole, never edited
      // (models.js pageIsMaterial).
      ...(body.material === true ? { material: true } : {}),
    });
  // Google runs in the background; it inlines the images itself.
  // Nano Banana also takes how long it thinks, and makes `n` images; 3.0
  // draws on transparency when asked, as GPT Image does. Its page model
  // (Gemini 3.8 Flash) takes a page run's input, above.
  if (model.provider === 'google' && body.medium !== 'code')
    return out(model.endpoint, {
      model: model.version,
      prompt,
      ar,
      res,
      images,
      ...(body.medium === 'image' ? { effort, n } : {}),
      ...(body.medium === 'image' &&
      model.transparent &&
      (body.background === 'transparent' || asksTransparent(prompt))
        ? { background: 'transparent' }
        : {}),
    });
  // OpenRouter's Image API, in the background, which sends the
  // reference images inline (server/openrouter.js).
  if (model.provider === 'openrouter')
    return out(model.endpoint, {
      model: model.version,
      prompt,
      ar,
      images,
      ...(model.route ? { only: model.route } : {}),
    });
  if (model.provider === 'meshy') {
    if (!images.length && prompt.length > model.maxPrompt)
      throw new Error(
        `${model.name} takes prompts up to ${model.maxPrompt} characters.`,
      );
    return out(model.endpoint, meshyRequest(model, { prompt, res, images }));
  }
  if (model.provider === 'tripo') {
    // Rigging the result runs as a chain after the generation.
    const chain =
      rigging && rigging !== 'off'
        ? { go: rigging, motions: motionsOf(body) }
        : undefined;
    // One image makes a model of that image; otherwise the prompt describes it.
    const base = {
      model: model.version,
      texture: true,
      pbr: true,
      ...tripoTexture(model.version),
      ...tripoFaces(model.version, res === 'ultra'),
      // Ultra is the detailed texture on Tripo's Ultra geometry.
      ...(res === 'ultra'
        ? { texture_quality: 'detailed', geometry_quality: 'detailed' }
        : res
          ? { texture_quality: res }
          : {}),
    };
    if (images.length)
      return {
        ...out(
          model.endpoint,
          { ...base, input: images[0] },
          'generation/image-to-model',
        ),
        chain,
        // Claude checks the reference first (plannedSubmit), in the background.
        plan: true,
      };
    if (prompt.length > model.maxPrompt)
      throw new Error(
        `${model.name} takes prompts up to ${model.maxPrompt.toLocaleString('en-US')} characters.`,
      );
    return {
      ...out(model.endpoint, { ...base, prompt }, 'generation/text-to-model'),
      chain,
    };
  }
  if (model.provider === 'xai')
    return out(
      model.endpoint,
      videoRequest(model, { prompt, ar, res, dur, images }),
      'videos/generations',
    );
  if (model.provider === 'minimax')
    return out(
      model.endpoint,
      minimaxRequest(model, { prompt, ar, res, dur, images, videos }),
      'v2/video_generation',
    );
  if (model.provider === 'meta' && body.medium === 'video') {
    if (!refs.draft && !videos.length && /@PreviousVideo\b/.test(prompt))
      throw new Error(
        'Attach a clip as a reference for Muse Video 2 to continue.',
      );
    return out(
      model.endpoint,
      museVideoRequest(model, { prompt, ar, res, dur, images, videos, audios }),
      'videos',
    );
  }
  // Muse Image runs in the background, which picks the endpoint:
  // edits when it has images (server/meta.js).
  if (model.provider === 'meta' && body.medium === 'image')
    return out(
      model.endpoint,
      museImageRequest(model, { prompt, ar, n, effort, images }),
    );
  // FLUX 3 is polled at the link its submission returns (server/bfl.js).
  if (model.provider === 'bfl' && body.medium === 'image')
    return out(
      model.endpoint,
      fluxImageRequest(model, {
        prompt,
        ar,
        res,
        images,
        fit: body.fit === true,
      }),
      'flux-3-image',
    );
  if (model.provider === 'bfl')
    return out(
      model.endpoint,
      fluxVideoRequest(model, { prompt, ar, res, dur, images }),
      'flux-3-video',
    );
  // A HeyGen talking photo (server/heygen.js): the person in one photo
  // says the prompt in a HeyGen voice, or the sound wired in.
  if (providerOf(model.endpoint) === 'heygen') {
    // The first pass (before references are looked up) can't count images.
    if (!refs.draft && images.length !== 1)
      throw new Error(
        `${model.name} needs one photo of a person to make talk.`,
      );
    if (!voice && !audios.length)
      throw new Error(`Pick a voice for ${model.name}.`);
    return out(
      model.endpoint,
      heygenVideoRequest(model, { prompt, images, audios, ar, res, voice }),
    );
  }
  // A layer split (Seedream 5.0 Pro's layer decomposition): one image, and
  // what to separate, when something was said.
  if (model.layers) {
    if (!refs.draft && images.length !== 1)
      throw new Error(`${model.name} needs one image to split.`);
    return out(model.endpoint, {
      model: model.version,
      image: images[0],
      prompt: prompt === LAYERS_PROMPT ? '' : prompt,
      layers: true,
    });
  }
  if (model.provider === 'byteplus' && body.medium === 'image')
    return out(
      model.endpoint,
      // Seedream 5.5 draws on transparency when asked, as GPT Image is.
      seedreamRequest(model, {
        prompt,
        ar,
        res,
        images,
        n,
        background:
          body.background === 'transparent' || asksTransparent(prompt)
            ? 'transparent'
            : undefined,
      }),
      'images/generations',
    );
  // A final from a Seedance draft (`finalOf`, the draft's take): only its
  // task goes, at FINAL_RES; the first pass, before it's looked up
  // (`refs.final`), checks it can be one.
  if (body.finalOf != null) {
    if (!model.draft || body.medium !== 'video')
      throw new Error(
        `${model.name} can't use drafts: only Seedance 2.5 makes them.`,
      );
    if (images.length || videos.length)
      throw new Error(
        'A final is made from its draft alone, with no reference files.',
      );
    if (!refs.final) {
      if (refs.draft)
        return out(model.endpoint, {}, 'contents/generations/tasks');
      throw new Error('That draft can’t be made final.');
    }
    return {
      ...out(
        model.endpoint,
        seedanceFinalRequest(model, { task: refs.final.task, res: FINAL_RES }),
        'contents/generations/tasks',
      ),
      // Billed as its draft: at the lower rate when that had clips.
      ...(refs.final.video ? { videoRate: true } : {}),
    };
  }
  if (model.provider === 'byteplus')
    return out(
      model.endpoint,
      seedanceRequest(model, { prompt, ar, res, dur, images, videos, draft }),
      'contents/generations/tasks',
    );
  if (model.provider === 'kling') {
    if (prompt.length > model.maxPrompt)
      throw new Error(
        `${model.name} takes prompts up to ${model.maxPrompt.toLocaleString('en-US')} characters.`,
      );
    const { path, input } = klingRequest(model, {
      prompt,
      ar,
      res,
      dur,
      sound,
      images,
    });
    return out(model.endpoint, input, path);
  }
  if (imageTool(model)) {
    // The first pass (before references are looked up) can't count images.
    if (!refs.draft && images.length !== 1)
      throw new Error(
        `${model.name} needs one image to ${model.cutout ? 'cut out' : model.layers ? 'split' : 'upscale'}.`,
      );

    // GPT Image redraws the image on transparency, told what it shows.
    if (model.cutout && model.provider === 'openai')
      return out(model.endpoint, {
        model: model.version,
        prompt: cutoutPrompt(prompt),
        res,
        quality,
        n: 1,
        images: images.slice(0, 1),
        background: 'transparent',
        fit: true,
      });
    return out(model.endpoint, { image: images[0], prompt });
  }
  if (model.provider === 'ideogram')
    return out(
      model.endpoint,
      {
        prompt,
        size: IDEOGRAM_SIZES[res][ar],
        quality,
        num_images: n,
        images,
      },
      'image/generate/ideogram-4-5',
    );
  if (model.provider === 'openai' && body.medium === 'image')
    return out(model.endpoint, {
      model: model.id,
      prompt,
      ar,
      res,
      quality,
      n,
      images,
      // An edit: only the marked area of the first image changes.
      ...(refs.mask && model.masks ? { mask: refs.mask } : {}),
      // An outpaint: new space around the first image, filled; the result
      // takes the shape of the image with it.
      ...(!refs.mask && model.masks && images.length && validPad(body.pad)
        ? { pad: body.pad, fit: true }
        : {}),
      // The result takes the first image's shape: asked for (`fit`, the
      // editor's Original ratio), and by default for a marked edit.
      ...((body.fit != null ? body.fit === true : !!refs.mask) && images.length
        ? { fit: true }
        : {}),
      // Relight: only the light comes from what's made (relight.js).
      ...(body.keepDetail === true && !refs.mask && images.length
        ? { keepDetail: true, fit: true }
        : {}),
      // A transparent PNG: asked for (Regenerate on a cutout), or when the
      // prompt asks for one.
      ...(body.background === 'transparent' || asksTransparent(prompt)
        ? { background: 'transparent' }
        : {}),
    });
  const withImages = images.length ? { image_urls: images } : {};
  switch (model.id) {
    case 'grok-imagine-2':
      return out(model.endpoint, {
        prompt,
        aspect_ratio: ar,
        resolution: res,
        ...withImages,
      });
    case 'soul-2':
      return out(model.endpoint, {
        prompt,
        aspect_ratio: ar,
        resolution: res,
        batch_size: 1,
        enhance_prompt: true,
      });
    // MiniMax H3's three routes: text, one image as the first frame (the
    // clip takes its shape), or references.
    case 'minimax-h3': {
      const root = 'minimax/h3';
      const base = { prompt, duration: dur, resolution: '2K' };
      if (!images.length && !videos.length)
        return out(`${root}/text-to-video`, { ...base, aspect_ratio: ar });
      if (images.length === 1 && !videos.length)
        return out(`${root}/image-to-video`, {
          ...base,
          image_url: images[0],
          // H3 takes a ratio here too; auto follows the image.
          aspect_ratio: 'auto',
        });
      return out(`${root}/reference-to-video`, {
        ...base,
        aspect_ratio: ar,
        ...withImages,
        ...(videos.length ? { video_urls: videos } : {}),
      });
    }
    case 'kling-3-pro': {
      const base = { prompt, duration: dur, sound: 'on' };
      if (images.length)
        return out('kling-video/v3.0/pro/image-to-video', {
          ...base,
          image_url: images[0],
        });
      return out('kling-video/v3.0/pro/text-to-video', {
        ...base,
        aspect_ratio: ar,
      });
    }
    // Kling 4.0 makes sound on every route; Higgsfield has no setting for it.
    case 'kling-4.0': {
      const root = 'kling-video/v4.0';
      const base = { prompt, duration: dur, resolution: res };
      if (!images.length && !videos.length)
        return out(`${root}/text-to-video`, { ...base, aspect_ratio: ar });
      if (images.length === 1 && !videos.length)
        return out(`${root}/image-to-video`, {
          ...base,
          image_url: images[0],
        });
      return out(`${root}/reference-to-video`, {
        ...base,
        aspect_ratio: ar,
        ...withImages,
        ...(videos.length ? { video_urls: videos } : {}),
      });
    }
    // Wan 3.0 and its fast Prime mode, with sound, on the same three routes
    // as MiniMax H3: text, one image as the first frame (`adaptive`: the
    // clip takes its shape), or references.
    case 'wan-3.0':
    case 'wan-3.0-prime': {
      const root = model.endpoint.replace(/\/text-to-video$/, '');
      const base = {
        prompt,
        duration: dur,
        resolution: res,
        generate_audio: true,
      };
      if (!images.length && !videos.length)
        return out(`${root}/text-to-video`, { ...base, aspect_ratio: ar });
      if (images.length === 1 && !videos.length)
        return out(`${root}/image-to-video`, {
          ...base,
          image_url: images[0],
          aspect_ratio: 'adaptive',
        });
      return out(`${root}/reference-to-video`, {
        ...base,
        aspect_ratio: ar,
        ...withImages,
        ...(videos.length ? { video_urls: videos } : {}),
      });
    }
    // HappyHorse 1.1: its image routes take no ratio.
    case 'happy-horse-1.1': {
      const root = 'alibaba/happy-horse/v1.1';
      const base = { prompt, duration: dur, resolution: res };
      if (!images.length)
        return out(`${root}/text-to-video`, { ...base, aspect_ratio: ar });
      if (images.length === 1)
        return out(`${root}/image-to-video`, { ...base, image_url: images[0] });
      return out(`${root}/reference-to-video`, { ...base, ...withImages });
    }
    // Qwen Image 3 edits when given images (up to three, in order).
    case 'qwen-image-3': {
      const base = { prompt, aspect_ratio: ar, resolution: res };
      if (images.length)
        return out('alibaba/qwen-image-3/edit', { ...base, ...withImages });
      return out(model.endpoint, base);
    }
  }
  throw new Error('This model is not available.');
}
/** Output media from a completed provider result, whatever shape the model returns. */
export function outputsOf(medium, result) {
  const list =
    medium === 'image'
      ? result.images || (result.image ? [result.image] : [])
      : result.videos || (result.video ? [result.video] : []);
  return list
    .map((x) => (typeof x === 'string' ? { url: x } : x))
    .filter((x) => x?.url);
}
export function safeOutputUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new Error('Unexpected output URL.');
  const hosts = [
    'higgsfield.ai',
    'cloudfront.net',
    'tripo3d.ai',
    'tripo3d.com',
    'meshy.ai',
    'x.ai',
    // MiniMax's video links (its docs show both CDNs).
    'hailuoai.com',
    'minimax.io',
    // Kling's (its docs show these CDNs; outputs are kept 30 days).
    'klingai.com',
    'kechuangai.com',
    'inkwai.com',
    // BytePlus's (Volcengine object storage; links last 24 hours), and its
    // own domain, for Vision AI's videos (links last an hour).
    'volces.com',
    'bytepluses.com',
    // Black Forest Labs' signed delivery links (delivery.<region>.bfl.ai),
    // which last an hour or two.
    'bfl.ai',
    // fal's CDN (v3.fal.media and the like).
    'fal.media',
    // HeyGen's presigned video links (files.heygen.ai and the like).
    'heygen.ai',
    'heygen.com',
    'ideogram.ai',
    'magnific.com',
    'freepik.com',
  ];
  if (!hosts.some((h) => url.hostname === h || url.hostname.endsWith('.' + h)))
    throw new Error('Output host is not approved for storage.');
  return url.href;
}
export async function provider(path, method = 'GET', body, timeout = 25000) {
  const response = await fetch('https://api.higgsfield.ai/' + path, {
    method,
    headers: {
      Authorization: `Key ${keyFor('higgsfield')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = new Error(
      `Higgsfield rejected the request (${response.status}).`,
    );
    e.status = response.status;
    throw e;
  }
  return data;
}
// Some hosts (Tripo's renders, for one) label files generically; images and
// GLBs are then recognised by their first bytes below.
const GENERIC = ['application/octet-stream', 'binary/octet-stream', ''];
const MEDIA_TYPES = {
  image: ['image/jpeg', 'image/png', 'image/webp', ...GENERIC],
  // A video labelled generically is told by its first bytes too.
  video: ['video/mp4', 'video/webm', ...GENERIC],
  // CDNs often label GLB files generically; the magic bytes are checked below.
  '3d': ['model/gltf-binary', ...GENERIC],
};
/** A provider's file, read up to `limit` bytes (100 MB unless the caller
    allows more). One over it fails with `tooLarge` set. */
export async function limitedMedia(
  url,
  medium = 'image',
  { limit = 100 * 1024 * 1024 } = {},
) {
  const response = await fetch(safeOutputUrl(url), {
    redirect: 'error',
    signal: AbortSignal.timeout(medium === '3d' ? 20000 : 12000),
  });
  return readMediaResponse(response, medium, limit);
}

/** Authenticated downloads and CDN files share the same size and type checks. */
export async function readMediaResponse(response, medium, limit) {
  if (!response.ok) throw new Error('Output download failed.');
  let mime = (response.headers.get('content-type') || '').split(';')[0];
  if (!(MEDIA_TYPES[medium] || []).includes(mime))
    throw new Error('Unexpected generated media format.');
  const tooLarge = () =>
    Object.assign(
      new Error(
        `Generated file exceeds the ${Math.round(limit / 1048576)} MB limit.`,
      ),
      { tooLarge: true },
    );
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const reader = response.body.getReader();
  // A file of known length fills one buffer as it arrives, rather than
  // being held twice while its pieces join: for a model of 100 MB or more,
  // that's memory a background run needs to simplify it.
  const length = Number(response.headers.get('content-length')) || 0;
  const whole = length ? Buffer.allocUnsafe(length) : null;
  let size = 0,
    filled = 0;
  const chunks = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.byteLength > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    // Past the stated length, the rest is kept in pieces.
    if (whole && !chunks.length && filled + value.byteLength <= length) {
      whole.set(value, filled);
      filled += value.byteLength;
    } else chunks.push(value);
    size += value.byteLength;
  }
  const body = !whole
    ? Buffer.concat(chunks)
    : chunks.length
      ? Buffer.concat([whole.subarray(0, filled), ...chunks])
      : whole.subarray(0, filled);
  if (medium === 'image') {
    const head = body.subarray(0, 12);
    mime =
      head.subarray(0, 4).toString('hex') === '89504e47'
        ? 'image/png'
        : head.subarray(0, 3).toString('hex') === 'ffd8ff'
          ? 'image/jpeg'
          : head.subarray(0, 4).toString('latin1') === 'RIFF' &&
              head.subarray(8, 12).toString('latin1') === 'WEBP'
            ? 'image/webp'
            : null;
    if (!mime)
      throw new Error('Generated file is not a PNG, JPEG or WebP image.');
  }
  if (medium === 'video' && GENERIC.includes(mime)) {
    // An MP4 has its ftyp box first; a WebM starts with EBML's magic.
    mime =
      body.subarray(4, 8).toString('latin1') === 'ftyp'
        ? 'video/mp4'
        : body.subarray(0, 4).toString('hex') === '1a45dfa3'
          ? 'video/webm'
          : null;
    if (!mime) throw new Error('Generated file is not an MP4 or WebM video.');
  }
  if (medium === '3d') {
    if (body.subarray(0, 4).toString('latin1') !== 'glTF')
      throw new Error('Generated file is not a GLB model.');
    mime = 'model/gltf-binary';
  }
  return { body, mime, size };
}
