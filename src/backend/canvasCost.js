/* What a canvas has cost: every paid run made on it, grouped by what it
   made and the model that made it, for the Cost section shown with nothing
   selected (CanvasCost.jsx). */
import { modelLabel } from '../../server/models.js';

// What a run of each kind makes, one and many. A code run can be a new
// page or an edit of one, so it counts as a run.
const NOUNS = {
  image: ['image', 'images'],
  video: ['video', 'videos'],
  '3d': ['model', 'models'],
  audio: ['sound', 'sounds'],
  code: ['run', 'runs'],
  chat: ['reply', 'replies'],
};
/** "1 image", "9 images". */
export const countOf = (kind, n) =>
  `${n.toLocaleString('en-US')} ${(NOUNS[kind] || NOUNS.code)[n === 1 ? 0 : 1]}`;

/** Runs `runs` (generation_jobs rows) as the breakdown shows them: those
    that ended and cost something, by kind and model, the dearest first. A run
    counts each file it made (`made(id)`, its takes; 1 when unknown) for
    images, videos, 3D models and sounds; chat replies (`chat`, run ids) are a
    kind of their own. Each group: { key, kind, model, count, credits, min, max
    }, min and max what one of them cost. With the total `credits`, the paid
    `runs`, and those still `running`. */
export function costBreakdown(runs, { chat = new Set(), made = () => 1 } = {}) {
  const groups = new Map();
  let credits = 0,
    paid = 0,
    running = 0;
  for (const j of runs) {
    if (['submitting', 'queued', 'in_progress', 'saving'].includes(j.status))
      running++;
    if (!['completed', 'failed'].includes(j.status) || !(j.credits > 0))
      continue;
    const kind = chat.has(j.id) ? 'chat' : j.medium;
    const model = modelLabel(j.model);
    const key = kind + '|' + model;
    const n = ['code', 'chat'].includes(kind)
      ? 1
      : Math.max(1, made(j.id) || 1);
    const each = j.credits / n;
    const g = groups.get(key) || {
      key,
      kind,
      model,
      count: 0,
      credits: 0,
      min: Infinity,
      max: 0,
    };
    g.count += n;
    g.credits += j.credits;
    g.min = Math.min(g.min, each);
    g.max = Math.max(g.max, each);
    groups.set(key, g);
    credits += j.credits;
    paid++;
  }
  return {
    groups: [...groups.values()].sort(
      (a, b) => b.credits - a.credits || a.model.localeCompare(b.model),
    ),
    credits,
    runs: paid,
    running,
  };
}
