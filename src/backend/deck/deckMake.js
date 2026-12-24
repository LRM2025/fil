import { creditsFor, settingsFor } from '../../../server/models.js';
import {
  regenCost,
  regenPrompt,
  regenRefs,
  regenSettings,
} from '../design/regen.js';
import { videoSettings } from '../design/agentMedia.js';

/* What a slide's Generate makes (GeneratePop.jsx): a picture, a video, a
   page (a Code node's HTML, an animated scene) or a 3D model, for a
   picture's place or as a new thing on the slide. The canvas runs it
   beside the deck (WorkspaceCanvas.jsx deckMakers) from these, so the
   price shown is the one the server quotes. Plain functions, as Design's
   Regenerate has them (design/regen.js). */

export const MAKE_LABEL = {
  image: 'Picture',
  video: 'Video',
  code: 'Page',
  '3d': '3D',
};
export const MAKE_NOUN = {
  image: 'picture',
  video: 'video',
  code: 'page',
  '3d': '3D model',
};
// A page made for a slide: a scene that plays by itself, in a 16:9 box.
export const CODE_FORMAT = 'motion';

/** Whether `model` can start from a picture. */
export const takesPicture = (model) => (model?.images ?? 0) > 0;

/** The run's settings: one picture or video in the box's shape (`w` × `h`
    slide pixels), a scene page, or a 3D model as the model makes it. */
export function makeSettings(kind, model, { w = 0, h = 0 } = {}) {
  if (kind === 'image') return regenSettings(model, w, h);
  if (kind === 'video') return videoSettings(model, w, h);
  if (kind === 'code')
    return settingsFor(model, { format: CODE_FORMAT, effort: 'medium' });
  return settingsFor(model, {});
}

/** The reference the run sends: the picture there now (`ref`, a library
    file's id), when it starts from it and the model takes one. A page
    starts from words alone. */
export const makeRefs = (kind, model, ref, fromPicture) =>
  kind === 'image'
    ? regenRefs(model, ref, fromPicture)
    : kind !== 'code' && fromPicture && ref && takesPicture(model)
      ? [ref]
      : [];

/** What the model is asked. A picture started from the one there now is
    redrawn as described; a page is told it plays in the box. */
export function makePrompt(kind, prompt, refs = [], { w = 0, h = 0 } = {}) {
  if (kind === 'image') return regenPrompt(prompt, refs.length > 0);
  if (kind === 'code')
    return `${prompt}\n\nIt plays on a presentation slide, in a box ${Math.round(w)} × ${Math.round(h)} pixels: fill the box edge to edge, with nothing around it, and keep it running by itself.`;
  if (kind === 'video' && refs.length)
    return `${prompt}\n\nStart from the picture given, as its first frame.`;
  return prompt;
}

/** Whether a 3D run from a picture is checked by Claude first (Tripo's). */
const planned = (kind, model, refs) =>
  kind === '3d' && refs.length > 0 && model?.provider === 'tripo';

/** The most it costs, in cents, as the server's quote works it out. */
export function makeCost(
  kind,
  model,
  { w = 0, h = 0, ref = null, fromPicture = false, prompt = '' } = {},
) {
  if (!model) return 0;
  if (kind === 'image')
    return regenCost(model, { w, h, ref, fromPicture, prompt });
  const refs = makeRefs(kind, model, ref, fromPicture);
  return creditsFor(model, {
    ...makeSettings(kind, model, { w, h }),
    refs: refs.length,
    chars: makePrompt(kind, prompt, refs, { w, h }).length,
    ...(planned(kind, model, refs) ? { planned: true } : {}),
  });
}

/** The run as generate takes it ({ medium, prompt, settings, references,
    and a page's `fresh`, a 3D model's `planned` }). */
export function makeRun(
  kind,
  model,
  { w = 0, h = 0, ref = null, fromPicture = false, prompt = '' } = {},
) {
  const refs = makeRefs(kind, model, ref, fromPicture);
  return {
    medium: kind,
    model: model.id,
    prompt: makePrompt(kind, prompt, refs, { w, h }),
    ...makeSettings(kind, model, { w, h }),
    references: refs,
    ...(kind === 'code' ? { fresh: true } : {}),
    ...(planned(kind, model, refs) ? { planned: true } : {}),
  };
}

/** A new thing's box on the slide (1920 × 1080): a picture's, video's or
    page's 16:9, a 3D model's square, as big as fits a little inside it. */
export function makeBox(kind) {
  const [w, h] = kind === '3d' ? [760, 760] : [1100, 619];
  return { x: Math.round((1920 - w) / 2), y: Math.round((1080 - h) / 2), w, h };
}
