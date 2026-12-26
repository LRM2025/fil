import {
  take,
  updateJob,
  settleCredits,
  costCents,
  saveOutputs,
} from './jobs.js';
import { googleRun } from './google.js';
import { TURNAROUND_GUIDE } from './plan3d.js';
import { RESTYLE_WORDS_MAX } from '../src/backend/model3d/runs.js';

/* The 3D editor's restyle runs (src/backend/model3d/repaint.js): Nano
   Banana 2.1 redraws a sheet of the model the editor rendered at rest from
   four sides (front, its right, back, its left), and for a repaint its
   head close up from the front, in a style; for the magic brush, only the
   area a second picture marks, as described.

   - Repaint keeps every view where and as it is, so the editor can paint
     the restyled views back onto the model's own texture through its UVs:
     its shape, skeleton and motions stay.
   - Remake's first step redraws it as a clean, 3D-ready turnaround in the
     style (TURNAROUND_GUIDE), which may change its proportions (an anime
     face, a chibi build), for Tripo to model again.

   Runs in the background, as every Nano Banana image does; the
   sheet comes from the run's own folder, and the picture it makes is the
   run's output, in the library. */

export const RESTYLE_MODEL = 'google/gemini-nano-banana-2.1';
// The sheet's shape (four views across) and the picture's size.
export const RESTYLE_SETTINGS = {
  model: 'gemini-nano-banana-2.1',
  ar: '21:9',
  res: '4k',
  effort: 'medium',
  n: 1,
};

/** Each style, as the image model is told it. */
export const RESTYLES = {
  anime: {
    label: 'Anime',
    words:
      'anime cel shading, as in a TV anime key visual: flat colours with one crisp shadow tone and a little light rim, clean shapes, soft gradients in the hair, a bright clean palette, large expressive eyes drawn in anime style on the face',
    remake:
      'an anime character design: anime proportions and an anime face (large expressive eyes, a small nose and mouth), cel-shaded flat colours',
  },
  game: {
    label: 'Stylised game',
    words:
      'a stylised game’s hand-painted textures, as in World of Warcraft or Fortnite: painterly brushwork with the light and shade painted into the colours, soft warm highlights, saturated readable colours, chunky clear details',
    remake:
      'a stylised game character: slightly chunky, heroic proportions with larger hands, feet and head, hand-painted textures with painterly light and shade, saturated readable colours',
  },
  photo: {
    label: 'Photoreal',
    words:
      'photoreal: real materials as a high-end photographic scan would show them (skin with pores and subtle colour, woven fabric, worn leather, metal with real reflections), natural colours, soft even studio light',
    remake:
      'a photoreal character: real human proportions, lifelike skin, hair and materials, natural colours, as a high-end photographic scan',
  },
};

/** What Nano Banana is asked: a repaint keeps the sheet's every view as it
    is, its surfaces in the style, a close-up of its head (`head`) drawn as
    the front view's in finer detail; a remake redraws it as a turnaround
    in the style, for Tripo. `words` are the person's own, added. */
