import {
  creditsFor,
  settingsFor,
  nearestRatio,
} from '../../../server/models.js';
import {
  regenSettings,
  regenRefs,
  regenPrompt,
  takesPicture,
} from '../design/regen.js';
import { motionPrompt } from './motionAsk.js';
import { startModelFor } from '../lastModels.js';
import { fileSpan } from './speedMap.js';

/* A new picture, video or motion design for one of a video edit's clips,
   as it's run on the canvas (WorkspaceCanvas videoHost.make): its
   settings, references, what the model is asked and the most it costs.
   Generate's popover (ClipMedia.jsx) and the agent's asks (AgentTab.jsx) both
   price runs here, so each shows what the server will quote. */

export const KIND_WORD = {
  image: 'picture',
  video: 'video',
  motion: 'motion design',
  code: 'motion design',
};
// The medium each is made in (lastModels.js): motion design is code.
export const mediumOf = (k) => (k === 'motion' ? 'code' : k);
// Motion design starts on the model last used for code, else Opus 5.6
// (Product launch's scenes are made on it).
export const MOTION_MODEL = 'claude-opus-5-6';

/** The model a `kind` run starts on, one of `models` (those that can run
    here): the one last used for its medium (`last`, lastModels.js), else
    its default (motion design: Opus 5.6), else the first. */
export function usualModel(kind, models = [], last = {}) {
  const m = startModelFor(mediumOf(kind), {
    last:
      last[mediumOf(kind)] ?? (kind === 'motion' ? MOTION_MODEL : undefined),
    ready: (x) => models.some((y) => y.id === x.id),
  });
  return (m && models.find((x) => x.id === m.id)) || models[0] || null;
}

/** A video's lengths to pick from: the model's own, or every second of
    its range. */
export const lengthsOf = (m) =>
  m.durRange
    ? Array.from(
        { length: Math.floor(m.durRange[1]) - Math.ceil(m.durRange[0]) + 1 },
        (_, i) => Math.ceil(m.durRange[0]) + i,
      )
    : m.dur || [];
/** How much of its file clip `c` plays: its length at its speed (a 4 s
    clip at 2× plays 8 s, at 0.5× 2 s; a picture isn't sped up), the video
    a run makes for it keeping that speed (edit.js replaceMedia). */
export const playsFor = (c) => (c.kind === 'video' ? fileSpan(c) : c.dur);
/** The shortest length that covers `want` seconds, else the longest. */
export const lengthFor = (m, want) => {
  const list = lengthsOf(m);
  return list.find((d) => d >= want - 1e-3) ?? list.at(-1) ?? null;
};

/** Run `kind` (image, video or motion) for clip `c` on `model`, in a video
    of `frame` ({ w, h }) and `shape` ('16:9'): `text` is what it shows or
    what happens; `ar` and `dur` the shape and length picked (else the
    model's nearest to the frame, and its shortest length that covers the
    clip as it plays, playsFor); `from` starts from the picture there now (when the model can);
    `keep` shows the picture's own parts in motion design, `effort` how
    hard its model works. { settings, references, prompt (what the model
    is asked), words (what its node keeps), cost, from, ar, dur, effort } */
export function runFor({
  c,
  kind,
  model,
  text = '',
  frame,
  shape = '16:9',
  ar: want = null,
  dur: len = null,
  from = false,
  keep = true,
  effort = null,
}) {
  const motion = kind === 'motion';
  const efforts = motion ? model?.effort || [] : [];
  const how = efforts.includes(effort)
    ? effort
    : model?.defaults?.effort || efforts[0] || null;
  const shapes = model?.ar || [];
  const ar = shapes.includes(want)
    ? want
    : shapes.length
      ? nearestRatio(shapes, frame.w, frame.h)
      : null;
  const dur =
    kind === 'video' && model
      ? lengthsOf(model).includes(len)
        ? len
        : lengthFor(model, playsFor(c))
      : null;
  // The picture there now, which a run can start from.
  const ref = c.kind === 'image' ? c.asset : null;
  const starts = !!ref && !!from && takesPicture(model);
  const words = String(text || '').trim();
  const settings = !model
    ? null
    : motion
      ? { format: 'motion', ...(how ? { effort: how } : {}) }
      : kind === 'image'
        ? { ...regenSettings(model, frame.w, frame.h), ...(ar ? { ar } : {}) }
        : settingsFor(model, {
            ...(ar ? { ar } : {}),
            ...(dur ? { dur } : {}),
          });
  const references = motion
    ? [ref]
    : kind === 'image'
      ? model
        ? regenRefs(model, ref, starts)
        : []
      : starts
        ? [ref]
        : [];
  // A picture started from the one there now is told to redraw it
  // (regen.js); motion design, to rebuild the picture as long as the clip
  // (motionAsk.js).
  const prompt = motion
    ? motionPrompt({ dur: c.dur, shape, words, keep })
    : kind === 'image'
      ? regenPrompt(words, references.length > 0)
      : words;
  const cost = model
    ? creditsFor(model, {
        ...settings,
        refs: references.length,
        chars: prompt.length,
      })
    : 0;
  // Motion design's node keeps all it was asked, so a run of it on the
  // canvas makes the same again.
  return {
    settings,
    references,
    prompt,
    words: motion ? prompt : words,
    cost,
    from: starts,
    ar,
    dur,
    effort: how,
  };
}
