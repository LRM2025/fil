/* The Claude an agent asks on: the canvas's chat and the 3D, Slides and
   video editors' agents, each with a list of its own ([id, label, sub]). */

import { MODELS, currentModel } from '../../server/models.js';

/** The model an agent asks on: `picked`, while it's one of `models`, else
    the first. One picked before a newer model followed it is that newer one
    now. */
export const agentModel = (picked, models) =>
  [picked, currentModel(picked)].find((id) => models.some(([m]) => m === id)) ||
  models[0][0];

/** The model menu, with the most a reply can cost on each (`price`). */
export const agentModelMenu = (models, { current, price }) =>
  models.map(([v, label, sub]) => ({
    v,
    label: `Claude ${label}`,
    sub: price(v) ? `${sub} · up to ${price(v)} a reply` : sub,
    on: v === current,
  }));

/** What the agent says of model `id`: its label in `models`, or its own name
    when it wrote an older reply and has since been retired. */
export const agentModelName = (id, models) =>
  models.find(([m]) => m === id)?.[1] ||
  MODELS.code.find((m) => m.id === id)?.name.replace(/^Claude /, '') ||
  models[0][1];