export function restylePrompt({
  to,
  words = '',
  remake = false,
  head = false,
}) {
  const st = RESTYLES[to];
  const extra = String(words || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RESTYLE_WORDS_MAX);
  if (remake && to === GEAR_UP) return gearPrompt(extra);
  if (remake)
    return [
      `This sheet shows one 3D model rendered from four sides, a quarter turn apart, left to right: its front, its right side, its back and its left side. Redraw it as ${st.remake}.`,
      extra ? `Also: ${extra}.` : '',
      'Keep its design: the same clothes, armour, hair style, colours of each part, markings and what it holds. Draw it as a sheet for turning into a 3D model:',
      TURNAROUND_GUIDE,
      // (A drawn baseline has to be painted out before Tripo reads the sheet.)
      'Draw no ground line, floor or shadow under the views: the views simply stand level on the plain background.',
    ]
      .filter(Boolean)
      .join(' ');
  const n = head ? 'five' : 'four';
  return [
    `This sheet shows one 3D model rendered from four sides, a quarter turn apart, left to right: its front, its right side, its back and its left side${head ? ', then, at the right end, a close-up of its head from the front' : ''}. Repaint it in ${st.words}.`,
    extra ? `Also: ${extra}.` : '',
    `It is a texture reference that will be painted back onto the model, so keep every view exactly where it is and exactly its shape: the same silhouette, outline, pose, proportions, size and position of every part, in all ${n} views, on the same plain flat grey background. Change only how its surfaces look: their colours, shading and texture, in that style.`,
    head
      ? 'The close-up is the same head as the front view, larger and cropped at its edges: paint its face, eyes, hair and colours the same as in the front view, in finer detail, keeping its eyes, brows, nose and mouth exactly where they are in the close-up.'
      : '',
    `Keep its design: the same clothes, armour, hair, colours of each part, markings and face, and keep the ${n} views consistent with each other. No new objects, no text, no labels, no ground, no shadows on the background.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/* Gear up: the character made again with Tripo wearing new gear, as one
   rigged model, as a game's characters are made (the gear test, round 30:
   pieces fitted on afterwards scored 7, 9 and 2; the same gear made with
   her, 10, 9 and 9). Its turnaround redraws the four-side sheet with the
   gear worn and everything else kept; what it holds is left out, its hands
   empty, since held things are made apart and put in its hands. */
export const GEAR_UP = 'gear';
/** What Nano Banana is asked for a gear up's turnaround: `words`, what
    it wears. */
export function gearPrompt(words) {
  return [
    'This sheet shows one 3D character rendered from four sides, a quarter turn apart, left to right: its front, its right side, its back and its left side.',
    `Redraw it as the same character, now wearing: ${words}.`,
    'Keep everything else exactly as it is: the same face, body, proportions, skin, hair, clothes, colours and markings. The new gear is worn as it would be: a helmet or hat sits on the head at the brow with the face showing under it, armour lies on the body, a cape or cloak hangs from the shoulders as thin cloth. Its hands are empty and open, a little away from the body, holding nothing: anything it holds is made separately.',
    'Draw it as a sheet for turning into a 3D model:',
    TURNAROUND_GUIDE,
    'Draw no ground line, floor or shadow under the views: the views simply stand level on the plain background.',
  ].join(' ');
}

/** What the magic brush asks: the area the mask marks (a second picture,
    the same sheet with that area white) redrawn as `words` say, the rest
    of the sheet kept, every view where and as it is, since the editor
    paints that area back onto the model's own texture. */
export function brushPrompt({ words = '' }) {
  const said = String(words || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RESTYLE_WORDS_MAX);
  return [
    'The first picture shows one 3D model rendered from four sides, a quarter turn apart, left to right: its front, its right side, its back and its left side. The second picture is a mask of the same sheet: white marks one area of the model’s surface, black is everything else.',
    `Repaint only the marked area, as described: ${said}.`,
    'It is a texture reference that will be painted back onto the model, so keep every view exactly where it is and exactly its shape: the same silhouette, outline, pose, proportions, size and position of every part, in all four views, on the same plain flat grey background. Change only how the surface looks inside the marked area: its colours, pattern, material and markings, painted onto the surface (nothing standing out from it), consistent between the views that see it, and blending into its surroundings at the edge of the area.',
    'Keep everything outside the marked area exactly as it is. No new objects, no text unless the description asks for it, no labels, no ground, no shadows on the background, and don’t draw the mask.',
  ].join(' ');
}

/** What Remake's Tripo run is asked (Claude's plan reads it, and the
    library shows it): the model, as the style draws it. */
export function remakePrompt({ name, to, words = '' }) {
  const extra = String(words || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RESTYLE_WORDS_MAX);
  if (to === GEAR_UP)
    return `${String(name || 'The character').slice(0, 60)}, wearing ${extra}, made as one character: the gear worn on the body (a helmet open at the face, a cape as thin cloth from the shoulders), its hands empty.`;
  return `${String(name || 'The model').slice(0, 60)}, remade as ${RESTYLES[to].remake}${extra ? `. ${extra}` : ''}.`;
}

/** Where a run's sheet is: the file the editor sent into its folder; a
    magic brush's mask beside it. */
export const sheetPath = (job) => `${job.workspace_id}/${job.id}/part.png`;
export const maskPath = (job) => `${job.workspace_id}/${job.id}/mask.png`;

/** Runs restyle job `jobId` (reserved, queued) in the background:
    Nano Banana redraws its sheet, the picture is saved as its output and
    the run is settled on what Google reports. */
export async function runRestyle(admin, { jobId }) {
  const job = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: 'google:' + jobId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId)
      .eq('status', 'queued')
      .is('provider_request_id', null)
      .select()
      .maybeSingle(),
  );
  if (!job) return;
  let received = false,
    cost = null;
  try {
    const signed = take(
      await admin.storage.from('library').createSignedUrl(sheetPath(job), 3600),
    );
    // The magic brush's mask goes with its sheet.
    const mask = await admin.storage
      .from('library')
      .createSignedUrl(maskPath(job), 3600);
    const images = [
      signed.signedUrl,
      ...(!mask.error && mask.data?.signedUrl ? [mask.data.signedUrl] : []),
    ];
    const { files, usage } = await googleRun(
      { ...RESTYLE_SETTINGS, prompt: job.prompt, images },
      'image',
    );
    received = true;
    cost = usage || null;
    const now = take(
      await admin
        .from('generation_jobs')
        .select('status')
        .eq('id', jobId)
        .single(),
    );
    if (now.status !== 'in_progress') return; // stopped while it ran
    await saveOutputs(admin, job, files.slice(0, 1));
    await updateJob(admin, jobId, {
      status: 'completed',
      error: null,
      usage: usage || null,
    });
    await settleCredits(admin, jobId, costCents('google', usage));
  } catch (e) {
    console.error('Restyle failed', jobId, e?.message);
    await updateJob(
      admin,
      jobId,
      {
        status: e.blocked ? 'nsfw' : 'failed',
        error: received
          ? 'The picture came back but couldn’t be saved.'
          : e.blocked
            ? 'Google’s safety filters stopped this picture.'
            : e.status === 429
              ? 'Google is busy just now. Try again shortly.'
              : 'Google couldn’t redraw the model this time. Try again.',
        ...(cost ? { usage: cost } : {}),
      },
      // (Made all the same, so Google was paid.)
      { spent: received ? (costCents('google', cost) ?? null) : 0 },
    );
  }
}
